/*
 * TextCraft runtime - turns declarative presets into compositions.
 *
 * The runtime only uses the public scripting object model: compositions,
 * solids, shape layers, text layers, effects, keyframes and expressions.
 * A preset is data; nothing here is specific to one preset.
 *
 * Apache-2.0. Copyright BlockEffect contributors.
 */
var TextCraft = (function () {
  var VERSION = "1.0.0";

  var FALLBACK_THEMES = {
    midnight: {
      label: "Midnight", bg: "#070A12", ink: "#F4F1E8", muted: "#9AA3B5",
      accent: "#F2B94B", accent2: "#5EEAD4", deep: "#0E1524"
    },
    porcelain: {
      label: "Porcelain", bg: "#F3EFE7", ink: "#14161A", muted: "#6E6A60",
      accent: "#C8502E", accent2: "#2E5AAC", deep: "#E3DDD1"
    }
  };

  var catalog = null;

  // Named temporal curves. Influence is the After Effects keyframe influence in
  // percent: the higher a side is, the longer it holds. "settle" starts quickly
  // and decelerates into the key; "launch" starts slowly and accelerates out.
  var EASING = {
    linear: { interpolation: "linear" },
    hold: { interpolation: "hold" },
    smooth: { in: 66, out: 66 },
    soft: { in: 48, out: 48 },
    settle: { in: 80, out: 22 },
    launch: { in: 22, out: 80 },
    snap: { in: 94, out: 6 }
  };

  function fail(message) {
    throw new Error("TextCraft: " + message);
  }

  function isArray(value) {
    return Object.prototype.toString.call(value) === "[object Array]";
  }

  function clone(value) {
    if (value === null || value === undefined) return value;
    if (isArray(value)) {
      var array = [];
      for (var i = 0; i < value.length; i += 1) array.push(clone(value[i]));
      return array;
    }
    if (typeof value === "object") {
      var object = {};
      for (var key in value) {
        if (Object.prototype.hasOwnProperty.call(value, key)) object[key] = clone(value[key]);
      }
      return object;
    }
    return value;
  }

  function has(object, key) {
    return object !== null && object !== undefined &&
      Object.prototype.hasOwnProperty.call(object, key);
  }

  function lookup(context, path) {
    var parts = String(path).split(".");
    var value = context;
    for (var i = 0; i < parts.length; i += 1) {
      if (value === null || value === undefined) return undefined;
      value = value[parts[i]];
    }
    return value;
  }

  function resolve(value, context) {
    if (typeof value === "string") {
      var whole = /^\{\{([A-Za-z0-9_.$-]+)\}\}$/.exec(value);
      if (whole) {
        var found = lookup(context, whole[1]);
        return found === undefined ? value : found;
      }
      return value.replace(/\{\{([A-Za-z0-9_.$-]+)\}\}/g, function (match, key) {
        var replacement = lookup(context, key);
        return replacement === undefined ? match : String(replacement);
      });
    }
    if (isArray(value)) {
      var list = [];
      for (var i = 0; i < value.length; i += 1) list.push(resolve(value[i], context));
      return list;
    }
    if (value && typeof value === "object") {
      var result = {};
      for (var name in value) {
        if (Object.prototype.hasOwnProperty.call(value, name)) {
          result[name] = resolve(value[name], context);
        }
      }
      return result;
    }
    return value;
  }

  function parseColor(value) {
    if (value === null || value === undefined) return null;
    if (typeof value === "string" && (value === "none" || value === "transparent")) return null;
    if (isArray(value)) {
      return [Number(value[0]), Number(value[1]), Number(value[2]),
        value.length > 3 ? Number(value[3]) : 1];
    }
    var text = String(value).replace(/^\s*#/, "").replace(/\s+$/, "");
    if (text.length === 3 || text.length === 4) {
      text = text.split("").map(function (part) { return part + part; }).join("");
    }
    if (text.length !== 6 && text.length !== 8) fail("bad color " + value);
    var channels = [];
    for (var i = 0; i < text.length; i += 2) {
      channels.push(parseInt(text.slice(i, i + 2), 16) / 255);
    }
    if (channels.length === 3) channels.push(1);
    return channels;
  }

  function rgb(value) {
    var color = parseColor(value);
    return color ? [color[0], color[1], color[2]] : [0, 0, 0];
  }

  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(value, low, high) { return Math.max(low, Math.min(high, value)); }

  // Deterministic PRNG so every build of a preset is identical.
  function random(seed) {
    var state = (seed >>> 0) || 0x9e3779b9;
    return function () {
      state += 0x6d2b79f5;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function setCatalog(value) {
    catalog = value || null;
  }

  function themes() {
    return catalog && catalog.themes ? catalog.themes : FALLBACK_THEMES;
  }

  function themeOptions() {
    var all = themes();
    var list = [];
    for (var id in all) {
      if (Object.prototype.hasOwnProperty.call(all, id)) {
        list.push({ value: id, label: all[id].label || id });
      }
    }
    return list;
  }

  function categories() {
    return catalog ? (catalog.categories || []) : [];
  }

  function presets() {
    return catalog ? (catalog.presets || []) : [];
  }

  function getPreset(id) {
    var all = presets();
    for (var i = 0; i < all.length; i += 1) {
      if (all[i].id === id || all[i].name === id) return all[i];
    }
    fail("unknown preset " + id);
  }

  function defaultValues(preset) {
    var values = {};
    var params = preset.params || [];
    for (var i = 0; i < params.length; i += 1) {
      values[params[i].id] = params[i].default;
    }
    return values;
  }

  function valuesFor(preset, overrides) {
    var values = defaultValues(preset);
    var params = preset.params || [];
    if (overrides) {
      for (var i = 0; i < params.length; i += 1) {
        var param = params[i];
        if (!has(overrides, param.id)) continue;
        var value = overrides[param.id];
        if (param.type === "number") {
          value = Number(value);
          if (isNaN(value)) fail("parameter " + param.id + " must be a number");
          if (param.min !== undefined) value = Math.max(param.min, value);
          if (param.max !== undefined) value = Math.min(param.max, value);
        } else if (param.type === "toggle") {
          value = value === true || value === "true" || value === 1 || value === "1";
        } else if (param.type === "curve") {
          // A curve arrives as four control points; keep it numeric.
          var pts = isArray(value) ? value : String(value).split(",");
          var grabbed = [];
          for (var c = 0; c < 4; c += 1) {
            var n = Number(pts[c]);
            grabbed.push(isNaN(n) ? param.default[c] : Math.max(-1, Math.min(2, n)));
          }
          value = grabbed;
        } else {
          value = String(value);
        }
        values[param.id] = value;
      }
    }
    return values;
  }

  function buildContext(preset, values) {
    var allThemes = themes();
    var themeId = values.theme || preset.theme || "midnight";
    var theme = allThemes[themeId] || allThemes.midnight || FALLBACK_THEMES.midnight;
    var params = preset.params || [];
    for (var i = 0; i < params.length; i += 1) {
      var param = params[i];
      if (param.type !== "color") continue;
      if (values[param.id] !== "" && values[param.id] !== "auto") continue;
      values[param.id] = theme[param.themeKey || param.id] || theme.accent;
    }
    function rgbaText(color) {
      var parsed = parseColor(color) || [1, 1, 1, 1];
      return [parsed[0], parsed[1], parsed[2], parsed[3]].join(",");
    }
    var context = {
      theme: theme,
      themeId: themeId,
      accentRGBA: rgbaText(theme.accent),
      accent2RGBA: rgbaText(theme.accent2),
      inkRGBA: rgbaText(theme.ink),
      mutedRGBA: rgbaText(theme.muted)
    };
    for (var key in values) {
      if (Object.prototype.hasOwnProperty.call(values, key) && key !== "theme") {
        context[key] = values[key];
      }
    }
    // A curve parameter carries four control points; expose them as the four
    // numbers the expression placeholders {{curveX1}} .. {{curveY2}} read.
    for (var pc = 0; pc < params.length; pc += 1) {
      if (params[pc].type !== "curve") continue;
      var raw = values[params[pc].id];
      var cp = isArray(raw) && raw.length >= 4
        ? [Number(raw[0]), Number(raw[1]), Number(raw[2]), Number(raw[3])]
        : CURVE_DEFAULT;
      for (var ci = 0; ci < 4; ci += 1) {
        if (isNaN(cp[ci])) cp[ci] = CURVE_DEFAULT[ci];
      }
      context.curveX1 = cp[0];
      context.curveY1 = cp[1];
      context.curveX2 = cp[2];
      context.curveY2 = cp[3];
      break;
    }
    // Optional derived timing: a single numeric parameter drives every key
    // time, so a preset can expose one duration slider in the panel.
    if (preset.timing) {
      var timing = preset.timing;
      var inDuration = Number(values[timing.inParam || timing.param]);
      var outDuration = Number(values[timing.outParam]);
      context.__motionDurationIn = isNaN(inDuration) ? 0.8 : inDuration;
      context.__motionDurationOut = isNaN(outDuration)
        ? context.__motionDurationIn : outDuration;
      var legacy = Number(values[timing.param]);
      if (!isNaN(legacy)) {
        var count = Number(timing.count) || 0;
        for (var k = 0; k < count; k += 1) {
          var at = Number(timing.start) + k * Number(timing.step || 0);
          context["t" + k + "a"] = at;
          context["t" + k + "b"] = at + legacy;
        }
      }
    }
    // Only the theme and its id belong in context; a stray preset parameter
    // named "theme" must not shadow the palette object.
    context.theme = theme;
    context.themeId = themeId;
    return context;
  }

  function findComp(reference) {
    if (!reference || reference === "active" || reference === "current") {
      var active = app.project.activeItem;
      return active && active.typeName === "Composition" ? active : null;
    }
    if (typeof reference === "object" && reference.typeName === "Composition") return reference;
    var direct = null;
    try { direct = app.project.itemByID(Number(reference)); } catch (error) { direct = null; }
    if (direct && direct.typeName === "Composition") return direct;
    for (var i = 1; i <= app.project.numItems; i += 1) {
      var item = app.project.item(i);
      if (item.typeName !== "Composition") continue;
      if (String(item.id) === String(reference) || item.name === String(reference)) return item;
    }
    fail("composition not found: " + reference);
  }

  function compOf(layer) { return layer.__comp; }

  function uniqueName(base) {
    var taken = {};
    for (var i = 1; i <= app.project.numItems; i += 1) taken[app.project.item(i).name] = true;
    if (!taken[base]) return base;
    for (var n = 2; n < 1000; n += 1) {
      var candidate = base + " " + n;
      if (!taken[candidate]) return candidate;
    }
    return base;
  }

  // ------------------------------------------------------------ layers

  function applyTransform(layer, spec, comp, context) {
    var position = spec.position === undefined ? null : resolve(spec.position, context);
    var anchor = spec.anchor === undefined ? null : resolve(spec.anchor, context);
    if (anchor) layer.transform.anchorPoint.setValue(anchor);
    if (position) layer.transform.position.setValue(position);
    if (spec.scale !== undefined) {
      var scale = resolve(spec.scale, context);
      if (typeof scale === "number") scale = [scale, scale];
      layer.transform.scale.setValue(scale);
    }
    if (spec.rotation !== undefined) layer.transform.rotation.setValue(resolve(spec.rotation, context));
    if (spec.opacity !== undefined) layer.transform.opacity.setValue(resolve(spec.opacity, context));
    if (spec.blend) {
      var mode = BlendingMode[String(spec.blend).toUpperCase()];
      if (mode === undefined) fail("unknown blend mode " + spec.blend);
      layer.blendingMode = mode;
    }
    if (spec.start !== undefined) layer.startTime = resolve(spec.start, context);
    if (spec.in !== undefined) layer.inPoint = resolve(spec.in, context);
    if (spec.out !== undefined) layer.outPoint = resolve(spec.out, context);
  }

  function addSolid(comp, spec, context) {
    var width = spec.width === undefined ? comp.width : resolve(spec.width, context);
    var height = spec.height === undefined ? comp.height : resolve(spec.height, context);
    var color = parseColor(resolve(spec.color === undefined ? "#000000" : spec.color, context)) ||
      [0, 0, 0, 1];
    var layer = comp.layers.addSolid([color[0], color[1], color[2]],
      spec.name || spec.as || "Solid", width, height, 1);
    layer.transform.anchorPoint.setValue([0, 0]);
    layer.transform.position.setValue([0, 0]);
    if (color[3] < 1) layer.transform.opacity.setValue(color[3] * 100);
    applyTransform(layer, spec, comp, context);
    if (spec.gradient) {
      var gradient = resolve(spec.gradient, context);
      var ramp = layer.effect.addProperty("Gradient Ramp");
      setEffectParameter(ramp, "Start of Ramp", gradient.start || [0, 0]);
      setEffectParameter(ramp, "End of Ramp", gradient.end || [width, height]);
      setEffectParameter(ramp, "Start Color", parseColor(gradient.from) || [0, 0, 0, 1]);
      setEffectParameter(ramp, "End Color", parseColor(gradient.to) || [1, 1, 1, 1]);
      if (gradient.shape !== undefined) setEffectParameter(ramp, "Ramp Shape", gradient.shape);
    }
    return layer;
  }

  function addShape(comp, spec, context) {
    var layer = comp.layers.addShape();
    layer.name = spec.name || spec.as || "Shape";
    layer.transform.anchorPoint.setValue([0, 0]);
    layer.transform.position.setValue([0, 0]);
    var contents = layer.property("Contents");
    var shapes = spec.shapes || [];
    for (var i = 0; i < shapes.length; i += 1) {
      var shape = resolve(shapes[i], context);
      addShapeItem(layer, contents, shape, i + 1);
    }
    applyTransform(layer, spec, comp, context);
    return layer;
  }

  // A closed ribbon that follows a sine wave. Catalogues keep eight numbers
  // instead of a few hundred vertices, and the bezier tangents keep the band
  // smooth at any sample count.
  function ribbonGeometry(spec) {
    var samples = spec.samples === undefined ? 40 : Math.max(4, Number(spec.samples));
    var cy = spec.cy === undefined ? 0 : Number(spec.cy);
    var amplitude = spec.amplitude === undefined ? 0 : Number(spec.amplitude);
    var wavelength = spec.wavelength === undefined ? 1000 : Number(spec.wavelength);
    var thickness = spec.thickness === undefined ? 20 : Number(spec.thickness);
    var phase = spec.phase === undefined ? 0 : Number(spec.phase);
    var x0 = spec.x0 === undefined ? 0 : Number(spec.x0);
    var x1 = spec.x1 === undefined ? 1920 : Number(spec.x1);
    var step = (x1 - x0) / (samples - 1);
    var top = [];
    var bottom = [];
    var topIn = [];
    var topOut = [];
    for (var i = 0; i < samples; i += 1) {
      var x = x0 + step * i;
      var angle = (Math.PI * 2 * x) / wavelength + phase;
      var y = cy + amplitude * Math.sin(angle);
      var slope = (amplitude * Math.PI * 2 * Math.cos(angle)) / wavelength;
      top.push([x, y - thickness / 2]);
      bottom.push([x, y + thickness / 2]);
      topIn.push([-step / 3, (-slope * step) / 3]);
      topOut.push([step / 3, (slope * step) / 3]);
    }
    bottom.reverse();
    var bottomIn = [];
    var bottomOut = [];
    for (var j = 0; j < samples; j += 1) {
      var lift = topOut[samples - 1 - j][1];
      bottomIn.push([step / 3, lift]);
      bottomOut.push([-step / 3, -lift]);
    }
    return {
      vertices: top.concat(bottom),
      inTangents: topIn.concat(bottomIn),
      outTangents: topOut.concat(bottomOut)
    };
  }

  function addShapeItem(layer, contents, spec, index) {
    var group = contents.addProperty("Group");
    group.name = spec.name || ("Shape " + index);
    var items = group.property("Contents");
    var path;
    var kind = spec.kind || "rect";
    if (kind === "rect") {
      path = items.addProperty("Rectangle Path");
      path.property("Size").setValue(spec.size || [100, 100]);
      path.property("Position").setValue(spec.position || [0, 0]);
      if (spec.roundness !== undefined) path.property("Roundness").setValue(spec.roundness);
    } else if (kind === "ellipse") {
      path = items.addProperty("Ellipse Path");
      path.property("Size").setValue(spec.size || [100, 100]);
      path.property("Position").setValue(spec.position || [0, 0]);
    } else if (kind === "poly" || kind === "star") {
      path = items.addProperty("Polystar Path");
      // Polystar type 1 is a star and type 2 a regular polygon. Everything is
      // written geometry first and the type last: switching a polygon back to
      // a star resets the radii, so the inner radius must already be in place.
      if (kind === "star") {
        path.property("Points").setValue(spec.points === undefined ? 5 : spec.points);
        path.property("Outer Radius").setValue(spec.outer === undefined ? 50 : spec.outer);
        path.property("Inner Radius").setValue(spec.inner === undefined ? 25 : spec.inner);
        path.property("Type").setValue(1);
      } else {
        path.property("Points").setValue(spec.points === undefined ? 6 : spec.points);
        path.property("Outer Radius").setValue(spec.outer === undefined ? 50 : spec.outer);
        path.property("Type").setValue(2);
      }
      path.property("Rotation").setValue(spec.rotation || 0);
      path.property("Position").setValue(spec.position || [0, 0]);
      if (spec.outerRoundness !== undefined) path.property("Outer Roundness").setValue(spec.outerRoundness);
      if (spec.innerRoundness !== undefined) path.property("Inner Roundness").setValue(spec.innerRoundness);
    } else if (kind === "ribbon") {
      path = items.addProperty("Path");
      var ribbon = ribbonGeometry(spec);
      var ribbonShape = new Shape();
      ribbonShape.vertices = ribbon.vertices;
      ribbonShape.inTangents = ribbon.inTangents;
      ribbonShape.outTangents = ribbon.outTangents;
      ribbonShape.closed = true;
      path.property("Path").setValue(ribbonShape);
    } else if (kind === "path") {
      path = items.addProperty("Path");
      var shape = new Shape();
      shape.vertices = spec.vertices || [];
      shape.inTangents = spec.inTangents || shape.vertices.map(function () { return [0, 0]; });
      shape.outTangents = spec.outTangents || shape.vertices.map(function () { return [0, 0]; });
      shape.closed = spec.closed !== false;
      path.property("Path").setValue(shape);
    } else {
      fail("unknown shape kind " + kind);
    }

    var fill = parseColor(spec.fill);
    if (fill) {
      var fillGroup = items.addProperty("Fill");
      fillGroup.property("Color").setValue(fill);
      if (spec.fillOpacity !== undefined) fillGroup.property("Opacity").setValue(spec.fillOpacity);
    }
    if (spec.stroke) {
      var stroke = items.addProperty("Stroke");
      stroke.property("Color").setValue(parseColor(spec.stroke));
      stroke.property("Stroke Width").setValue(spec.strokeWidth === undefined ? 2 : spec.strokeWidth);
      if (spec.strokeOpacity !== undefined) stroke.property("Opacity").setValue(spec.strokeOpacity);
      if (spec.lineCap !== undefined) stroke.property("Line Cap").setValue(spec.lineCap);
      if (spec.lineJoin !== undefined) stroke.property("Line Join").setValue(spec.lineJoin);
    }
    var trim = null;
    if (spec.trim) {
      trim = items.addProperty("Trim Paths");
      trim.property("Start").setValue(spec.trim.start === undefined ? 0 : spec.trim.start);
      trim.property("End").setValue(spec.trim.end === undefined ? 100 : spec.trim.end);
      trim.property("Offset").setValue(spec.trim.offset || 0);
      if (spec.trimKeys) {
        var trimOverrides = spec.keyEase && typeof spec.keyEase === "object" ? spec.keyEase : null;
        for (var trimKey in spec.trimKeys) {
          if (Object.prototype.hasOwnProperty.call(spec.trimKeys, trimKey)) {
            var trimEase = trimOverrides && has(trimOverrides, trimKey)
              ? trimOverrides[trimKey] : (spec.ease || "smooth");
            keyProperty(trim.property(trimKey), spec.trimKeys[trimKey], trimEase, 1);
          }
        }
      }
    }
    var repeats = spec.repeats || (spec.repeat ? [spec.repeat] : []);
    for (var r = 0; r < repeats.length; r += 1) {
      var repeat = repeats[r];
      var repeater = items.addProperty("Repeater");
      repeater.property("Copies").setValue(repeat.copies === undefined ? 2 : repeat.copies);
      repeater.property("Offset").setValue(repeat.offset || 0);
      var transform = repeater.property("Transform");
      if (repeat.position) transform.property("Position").setValue(repeat.position);
      if (repeat.rotation) transform.property("Rotation").setValue(repeat.rotation);
      if (repeat.scale) {
        var scale = repeat.scale;
        if (typeof scale === "number") scale = [scale, scale];
        transform.property("Scale").setValue(scale);
      }
      if (repeat.startOpacity !== undefined) transform.property("Start Opacity").setValue(repeat.startOpacity);
      if (repeat.endOpacity !== undefined) transform.property("End Opacity").setValue(repeat.endOpacity);
    }

    var groupTransform = group.property("Transform");
    if (spec.group) {
      if (spec.group.position) groupTransform.property("Position").setValue(spec.group.position);
      if (spec.group.rotation !== undefined) groupTransform.property("Rotation").setValue(spec.group.rotation);
      if (spec.group.scale !== undefined) {
        var groupScale = spec.group.scale;
        if (typeof groupScale === "number") groupScale = [groupScale, groupScale];
        groupTransform.property("Scale").setValue(groupScale);
      }
      if (spec.group.opacity !== undefined) groupTransform.property("Opacity").setValue(spec.group.opacity);
    }
    if (spec.groupKeys) {
      var groupOverrides = spec.groupKeyEase && typeof spec.groupKeyEase === "object"
        ? spec.groupKeyEase : null;
      for (var groupKey in spec.groupKeys) {
        if (Object.prototype.hasOwnProperty.call(spec.groupKeys, groupKey)) {
          var groupEase = groupOverrides && has(groupOverrides, groupKey)
            ? groupOverrides[groupKey] : (spec.groupEase || "smooth");
          keyProperty(groupTransform.property(groupKey), spec.groupKeys[groupKey], groupEase, 1);
        }
      }
    }
  }

  function addControlEffects(layer, controls, values) {
    if (!controls || !controls.length) return;
    var parade = layer.property("ADBE Effect Parade");
    for (var i = 0; i < controls.length; i += 1) {
      var def = controls[i];
      var effect = parade.addProperty(def.type || "Slider Control");
      if (def.name) effect.name = def.name;
      var value = def.slider;
      if (def.id && values && values[def.id] !== undefined) value = values[def.id];
      if (value !== undefined) effect.property("Slider").setValue(Number(value));
    }
  }

  function addText(comp, spec, context) {
    var text = resolve(spec.text === undefined ? "" : spec.text, context);
    var box = spec.box ? resolve(spec.box, context) : null;
    var layer = box ? comp.layers.addBoxText(box, String(text)) : comp.layers.addText(String(text));
    // Name the layer after the copy the user typed (not an internal alias such
    // as "line"), so the timeline reads like the composition itself.
    var layerName = spec.name;
    if (!layerName) {
      var label = String(text).replace(/\r?\n/g, " ").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
      if (label.length > 24) label = label.substring(0, 24) + "…";
      layerName = label || spec.as || "Text";
    }
    layer.name = layerName;
    setTextDocument(layer, spec, context);
    placeText(layer, spec, context);
    applyTransform(layer, spec, comp, context);
    addControlEffects(layer, spec.controls, context.__values || {});
    if (spec.autoFit) {
      layer.property("Transform").property("Scale").expression = [
        "var w=thisLayer.sourceRectAtTime(time,false).width;",
        "var s=Math.min(100,(thisComp.width-160)/Math.max(1,w)*100);",
        "[s,s];"
      ].join("\n");
    }
    return layer;
  }

  function setTextDocument(layer, spec, context) {
    var source = layer.property("Source Text");
    var document = source.value;
    if (spec.font) document.font = String(spec.font);
    if (spec.fontStyle) document.fontStyle = String(spec.fontStyle);
    if (spec.size !== undefined) document.fontSize = Number(resolve(spec.size, context));
    if (spec.applyFill === false) document.applyFill = false;
    if (spec.fill !== undefined) {
      var fill = parseColor(resolve(spec.fill, context));
      if (fill) {
        document.applyFill = spec.applyFill === false ? false : true;
        document.fillColor = fill;
      }
    }
    if (spec.stroke) {
      var stroke = parseColor(resolve(spec.stroke, context));
      if (stroke) {
        document.applyStroke = true;
        document.strokeColor = stroke;
        document.strokeWidth = spec.strokeWidth === undefined ? 2 : Number(spec.strokeWidth);
        if (spec.strokeOverFill !== undefined) document.strokeOverFill = !!spec.strokeOverFill;
      }
    }
    if (spec.tracking !== undefined) document.tracking = Number(resolve(spec.tracking, context));
    if (spec.leading !== undefined) document.leading = Number(resolve(spec.leading, context));
    if (spec.baselineShift !== undefined) document.baselineShift = Number(resolve(spec.baselineShift, context));
    if (spec.allCaps !== undefined) document.allCaps = !!spec.allCaps;
    if (spec.justify) {
      var justification = {
        left: ParagraphJustification.LEFT_JUSTIFY,
        center: ParagraphJustification.CENTER_JUSTIFY,
        right: ParagraphJustification.RIGHT_JUSTIFY,
        justify: ParagraphJustification.FULL_JUSTIFY_LASTLINE_LEFT
      }[String(spec.justify).toLowerCase()];
      if (justification !== undefined) document.justification = justification;
    }
    source.setValue(document);
  }

  function placeText(layer, spec, context) {
    var rect = layer.sourceRectAtTime(0, false);
    var horizontal = spec.align || "center";
    var anchorX = rect.left + rect.width / 2;
    var anchorY = rect.top + rect.height / 2;
    if (horizontal === "left") anchorX = rect.left;
    else if (horizontal === "right") anchorX = rect.left + rect.width;
    if (spec.valign === "top") anchorY = rect.top;
    else if (spec.valign === "bottom") anchorY = rect.top + rect.height;
    var anchor = spec.anchor === undefined ? [anchorX, anchorY] : resolve(spec.anchor, context);
    layer.transform.anchorPoint.setValue(anchor);
    var position = spec.position === undefined ? [context.__comp.width / 2, context.__comp.height / 2]
      : resolve(spec.position, context);
    layer.transform.position.setValue(position);
  }

  function addNull(comp, spec, context) {
    var layer = comp.layers.addNull();
    layer.name = spec.name || spec.as || "Controller";
    if (spec.position) layer.transform.position.setValue(spec.position);
    applyTransform(layer, spec, comp, context);
    return layer;
  }

  function addAdjustment(comp, spec, context) {
    var layer = comp.layers.addSolid([0, 0, 0], spec.name || spec.as || "Grade",
      comp.width, comp.height, 1);
    layer.adjustmentLayer = true;
    layer.transform.anchorPoint.setValue([0, 0]);
    layer.transform.position.setValue([0, 0]);
    applyTransform(layer, spec, comp, context);
    return layer;
  }

  // ------------------------------------------------------------ effects

  function findEffectProperty(effect, name) {
    var lower = String(name).toLowerCase();
    for (var i = 1; i <= effect.numProperties; i += 1) {
      var property = effect.property(i);
      if (property.name.toLowerCase() === lower) return property;
      if (property.matchName && String(property.matchName).toLowerCase() === lower) return property;
      if (property.name.toLowerCase().replace(/\s+/g, "") === lower.replace(/\s+/g, "")) return property;
    }
    return null;
  }

  function setEffectParameter(effect, path, value) {
    var parts = String(path).split("/");
    var property = effect;
    for (var i = 0; i < parts.length; i += 1) {
      var next = null;
      try { next = property.property(parts[i]); } catch (error) { next = null; }
      if (!next) next = findEffectProperty(property, parts[i]);
      if (!next) fail("effect parameter not found: " + path);
      property = next;
    }
    if (value === null || value === undefined) return;
    property.setValue(value);
  }

  function applyEffects(layer, effects, context) {
    if (!effects) return;
    var list = resolve(effects, context);
    for (var i = 0; i < list.length; i += 1) {
      var spec = list[i];
      var effect;
      try {
        effect = layer.effect.addProperty(spec.name);
      } catch (error) {
        fail("effect unavailable: " + spec.name + " (" + error + ")");
      }
      if (spec.enabled === false) effect.enabled = false;
      var params = spec.params || {};
      for (var key in params) {
        if (Object.prototype.hasOwnProperty.call(params, key)) {
          setEffectParameter(effect, key, params[key]);
        }
      }
      if (spec.keys) {
        for (var path in spec.keys) {
          if (Object.prototype.hasOwnProperty.call(spec.keys, path)) {
            keyProperty(walkProperty(effect, path), spec.keys[path], spec.ease || "smooth", 1);
          }
        }
      }
      if (spec.expressions) {
        for (var expressionPath in spec.expressions) {
          if (Object.prototype.hasOwnProperty.call(spec.expressions, expressionPath)) {
            walkProperty(effect, expressionPath).expression = String(spec.expressions[expressionPath]);
          }
        }
      }
    }
  }

  function walkProperty(root, path) {
    var text = String(path);
    if (text.indexOf("Transform/") === 0 || text.indexOf("transform/") === 0) {
      var rest = text.slice(text.indexOf("/") + 1);
      return walkProperty(root.property("Transform"), rest);
    }
    var parts = text.split("/");
    var property = root;
    for (var i = 0; i < parts.length; i += 1) {
      if (parts[i] === "") continue;
      var next = null;
      try { next = property.property(parts[i]); } catch (error) { next = null; }
      if (!next) next = findEffectProperty(property, parts[i]);
      if (!next) fail("property not found: " + path);
      property = next;
    }
    return property;
  }

  function layerProperty(layer, path) {
    var text = String(path);
    if (text === "text" || text === "sourceText" || text === "Source Text") {
      return layer.property("Source Text");
    }
    if (text.indexOf("transform.") === 0) {
      return walkProperty(layer.transform, text.slice("transform.".length));
    }
    if (text.indexOf("Transform.") === 0) {
      return walkProperty(layer.transform, text.slice("Transform.".length));
    }
    if (text.indexOf("effect:") === 0) {
      var rest = text.slice("effect:".length);
      var slash = rest.indexOf("/");
      var name = slash < 0 ? rest : rest.slice(0, slash);
      var effects = layer.property("Effects");
      var effect = effects.property(name) || findEffectProperty(effects, name);
      if (!effect) fail("effect not found: " + name);
      return slash < 0 ? effect : walkProperty(effect, rest.slice(slash + 1));
    }
    if (text.indexOf("Effects/") === 0 || text.indexOf("effects/") === 0) {
      return walkProperty(layer.property("Effects"), text.slice(text.indexOf("/") + 1));
    }
    if (text.indexOf("Masks/") === 0 || text.indexOf("masks/") === 0) {
      return walkProperty(layer.property("Masks"), text.slice(text.indexOf("/") + 1));
    }
    if (text.indexOf("Contents/") === 0 || text.indexOf("contents/") === 0) {
      return walkProperty(layer.property("Contents"), text.slice(text.indexOf("/") + 1));
    }
    return walkProperty(layer, text);
  }

  function easeInfo(spec, keyIndex, keyCount) {
    if (spec === undefined || spec === null || spec === "") return EASING.smooth;
    if (isArray(spec)) {
      if (!spec.length) return EASING.smooth;
      if (spec.length !== 1 && spec.length !== keyCount) {
        fail("easing list has " + spec.length + " entries for " + keyCount + " keys");
      }
      return easeInfo(spec[Math.min(keyIndex, spec.length - 1)], keyIndex, keyCount);
    }
    var name = String(spec);
    if (!has(EASING, name)) fail("unknown easing " + name);
    return EASING[name];
  }

  function propertyDimensions(property) {
    try {
      var value = property.value;
      if (isArray(value)) return Math.max(1, value.length);
    } catch (error) {
      // Text documents and a few host values do not expose an array.
    }
    return 1;
  }

  function applyEase(property, key, spec, keyCount, dimensions) {
    var curve = easeInfo(spec, key - 1, keyCount);
    var interpolation = KeyframeInterpolationType.BEZIER;
    if (curve.interpolation === "linear") interpolation = KeyframeInterpolationType.LINEAR;
    else if (curve.interpolation === "hold") interpolation = KeyframeInterpolationType.HOLD;
    try {
      property.setInterpolationTypeAtKey(key, interpolation, interpolation);
      if (interpolation !== KeyframeInterpolationType.BEZIER) return;
      var incoming = [];
      var outgoing = [];
      for (var dimension = 0; dimension < dimensions; dimension += 1) {
        incoming.push(new KeyframeEase(0, curve.in));
        outgoing.push(new KeyframeEase(0, curve.out));
      }
      property.setTemporalEaseAtKey(key, incoming, outgoing);
    } catch (error) {
      // Text documents and a few value types do not take temporal eases.
    }
  }

  function keyProperty(property, keys, ease, index) {
    if (!keys || !keys.length) return;
    for (var i = 0; i < keys.length; i += 1) {
      property.setValueAtTime(Number(keys[i][0]), keys[i][1]);
    }
    var count = property.numKeys;
    var dimensions = propertyDimensions(property);
    for (var key = 1; key <= count; key += 1) {
      applyEase(property, key, ease || "smooth", count, dimensions);
    }
  }

  function applyKeys(layer, keys, context, ease, keyEase) {
    if (!keys) return;
    var overrides = keyEase && typeof keyEase === "object" ? keyEase : null;
    for (var path in keys) {
      if (!Object.prototype.hasOwnProperty.call(keys, path)) continue;
      var list = resolve(keys[path], context);
      var propertyEase = overrides && has(overrides, path) ? overrides[path] : (ease || "smooth");
      keyProperty(layerProperty(layer, path), list, propertyEase, 1);
    }
  }

  function stepEase(step) {
    if (step.ease !== undefined) return step.ease;
    if (typeof step.keyEase === "string") return step.keyEase;
    return "smooth";
  }

  function stepKeyEase(step) {
    return step.keyEase && typeof step.keyEase === "object" && !isArray(step.keyEase)
      ? step.keyEase : null;
  }

  function applyMasks(layer, masks, context) {
    if (!masks) return;
    var list = resolve(masks, context);
    for (var i = 0; i < list.length; i += 1) {
      var spec = list[i];
      var mask = layer.property("Masks").addProperty("Mask");
      var shape = new Shape();
      var rect = spec.rect || [0, 0, layer.width || 0, layer.height || 0];
      if (spec.kind === "ellipse") {
        var cx = rect[0] + rect[2] / 2;
        var cy = rect[1] + rect[3] / 2;
        var rx = rect[2] / 2;
        var ry = rect[3] / 2;
        var k = 0.5522847498;
        shape.vertices = [[cx, cy - ry], [cx + rx, cy], [cx, cy + ry], [cx - rx, cy]];
        shape.inTangents = [[rx * k, 0], [0, ry * k], [-rx * k, 0], [0, -ry * k]];
        shape.outTangents = [[-rx * k, 0], [0, -ry * k], [rx * k, 0], [0, ry * k]];
        shape.closed = true;
      } else if (spec.kind === "path" && spec.vertices) {
        shape.vertices = spec.vertices;
        shape.inTangents = spec.inTangents || spec.vertices.map(function () { return [0, 0]; });
        shape.outTangents = spec.outTangents || spec.vertices.map(function () { return [0, 0]; });
        shape.closed = spec.closed !== false;
      } else {
        shape.vertices = [[rect[0], rect[1]], [rect[0] + rect[2], rect[1]],
          [rect[0] + rect[2], rect[1] + rect[3]], [rect[0], rect[1] + rect[3]]];
        shape.inTangents = [[0, 0], [0, 0], [0, 0], [0, 0]];
        shape.outTangents = [[0, 0], [0, 0], [0, 0], [0, 0]];
        shape.closed = true;
      }
      mask.property("Mask Path").setValue(shape);
      if (spec.feather !== undefined) mask.property("Mask Feather").setValue(spec.feather);
      if (spec.opacity !== undefined) mask.property("Mask Opacity").setValue(spec.opacity);
      if (spec.expansion !== undefined) mask.property("Mask Expansion").setValue(spec.expansion);
      try {
        mask.maskMode = spec.mode === "subtract" ? MaskMode.SUBTRACT :
          spec.mode === "intersect" ? MaskMode.INTERSECT : MaskMode.ADD;
        if (spec.invert) mask.inverted = true;
      } catch (error) {
        // Mask mode is optional in older hosts.
      }
    }
  }

  // ------------------------------------------------------------ generators

  function generatorShape(step, context) {
    var kind = step.kind;
    var comp = context.__comp;
    var width = comp.width;
    var height = comp.height;
    var palette = [context.theme.accent, context.theme.accent2, context.theme.ink, context.theme.muted];
    var shapes = [];
    var effects = [];
    // Explicit keys win over the motion each generator suggests for itself.
    var keys = {};
    if (step.keys) {
      for (var inheritedKey in step.keys) {
        if (Object.prototype.hasOwnProperty.call(step.keys, inheritedKey)) {
          keys[inheritedKey] = step.keys[inheritedKey];
        }
      }
    }
    var name = step.name || step.as || kind;
    var seed = step.seed === undefined ? 7 : Number(step.seed);
    var rnd = random(seed);
    var i;
    var n;

    if (kind === "dots") {
      var cols = step.cols === undefined ? 18 : Number(step.cols);
      var rows = step.rows === undefined ? 10 : Number(step.rows);
      var gapX = step.gapX === undefined ? width / (cols + 1) : Number(step.gapX);
      var gapY = step.gapY === undefined ? height / (rows + 1) : Number(step.gapY);
      var radius = step.radius === undefined ? 3 : Number(step.radius);
      var originX = (width - (cols - 1) * gapX) / 2;
      var originY = (height - (rows - 1) * gapY) / 2;
      var jitter = step.jitter === undefined ? 0 : Number(step.jitter);
      var vary = step.vary === undefined ? 0 : Number(step.vary);
      var dotOpacity = step.opacity === undefined ? 80 : Number(step.opacity);
      if (jitter > 0) {
        // Jittered dust needs unique geometry per dot, so the repeater is
        // skipped: a lattice of specks reads as a star field, not as grain.
        for (var gy = 0; gy < rows; gy += 1) {
          for (var gx = 0; gx < cols; gx += 1) {
            var dotRadius = radius * (1 + (rnd() - 0.5) * 2 * vary);
            var dotAlpha = dotOpacity * (1 + (rnd() - 0.5) * 1.6 * vary);
            shapes.push({
              kind: "ellipse", size: [dotRadius * 2, dotRadius * 2], fill: step.color || palette[0],
              fillOpacity: Math.max(0, Math.min(100, dotAlpha)),
              group: {
                position: [
                  originX + gx * gapX + (rnd() - 0.5) * gapX * jitter,
                  originY + gy * gapY + (rnd() - 0.5) * gapY * jitter
                ]
              }
            });
          }
        }
      } else {
        shapes.push({
          kind: "ellipse", size: [radius * 2, radius * 2], fill: step.color || palette[0],
          fillOpacity: dotOpacity,
          group: { position: [originX, originY] },
          repeats: [
            { copies: cols, position: [gapX, 0] },
            { copies: rows, position: [0, gapY] }
          ]
        });
        if (step.altColor) {
          shapes.push({
            kind: "ellipse", size: [radius * 1.2, radius * 1.2], fill: step.altColor,
            fillOpacity: 55, group: { position: [originX + gapX / 2, originY + gapY / 2] },
            repeats: [
              { copies: cols - 1, position: [gapX, 0] },
              { copies: rows - 1, position: [0, gapY] }
            ]
          });
        }
      }
      effects.push({
        name: "Wave Warp",
        params: {
          "Wave Type": step.waveType === undefined ? 1 : step.waveType,
          "Wave Height": step.waveHeight === undefined ? 12 : step.waveHeight,
          "Wave Width": step.waveWidth === undefined ? Math.max(80, gapX * 5) : step.waveWidth,
          "Direction": 0, "Speed": 0, "Pinning": 1, "Phase": 0
        },
        expressions: { "Phase": "time*" + (step.waveSpeed === undefined ? 35 : step.waveSpeed) }
      });
      if (!has(keys, "transform.position")) keys["transform.position"] = [[0, [0, 0]], [comp.duration, [step.driftX === undefined ? 0 : step.driftX, step.driftY === undefined ? 0 : step.driftY]]];
    } else if (kind === "bokeh") {
      n = step.count === undefined ? 16 : Number(step.count);
      for (i = 0; i < n; i += 1) {
        var size = lerp(step.minSize === undefined ? 40 : Number(step.minSize),
          step.maxSize === undefined ? 220 : Number(step.maxSize), rnd());
        shapes.push({
          kind: "ellipse", size: [size, size],
          fill: palette[Math.floor(rnd() * palette.length)],
          fillOpacity: 14 + rnd() * 40,
          group: { position: [rnd() * width, rnd() * height] }
        });
      }
      effects.push({ name: "Fast Box Blur", params: { "Blur Radius": step.blur === undefined ? 22 : step.blur, "Iterations": 3 } });
      if (step.glow !== false) {
        effects.push({ name: "Glow", params: { "Glow Threshold": 20, "Glow Radius": 60, "Glow Intensity": 0.7 } });
      }
      if (!has(keys, "transform.position")) keys["transform.position"] = [[0, [0, 0]], [comp.duration, [-width * 0.03, -height * 0.02]]];
    } else if (kind === "rays") {
      var count = step.count === undefined ? 24 : Number(step.count);
      var length = step.length === undefined ? Math.max(width, height) * 0.8 : Number(step.length);
      var thickness = step.thickness === undefined ? 2 : Number(step.thickness);
      var center = step.center || [width / 2, height / 2];
      shapes.push({
        kind: "rect", size: [length, thickness], position: [length / 2, 0],
        fill: step.color || palette[0], fillOpacity: 75,
        group: { position: center },
        repeats: [{ copies: Math.floor(count / 2), rotation: 720 / count }]
      });
      if (step.altColor) {
        shapes.push({
          kind: "rect", size: [length * 0.72, thickness * 1.8], position: [length * 0.36, 0],
          fill: step.altColor, fillOpacity: 45,
          group: { position: center, rotation: 360 / count },
          repeats: [{ copies: Math.floor(count / 2), rotation: 720 / count }]
        });
      }
      effects.push({ name: "Glow", params: { "Glow Threshold": 10, "Glow Radius": step.glow === undefined ? 40 : step.glow, "Glow Intensity": 0.9 } });
      if (!has(keys, "transform.rotation")) keys["transform.rotation"] = [[0, 0], [comp.duration, step.spin === undefined ? 12 : step.spin]];
    } else if (kind === "confetti") {
      n = step.count === undefined ? 28 : Number(step.count);
      for (i = 0; i < n; i += 1) {
        var w = 6 + rnd() * 12;
        var h = 4 + rnd() * 26;
        var colors = step.colors || palette;
        shapes.push({
          kind: "rect", size: [w, h], roundness: 2,
          fill: colors[Math.floor(rnd() * colors.length)],
          fillOpacity: 50 + rnd() * 45,
          group: {
            position: [rnd() * width, rnd() * height],
            rotation: rnd() * 360,
            scale: [0.7 + rnd() * 0.8, 0.7 + rnd() * 1.2]
          }
        });
      }
      effects.push({ name: "Fast Box Blur", params: { "Blur Radius": step.blur === undefined ? 1.5 : step.blur, "Iterations": 1 } });
      if (!has(keys, "transform.position")) keys["transform.position"] = [[0, [0, -20]], [comp.duration, [step.drift === undefined ? 12 : step.drift, step.fall === undefined ? 90 : step.fall]]];
      if (!has(keys, "transform.rotation")) keys["transform.rotation"] = [[0, 0], [comp.duration, step.spin === undefined ? 8 : step.spin]];
    } else if (kind === "grid") {
      var horizon = step.horizon === undefined ? height * 0.52 : Number(step.horizon);
      var vanish = step.vanish || [width / 2, horizon];
      var lineColor = step.color || context.theme.accent;
      var lineOpacity = step.opacity === undefined ? 35 : Number(step.opacity);
      var rowsCount = step.rows === undefined ? 13 : Number(step.rows);
      for (i = 0; i < rowsCount; i += 1) {
        var t = i / (rowsCount - 1);
        var y = horizon + Math.pow(t, 2.1) * (height - horizon);
        shapes.push({
          kind: "rect", size: [width, 2], group: { position: [width / 2, y] },
          fill: lineColor, fillOpacity: lineOpacity * (0.35 + t * 0.65)
        });
      }
      var columns = step.cols === undefined ? 11 : Number(step.cols);
      for (i = 0; i < columns; i += 1) {
        var bottomX = (i / (columns - 1)) * width;
        var topX = vanish[0] + (bottomX - vanish[0]) * 0.02;
        var thickness = step.lineWidth === undefined ? 2 : Number(step.lineWidth);
        shapes.push({
          kind: "path", fill: lineColor, fillOpacity: lineOpacity * 0.8,
          vertices: [[bottomX, height], [bottomX + thickness, height],
            [topX + thickness * 0.25, horizon], [topX, horizon]]
        });
      }
      if (step.horizonGlow !== false) {
        shapes.push({
          kind: "ellipse", size: [width * 0.7, 90], fill: step.glowColor || context.theme.accent2,
          fillOpacity: 18, group: { position: [vanish[0], horizon - 45] }
        });
      }
      effects.push({ name: "Glow", params: { "Glow Threshold": 25, "Glow Radius": 30, "Glow Intensity": 0.5 } });
      if (!has(keys, "transform.position")) keys["transform.position"] = [[0, [0, 0]], [comp.duration, [0, step.raise === undefined ? -10 : step.raise]]];
    } else if (kind === "beams") {
      n = step.count === undefined ? 5 : Number(step.count);
      var beamColors = step.colors || [context.theme.accent, context.theme.accent2];
      for (i = 0; i < n; i += 1) {
        var beamLength = Math.max(width, height) * (1.1 + rnd() * 0.8);
        var beamWidth = 18 + rnd() * 90;
        shapes.push({
          kind: "rect", size: [beamLength, beamWidth], roundness: beamWidth / 2,
          fill: beamColors[i % beamColors.length], fillOpacity: 16 + rnd() * 30,
          group: {
            position: [width * (0.1 + rnd() * 0.8), height * (0.1 + rnd() * 0.8)],
            rotation: -55 + rnd() * 110
          }
        });
      }
      effects.push({ name: "Fast Box Blur", params: { "Blur Radius": step.blur === undefined ? 28 : step.blur, "Iterations": 3 } });
      if (step.glow !== false) effects.push({ name: "Glow", params: { "Glow Radius": 70, "Glow Intensity": 0.6 } });
      if (!has(keys, "transform.position")) keys["transform.position"] = [[0, [-30, 0]], [comp.duration, [30, -10]]];
    } else if (kind === "orbit") {
      var orbitCenter = step.center || [width / 2, height / 2];
      var ringCount = step.rings === undefined ? 3 : Number(step.rings);
      var orbitSpin = step.spin === undefined ? 40 : Number(step.spin);
      // Repeater rotation anchors to the layer origin on this host, which flings
      // the copies into an arc, so place every dot on the circle by hand.
      for (i = 0; i < ringCount; i += 1) {
        var radius = (step.radius === undefined ? Math.min(width, height) * 0.32 : Number(step.radius)) * (0.45 + i * 0.28);
        var dot = (step.dot === undefined ? 6 : Number(step.dot)) * (1 - i * 0.15);
        var copies = (step.count === undefined ? 28 : Number(step.count)) - i * 4;
        var turn = (i % 2 ? -orbitSpin * 0.7 : orbitSpin) * Math.PI / 180;
        for (var dotIndex = 0; dotIndex < copies; dotIndex += 1) {
          var angle = (dotIndex / copies) * Math.PI * 2;
          var fromX = orbitCenter[0] + Math.cos(angle) * radius;
          var fromY = orbitCenter[1] + Math.sin(angle) * radius;
          var toX = orbitCenter[0] + Math.cos(angle + turn) * radius;
          var toY = orbitCenter[1] + Math.sin(angle + turn) * radius;
          var appear = Math.min(0.25 + dotIndex * 0.008, comp.duration * 0.6);
          shapes.push({
            kind: "ellipse", size: [dot, dot],
            fill: i % 2 ? context.theme.accent2 : context.theme.accent,
            fillOpacity: 75 - i * 14,
            group: { position: [fromX, fromY] },
            groupKeys: {
              Position: [[0, [fromX, fromY]], [comp.duration, [toX, toY]]],
              Opacity: [[0, 0], [appear, 100]]
            },
            groupKeyEase: { Position: "linear", Opacity: "settle" }
          });
        }
      }
      effects.push({ name: "Glow", params: { "Glow Threshold": 20, "Glow Radius": 45, "Glow Intensity": 0.6 } });
    } else if (kind === "bars") {
      var barCount = step.count === undefined ? 26 : Number(step.count);
      var barGap = step.gap === undefined ? 10 : Number(step.gap);
      var barWidth = (width - barGap * (barCount + 1)) / barCount;
      var minH = step.minHeight === undefined ? 20 : Number(step.minHeight);
      var maxH = step.maxHeight === undefined ? height * 0.4 : Number(step.maxHeight);
      for (i = 0; i < barCount; i += 1) {
        var h = minH + Math.abs(Math.sin(i * 0.7 + seed)) * (maxH - minH);
        var barX = barGap + i * (barWidth + barGap);
        var barY = height - h;
        var land = Math.min(0.35 + i * 0.02, comp.duration * 0.8);
        shapes.push({
          kind: "rect", size: [barWidth, h], roundness: barWidth / 2,
          fill: step.color || (i % 3 === 0 ? context.theme.accent : context.theme.muted),
          fillOpacity: i % 3 === 0 ? 85 : 28,
          group: { position: [barX, barY] },
          groupKeys: { Position: [[0, [barX, barY + 430]], [land, [barX, barY]]] },
          groupEase: "settle"
        });
      }
    } else if (kind === "sparkles") {
      n = step.count === undefined ? 24 : Number(step.count);
      for (i = 0; i < n; i += 1) {
        var sparkle = 3 + rnd() * 9;
        shapes.push({
          kind: "star", points: 4, outer: sparkle, inner: sparkle * 0.18,
          fill: i % 4 === 0 ? context.theme.accent2 : context.theme.ink,
          fillOpacity: 80,
          group: { position: [rnd() * width, rnd() * height], rotation: rnd() * 90 },
          groupKeys: {
            opacity: [[0, 10], [rnd() * comp.duration, 90], [rnd() * comp.duration, 15],
              [comp.duration, 60]]
          },
          groupEase: "smooth"
        });
      }
      effects.push({ name: "Glow", params: { "Glow Threshold": 30, "Glow Radius": 20, "Glow Intensity": 0.8 } });
    } else {
      fail("unknown generator " + kind);
    }

    step.keys = keys;
    return {
      op: "shape", as: step.as, name: name,
      position: step.position, rotation: step.rotation, scale: step.scale,
      opacity: step.opacity, blend: step.blend,
      shapes: shapes, effects: effects, keys: keys
    };
  }

  // ------------------------------------------------------------ program

  function addControl(comp, spec, context) {
    var layer = comp.layers.addSolid([0, 0, 0], spec.name || spec.as || "Control",
      10, 10, Number(context.__totalDuration) || comp.duration);
    layer.name = spec.name || spec.as || "Control";
    for (var i = 0; i < (spec.controls || []).length; i += 1) {
      var def = spec.controls[i];
      var effect = layer.property("ADBE Effect Parade").addProperty(def.type || "Slider Control");
      if (def.name) effect.name = def.name;
      var val = def.slider;
      if (def.id && context[def.id] !== undefined) val = context[def.id];
      if (val !== undefined) effect.property("Slider").setValue(Number(val));
    }
    return layer;
  }

  function addTextAnimators(layer, specs, context) {
    if (!specs || !specs.length) return;
    var root = layer.property("ADBE Text Properties").property("ADBE Text Animators");
    for (var i = 0; i < specs.length; i += 1) {
      var def = specs[i];
      var animator = root.addProperty("ADBE Text Animator");
      animator.name = def.name || ("Animator " + (i + 1));
      var prop = animator.property("ADBE Text Animator Properties")
        .addProperty(def.property || "ADBE Text Opacity");
      var value = def.value === undefined ? 0 : resolve(def.value, context);
      if (def.property === "ADBE Text Fill Color" ||
        def.property === "ADBE Text Stroke Color") {
        var color = parseColor(value);
        if (color) value = color;
      }
      prop.setValue(value);
      var selector = animator.property("ADBE Text Selectors")
        .addProperty("ADBE Text Selector");
      var advanced = null;
      for (var k = 1; k <= selector.numProperties; k += 1) {
        if (selector.property(k).name === "Advanced") advanced = selector.property(k);
      }
      if (advanced) {
        // Units 2 selects words instead of characters — essential for Latin
        // type, where a word is the meaningful unit. Based On 2/3 selects by
        // random/order instead of index.
        var selectorSpec = def.selector || {};
        var units = def.units !== undefined ? def.units : selectorSpec.units;
        var basedOn = def.basedOn !== undefined ? def.basedOn : selectorSpec.basedOn;
        if (units !== undefined) {
          try { advanced.property("Units").setValue(Number(units)); }
          catch (error) { /* older hosts only have character units */ }
        }
        if (basedOn !== undefined) {
          try { advanced.property("Based On").setValue(Number(basedOn)); }
          catch (error) { /* optional on older hosts */ }
        }
        if (def.shape !== undefined) {
          advanced.property("Shape").setValue(Number(def.shape));
        }
        if (def.smoothness !== undefined) {
          try { advanced.property("Smoothness").setValue(Number(def.smoothness)); }
          catch (error) { /* optional */ }
        }
      }
      // An animated range selector moves the affected characters across the
      // text, which is the only way to get a real per-character offset in this
      // host (textIndex/textTotal are constant in animator expressions).
      var range = def.selector || {};
      for (var rk = 0; rk < 3; rk += 1) {
        var rangeName = ["Start", "End", "Offset"][rk];
        if (range[rangeName] !== undefined) {
          try {
            selector.property(rangeName).expression = String(resolve(range[rangeName], context));
          } catch (error) { /* selector properties are optional */ }
        }
      }
      if (def.expression) prop.expression = String(resolve(def.expression, context));
      if (def.keys) {
        try { keyProperty(prop, resolve(def.keys, context), def.ease || "smooth", 1); }
        catch (error) { /* baked animators are optional on older hosts */ }
      }
    }
  }

  function createStep(comp, step, context) {
    var op = step.op;
    if (op === "solid") {
      var solid = addSolid(comp, step, context);
      addControlEffects(solid, step.controls, context.__values || {});
      return solid;
    }
    if (op === "shape") return addShape(comp, step, context);
    if (op === "text") {
      var textLayer = addText(comp, step, context);
      addTextAnimators(textLayer, step.animators, context);
      return textLayer;
    }
    if (op === "control") return addControl(comp, step, context);
    if (op === "null") return addNull(comp, step, context);
    if (op === "adjustment") {
      var adjustment = addAdjustment(comp, step, context);
      addControlEffects(adjustment, step.controls, context.__values || {});
      return adjustment;
    }
    if (op === "generator") {
      var generated = generatorShape(step, context);
      return addShape(comp, generated, context);
    }
    fail("unknown step op " + op);
  }

  // A single text step can expand into one layer per character. This keeps a
  // preset usable with any string length instead of a fixed set of parameters.
  function expandProgram(program, context) {
    var out = [];
    var list = program || [];
    for (var i = 0; i < list.length; i += 1) {
      var step = list[i];
      if (step.op !== "text" || !step.perCharacter) {
        out.push({ step: step, ctx: context });
        continue;
      }
      var text = String(resolve(step.text, context));
      var layout = step.layout || {};
      var first = Number(layout.at === undefined ? 0.4 : layout.at);
      var stepTime = Number(layout.step === undefined ? 0.08 : layout.step);
      var spacing = Number(layout.spacing === undefined ? 200 : layout.spacing);
      var y = Number(layout.y === undefined ? 540 : layout.y);
      var total = text.length;
      if (layout.fit) {
        var frame = context.__comp ? context.__comp.width : 1920;
        var available = frame - 120;
        if (spacing * total > available) spacing = available / total;
        var sizeCap = spacing * 0.92;
        if (Number(step.size) > sizeCap) step = clone(step), step.size = Math.round(sizeCap);
      }
      var originX = Number(layout.start === undefined
        ? ((context.__comp ? context.__comp.width : 1920) / 2
           - (total - 1) * spacing / 2) : layout.start);
      var inDur = Number(context.__motionDurationIn) || 0.8;
      var outDur = Number(context.__motionDurationOut) || inDur;
      var totalTime = Number(context.__totalDuration) || 8;
      var outBase = Math.max(0.1, totalTime - outDur - (total - 1) * stepTime);
      for (var k = 0; k < total; k += 1) {
        var copy = clone(step);
        delete copy.perCharacter;
        delete copy.layout;
        copy.as = step.as + "_" + k;
        copy.text = text.charAt(k);
        copy.position = [originX + k * spacing, y];
        var child = {};
        for (var name in context) {
          if (Object.prototype.hasOwnProperty.call(context, name)) child[name] = context[name];
        }
        var at = first + k * stepTime;
        var oa = outBase + k * stepTime;
        child.tIa = at;
        child.tIb = at + inDur;
        child.tIc = at + inDur * 0.30;
        child.tId = at + inDur * 0.58;
        child.tOa = oa;
        child.tOb = oa + outDur;
        child.tOc = oa + outDur * 0.30;
        child.tOd = oa + outDur * 0.58;
        child.tAa = at;
        child.tAb = at + inDur;
        child.tAc = child.tIc;
        child.tAd = child.tId;
        if (layout.offsets) {
          var cx = originX + k * spacing;
          copy.keys = clone(copy.keys || {});
          var positions = [];
          for (var j = 0; j < layout.offsets.length; j += 1) {
            var item = layout.offsets[j];
            positions.push([Number(resolve(item[0], child)), [cx + item[1], y + item[2]]]);
          }
          copy.keys["transform.position"] = positions;
        }
        out.push({ step: copy, ctx: child });
      }
    }
    return out;
  }

  function execute(comp, program, context) {
    var layers = {};
    var expanded = expandProgram(program, context);
    for (var i = 0; i < expanded.length; i += 1) {
      var step = resolve(expanded[i].step, expanded[i].ctx);
      var ctx = expanded[i].ctx;
      var op = step.op;
      if (op === "effect" || op === "key" || op === "expr" || op === "parent" ||
        op === "mask" || op === "time" || op === "matte") {
        var target = layers[step.layer || step.target];
        if (!target) fail("step " + i + " refers to unknown layer " + (step.layer || step.target));
        if (op === "effect") applyEffects(target, step.effects || [step], ctx);
        else if (op === "key") {
          var keyOverrides = stepKeyEase(step);
          var keyEase = keyOverrides && has(keyOverrides, step.path)
            ? keyOverrides[step.path] : stepEase(step);
          keyProperty(layerProperty(target, step.path), step.keys, keyEase, 1);
        }
        else if (op === "expr") layerProperty(target, step.path).expression = String(step.expression);
        else if (op === "parent") {
          var parent = layers[step.to];
          if (!parent) fail("parent layer not found: " + step.to);
          target.parent = parent;
        } else if (op === "mask") applyMasks(target, [step], ctx);
        else if (op === "matte") {
          var matteTypes = {
            alpha: TrackMatteType.ALPHA,
            alphaInverted: TrackMatteType.ALPHA_INVERTED,
            luma: TrackMatteType.LUMA,
            lumaInverted: TrackMatteType.LUMA_INVERTED
          };
          var matteType = matteTypes[step.type || "alpha"];
          if (matteType === undefined) fail("unknown track matte type " + step.type);
          target.trackMatteType = matteType;
        }
        else if (op === "time") {
          if (step.in !== undefined) target.inPoint = step.in;
          if (step.out !== undefined) target.outPoint = step.out;
          if (step.start !== undefined) target.startTime = step.start;
        }
        continue;
      }
      var layer = createStep(comp, step, ctx);
      if (step.as) layers[step.as] = layer;
      if (step.effects) applyEffects(layer, step.effects, ctx);
      if (step.masks) applyMasks(layer, step.masks, ctx);
      if (step.keys) applyKeys(layer, step.keys, ctx, stepEase(step), stepKeyEase(step));
      if (step.expressions) {
        for (var path in step.expressions) {
          if (Object.prototype.hasOwnProperty.call(step.expressions, path)) {
            layerProperty(layer, path).expression = String(step.expressions[path]);
          }
        }
      }
      if (step.parent) {
        var parentLayer = layers[step.parent];
        if (!parentLayer) fail("parent layer not found: " + step.parent);
        layer.parent = parentLayer;
      }
    }
    return layers;
  }

  function demoPlate(comp, context) {
    var width = comp.width;
    var height = comp.height;
    var theme = context.theme;
    var backdrop = addSolid(comp, {
      color: theme.bg,
      gradient: { start: [0, 0], end: [width, height], from: theme.deep, to: theme.bg }
    }, context);
    backdrop.name = "Preview · backdrop";
    addShape(comp, {
      name: "Preview · person",
      shapes: [
        { kind: "ellipse", size: [width * 0.2, height * 0.3], fill: "#E8C9AE", group: { position: [width * 0.5, height * 0.4] } },
        { kind: "rect", size: [width * 0.42, height * 0.34], roundness: 120, fill: "#26384F", group: { position: [width * 0.5, height * 0.72] } }
      ]
    }, context);
    var colors = [theme.accent, theme.accent2, "#D96B8A", "#7C9CFF", theme.ink];
    for (var i = 0; i < colors.length; i += 1) {
      addShape(comp, {
        name: "Preview · swatch " + (i + 1),
        shapes: [{
          kind: "rect", size: [width * 0.11, height * 0.09], roundness: 6,
          fill: colors[i], fillOpacity: 95,
          group: { position: [width * (0.2 + i * 0.15), height * 0.86] }
        }]
      }, context);
    }
    addText(comp, {
      text: "COLOR CHECK", font: "Inter", fontStyle: "Bold", size: Math.round(height * 0.035),
      fill: theme.ink, tracking: 180, position: [width * 0.5, height * 0.12]
    }, context);
  }

  function buildComp(preset, values, options) {
    options = options || {};
    var context = buildContext(preset, values);
    var size = preset.size || [1920, 1080];
    var duration = options.duration || preset.duration || 8;
    var fps = preset.fps || 30;
    var name = uniqueName(options.name || ("CCB · " + preset.name));
    var comp = app.project.items.addComp(name, Math.round(size[0]), Math.round(size[1]), 1,
      duration, fps);
    context.__comp = comp;
    context.__totalDuration = duration;
    context.__values = values;
    if (preset.background && preset.background !== "transparent") {
      var background = parseColor(resolve(preset.background, context));
      if (background) comp.bgColor = [background[0], background[1], background[2]];
    } else {
      comp.bgColor = [0, 0, 0];
    }
    if (preset.mode === "grade" && options.preview) demoPlate(comp, context);
    execute(comp, preset.program, context);
    return comp;
  }

  function applyGrade(preset, values, options) {
    var target = findComp(options.target);
    if (!target) fail("select a composition before applying a grade preset");
    var context = buildContext(preset, values);
    context.__comp = target;
    var program = resolve(preset.program || [], context);
    var applied = 0;
    for (var i = 0; i < program.length; i += 1) {
      var step = program[i];
      if (step.op === "adjustment") {
        var layer = addAdjustment(target, step, context);
        if (step.effects) applyEffects(layer, step.effects, context);
        applied += 1;
      } else if (step.op === "effect") {
        var existing = target.selectedLayers && target.selectedLayers.length
          ? target.selectedLayers[0] : null;
        if (!existing) fail("grade program needs a layer or an adjustment step");
        applyEffects(existing, step.effects || [step], context);
      } else {
        fail("grade preset only accepts adjustment and effect steps");
      }
    }
    return { comp: target, layers: applied };
  }

  // A transition should never swallow a short neighbouring clip, and it should
  // never run past the end of the comp (a tail beyond the comp duration renders
  // as an empty dashed stripe). The transition is centred on the cut, so look
  // at the footage on each side of the cut separately: the left half is limited
  // by how much clip remains to the left of the cut, the right half by how much
  // remains to the right. The tighter side wins.
  function shortestFootageAround(comp, cut) {
    var reach = Math.max(2.5, Number(comp.duration) || 0);
    var leftBudget = 0;
    var rightBudget = 0;
    for (var i = 1; i <= comp.numLayers; i += 1) {
      var layer = comp.layer(i);
      var source = layer.source;
      if (!source) continue;
      var spanStart = Number(layer.inPoint);
      var spanEnd = Number(layer.outPoint);
      if (isNaN(spanStart) || isNaN(spanEnd) || spanEnd <= spanStart) continue;
      var distance = Math.min(Math.abs(spanStart - cut), Math.abs(spanEnd - cut));
      var straddles = spanStart <= cut && spanEnd >= cut;
      if (!straddles && distance > reach) continue;
      var sourceLen = source.duration !== undefined ? Number(source.duration) : Infinity;
      // Footage available to the left of the cut, and to the right of it.
      var left = Math.max(0, cut - spanStart);
      var right = Math.max(0, spanEnd - cut);
      if (left > leftBudget) leftBudget = Math.min(left, sourceLen);
      if (right > rightBudget) rightBudget = Math.min(right, sourceLen);
    }
    // Each half of the centred transition draws from its own side; the shorter
    // usable half caps the half-length, so the full length is twice that.
    var half = Math.min(leftBudget, rightBudget);
    if (half <= 0) half = Math.max(leftBudget, rightBudget);
    return half * 2;
  }

  function fitTransitionTiming(precomp, duration) {
    var inOut = Math.max(0.05, duration * 0.4);
    for (var i = 1; i <= precomp.numLayers; i += 1) {
      var layer = precomp.layer(i);
      var parade = null;
      try { parade = layer.property("ADBE Effect Parade"); } catch (error) { continue; }
      if (!parade) continue;
      var names = ["IN", "OUT", "DUR"];
      for (var n = 0; n < names.length; n += 1) {
        var effect = null;
        try { effect = parade.property(names[n]); } catch (error) { effect = null; }
        if (!effect) continue;
        try {
          effect.property("Slider").setValue(names[n] === "DUR" ? duration : inOut);
        } catch (error) { /* optional */ }
      }
    }
  }

  function apply(presetOrId, options) {
    options = options || {};
    var preset = typeof presetOrId === "string" ? getPreset(presetOrId) : presetOrId;
    if (!preset) fail("missing preset");
    if (options.catalog) setCatalog(options.catalog);
    var values = valuesFor(preset, options.values);
    if (preset.mode === "text-mask" || preset.mode === "camera") {
      var maskTarget = findComp(options.target || "active");
      if (!maskTarget) fail("select a composition before inserting a text transition");
      var followSource = values.followSource === true || values.followSource === 1
        || values.followSource === "true";
      var maskDuration = Number(values.duration);
      if (isNaN(maskDuration) || maskDuration <= 0) maskDuration = preset.duration || 1.2;
      // "Follow source" makes the transition as long as the shorter shot
      // beside the cut — no 1.2s or 35% ceiling. A manual duration is used
      // only when the checkbox is off.
      var shortest = shortestFootageAround(maskTarget, Number(maskTarget.time) || 0);
      if (followSource) {
        if (shortest > 0) {
          maskDuration = Math.max(0.15, shortest);
        } else {
          // No neighbouring footage to measure; fall back to what fits in the
          // comp so the transition is still as long as the edit allows.
          var compLen = Number(maskTarget.duration) || 0;
          if (compLen > 0) maskDuration = Math.max(0.15, compLen);
        }
      } else {
        var authoredDuration = preset.duration || 1.2;
        if (Math.abs(maskDuration - authoredDuration) < 0.001 && shortest > 0) {
          maskDuration = Math.max(0.15, Math.min(maskDuration, shortest * 0.35));
        }
      }
      var buildOptions = {};
      for (var optionKey in options) {
        if (Object.prototype.hasOwnProperty.call(options, optionKey)) {
          buildOptions[optionKey] = options[optionKey];
        }
      }
      buildOptions.duration = maskDuration;
      var maskComp = buildComp(preset, values, buildOptions);
      var maskLayer = maskTarget.layers.add(maskComp);
      maskLayer.name = "* " + String(preset.name).replace(/^\*\s*/, "");
      var maskCentre = Number(maskTarget.time) || 0;
      // Keep the transition from running past the end of the comp: a tail
      // beyond the comp duration draws as an empty dashed stripe. If the
      // centred window does not fit, slide it back so it ends on the comp end.
      var compEnd = Number(maskTarget.duration) || 0;
      var startTime = maskCentre - maskDuration / 2;
      if (compEnd > 0) {
        if (startTime + maskDuration > compEnd) {
          startTime = Math.max(0, compEnd - maskDuration);
        }
        if (maskDuration > compEnd) maskDuration = compEnd;
        if (startTime < 0) startTime = 0;
        if (startTime + maskDuration > compEnd) startTime = compEnd - maskDuration;
      }
      maskLayer.startTime = startTime;
      maskLayer.outPoint = startTime + maskDuration;
      fitTransitionTiming(maskComp, maskDuration);
      var maskIntensity = Number(values.intensity);
      if (!isNaN(maskIntensity)) {
        maskLayer.transform.opacity.setValue(Math.max(0, Math.min(100, maskIntensity)));
      }
      if (options.open !== false) maskTarget.openInViewer();
      return {
        action: preset.mode, preset: preset.id, layer: maskLayer.id,
        duration: maskDuration,
        comp: { id: maskTarget.id, name: maskTarget.name,
                width: maskTarget.width, height: maskTarget.height },
        source: { id: maskComp.id, name: maskComp.name }
      };
    }
    if (preset.mode === "transition") {
      var targetComp = findComp(options.target || "active");
      if (!targetComp) fail("select a composition before inserting a transition");
      var scriptPath = "";
      try { scriptPath = (typeof $ !== "undefined" && $.fileName) ? $.fileName : ""; }
      catch (error) { scriptPath = ""; }
      var folder = options.aepDir;
      if (!folder && typeof TC_TRANSITION_DIR !== "undefined" && TC_TRANSITION_DIR) {
        folder = TC_TRANSITION_DIR;
      }
      if (!folder && scriptPath && scriptPath.indexOf("/") >= 0) {
        folder = scriptPath.substring(0, scriptPath.lastIndexOf("/"));
      }
      if (!folder) fail("cannot resolve the transition AEP folder");
      var aepPath = /TextCraftTransitions$/.test(folder)
        ? folder + "/" + preset.aep
        : folder + "/TextCraftTransitions/" + preset.aep;
      app.run("file.importAep", { path: aepPath, allowLosses: true });
      var orientation = targetComp.width > targetComp.height ? "16x9" : "9x16";
      var displayName = preset.name.replace(/^\*\s*/, "");
      var wanted = "CT " + displayName + " " + orientation;
      var source = null;
      for (var ti = 1; ti <= app.project.numItems; ti += 1) {
        var item = app.project.item(ti);
        if (item.name === wanted ||
            item.name.indexOf(displayName + " " + orientation) >= 0) {
          source = item; break;
        }
      }
      if (!source) fail("transition composition not found: " + wanted);
      var inserted = targetComp.layers.add(source);
      inserted.name = "* " + displayName;
      var duration = Number(values.duration);
      var intensity = Number(values.intensity);
      if (isNaN(duration) || duration <= 0) duration = 1.2;
      if (isNaN(intensity)) intensity = 100;
      var centre = Number(targetComp.time) || 0;
      // Follow the shorter shot beside the cut when asked, exactly like the
      // text transitions, so the slider is only a fallback.
      var aepFollow = values.followSource === true || values.followSource === 1
        || values.followSource === "true";
      if (aepFollow) {
        var aepShortest = shortestFootageAround(targetComp, centre);
        if (aepShortest > 0) duration = Math.max(0.15, aepShortest);
        else if (Number(targetComp.duration) > 0) duration = Number(targetComp.duration);
      }
      // The source comps cut at 0.48 s; keep that point locked to the playhead
      // and let the duration slider trim the visible window around it. Never
      // let the window run past the comp end (that renders as a dashed tail).
      var aepCompEnd = Number(targetComp.duration) || 0;
      var aepStart = centre - 0.48;
      if (aepCompEnd > 0) {
        if (duration > aepCompEnd) duration = aepCompEnd;
        if (aepStart + duration > aepCompEnd) aepStart = aepCompEnd - duration;
        if (aepStart < 0) aepStart = 0;
      }
      inserted.startTime = aepStart;
      inserted.outPoint = aepStart + duration;
      inserted.transform.opacity.setValue(Math.max(0, Math.min(100, intensity)));
      if (options.open !== false) targetComp.openInViewer();
      return {
        action: "transition", preset: preset.id, layer: inserted.id,
        duration: duration,
        comp: { id: targetComp.id, name: targetComp.name,
                width: targetComp.width, height: targetComp.height }
      };
    }
    var action = options.action;
    if (!action) {
      if (preset.mode === "grade") action = "apply";
      else action = options.target ? "insert" : "build";
    }
    if (preset.mode === "grade" || action === "apply") {
      if (action === "build" || options.preview) {
        var previewComp = buildComp(preset, values, {
          name: options.name || ("CCB · " + preset.name + " (preview)"),
          preview: true
        });
        if (options.open !== false) previewComp.openInViewer();
        return {
          action: "preview", preset: preset.id,
          comp: { id: previewComp.id, name: previewComp.name, width: previewComp.width, height: previewComp.height }
        };
      }
      var graded = applyGrade(preset, values, options);
      if (options.open !== false) graded.comp.openInViewer();
      return {
        action: "apply", preset: preset.id,
        comp: { id: graded.comp.id, name: graded.comp.name, width: graded.comp.width, height: graded.comp.height },
        layers: graded.layers
      };
    }

    var target = findComp(options.target);
    var buildOptions = options;
    if (target && options.duration === undefined && preset.mode === "overlay") {
      buildOptions = {};
      for (var opt in options) {
        if (Object.prototype.hasOwnProperty.call(options, opt)) buildOptions[opt] = options[opt];
      }
      buildOptions.duration = target.duration;
    }
    if (preset.mode === "overlay" && target && action !== "build") {
      var ctx = buildContext(preset, values);
      ctx.__comp = target;
      ctx.__totalDuration = target.duration;
      ctx.__values = values;
      var inserted = execute(target, preset.program, ctx);
      var startAt = options.at === undefined ? Number(target.time) : Number(options.at);
      if (isNaN(startAt) || startAt < 0) startAt = 0;
      var ids = [];
      for (var lyr in inserted) {
        if (Object.prototype.hasOwnProperty.call(inserted, lyr) && inserted[lyr]) {
          if (inserted[lyr].inPoint !== undefined && startAt > 0) {
            inserted[lyr].inPoint = startAt;
          }
          if (inserted[lyr].id) ids.push(inserted[lyr].id);
        }
      }
      if (options.open !== false) target.openInViewer();
      return {
        action: "overlay", preset: preset.id,
        comp: { id: target.id, name: target.name, width: target.width, height: target.height },
        layers: ids
      };
    }

    var comp = buildComp(preset, values, buildOptions);
    if (action === "build") {
      if (options.open !== false) comp.openInViewer();
      return {
        action: "build", preset: preset.id,
        comp: { id: comp.id, name: comp.name, width: comp.width, height: comp.height, duration: comp.duration }
      };
    }

    if (!target) fail("select a composition before inserting a preset");
    // Presets flagged fixedDuration keep their authored length even when the
    // target comp is longer (their baked timing would otherwise be stretched).
    if (!preset.fixedDuration && options.duration === undefined &&
      target.duration > comp.duration && preset.mode !== "overlay") {
      try { comp.duration = target.duration; } catch (error) { /* keep the authored duration */ }
    }
    var layer = target.layers.add(comp);
    layer.name = comp.name;
    // Insert at the playhead for fixed-duration presets, at 0 for regular
    // compositions.
    var at = options.at === undefined
      ? (preset.fixedDuration ? (Number(target.time) || 0) : 0)
      : Number(options.at);
    if (at) layer.startTime = at;
    if (preset.fixedDuration) {
      var layerEnd = Number(target.duration) || 0;
      if (layerEnd > 0 && at + comp.duration > layerEnd) {
        try { layer.outPoint = layerEnd; } catch (error) { /* keep authored */ }
      }
    }
    if (options.open !== false) target.openInViewer();
    return {
      action: action === "overlay" || preset.mode === "overlay" ? "overlay" : "insert",
      preset: preset.id,
      comp: { id: target.id, name: target.name, width: target.width, height: target.height },
      layer: layer.id,
      source: { id: comp.id, name: comp.name }
    };
  }

  function describe(preset) {
    return {
      id: preset.id,
      name: preset.name,
      category: preset.category,
      mode: preset.mode || "composition",
      summary: preset.summary,
      tags: preset.tags || [],
      size: preset.size,
      duration: preset.duration,
      fps: preset.fps,
      params: preset.params || []
    };
  }

  function bake(options) {
    options = options || {};
    var comp = app.project.activeItem;
    if (!comp || !comp.layer) fail("select a composition first");
    var target = null;
    if (options.layer) {
      var wanted = options.layer;
      for (var w = 1; w <= comp.numLayers; w += 1) {
        var candidate = comp.layer(w);
        if (candidate.name === wanted || String(candidate.id) === String(wanted)
          || w === Number(wanted)) { target = candidate; break; }
      }
    }
    if (!target && comp.selectedLayers && comp.selectedLayers.length) {
      target = comp.selectedLayers[0];
    }
    if (!target) fail("select the text overlay layer first");
    var root = null;
    try { root = target.property("ADBE Text Properties").property("ADBE Text Animators"); }
    catch (error) { fail("selected layer has no text animators"); }
    var frame = comp.frameDuration || (1 / 30);
    var from = Number(target.inPoint);
    var to = Number(target.outPoint);
    if (isNaN(from) || isNaN(to) || to <= from) fail("layer has no usable duration");
    var baked = 0;
    for (var i = 1; i <= root.numProperties; i += 1) {
      var animator = root.property(i);
      var props = animator.property("ADBE Text Animator Properties");
      for (var j = 1; j <= props.numProperties; j += 1) {
        var property = props.property(j);
        if (!property.expressionEnabled || !property.expression) continue;
        var samples = [];
        for (var t = from; t <= to + frame * 0.5; t += frame) {
          samples.push([Math.min(t, to), property.valueAtTime(Math.min(t, to), false)]);
        }
        property.expressionEnabled = false;
        property.expression = "";
        while (property.numKeys > 0) property.removeKey(1);
        for (var k = 0; k < samples.length; k += 1) {
          property.setValueAtTime(samples[k][0], samples[k][1]);
        }
        var count = property.numKeys;
        for (var q = 1; q <= count; q += 1) {
          try {
            property.setInterpolationTypeAtKey(q, KeyframeInterpolationType.BEZIER,
              KeyframeInterpolationType.BEZIER);
            property.setTemporalEaseAtKey(q, [new KeyframeEase(0, 80)],
              [new KeyframeEase(0, 20)]);
          } catch (ignored) {}
        }
        baked += 1;
      }
    }
    return { baked: baked, layer: target.name, from: from, to: to };
  }

  function findLayerByName(comp, name) {
    for (var i = 1; i <= comp.numLayers; i += 1) {
      if (comp.layer(i).name === name) return comp.layer(i);
    }
    return null;
  }

  function applyCameraExpressions(layer, map) {
    if (!layer || !map) return;
    for (var key in map) {
      if (!has(map, key)) continue;
      try { layerProperty(layer, key).expression = String(map[key]); }
      catch (error) { /* a missing transform channel should not kill the swap */ }
    }
  }

  function cameraPresetFor(layer, id) {
    var found = null;
    if (id) {
      try { found = getPreset(id); } catch (error) { found = null; }
    }
    if (!found) {
      var wanted = String(layer.name || "").replace(/^\*\s*/, "");
      var list = presets();
      for (var i = 0; i < list.length; i += 1) {
        if (list[i].mode === "camera" && list[i].name === wanted) {
          found = list[i];
          break;
        }
      }
    }
    return found && found.mode === "camera" ? found : null;
  }

  // Swap the plate behind a text-mask transition for real footage. The plate
  // keeps its layer order and track matte, so the text mask stays intact.
  function replaceTransitionBackground(options) {
    options = options || {};
    var comp = findComp(options.target || "active");
    if (!comp) fail("select a composition");
    var selected = comp.selectedLayers;
    var layer = options.layer
      ? (function () {
          for (var i = 1; i <= comp.numLayers; i += 1) {
            if (comp.layer(i).name === options.layer) return comp.layer(i);
          }
          return null;
        }())
      : (selected && selected[0]);
    if (!layer || !layer.source || !layer.source.layers) {
      fail("select the text-transition precomp layer");
    }
    var source = layer.source;
    var plate = null;
    for (var j = 1; j <= source.numLayers; j += 1) {
      var candidate = source.layer(j);
      if (candidate.name === "转场画面") { plate = candidate; break; }
    }
    if (!plate) fail("transition background not found in " + source.name);
    var paths = options.paths || [options.path];
    var imported = app.run("file.import", { paths: paths });
    var ids = (imported && imported.items) || [];
    var items = [];
    for (var k = 0; k < ids.length; k += 1) {
      var found = null;
      for (var m = 1; m <= app.project.numItems; m += 1) {
        if (app.project.item(m).id === ids[k]) { found = app.project.item(m); break; }
      }
      if (found) items.push(found);
    }
    if (items.length !== paths.length) fail("import failed");
    var incoming = items[items.length - 1];
    app.run("layer.replaceSource", {
      comp: source.id, layer: plate.id, item: incoming.id, fixExpressions: true
    });
    try {
      var parade = plate.property("ADBE Effect Parade");
      // Keep the IN / OUT / 强度 controls: every camera-move expression reads
      // them. Only the placeholder gradient / vignette / blur is discarded.
      for (var pi = parade.numProperties; pi >= 1; pi -= 1) {
        var fxName = parade.property(pi).name;
        if (fxName !== "IN" && fxName !== "OUT" && fxName !== "强度" && fxName !== "DUR") {
          parade.property(pi).remove();
        }
      }
    } catch (error) { /* effects are optional */ }

    // Camera transitions carry their own matched A/B choreography. Re-apply
    // the incoming move after replaceSource (which can drop expressions), give
    // the outgoing shot the complementary move, and lift the lens/flash layers
    // above both so the cut happens under one shared camera effect.
    var cameraPreset = cameraPresetFor(layer, options.preset);
    if (cameraPreset) {
      var camera = cameraPreset.camera || {};
      applyCameraExpressions(plate, camera.in);
      try { plate.property("Transform").property("Opacity").expression = ""; }
      catch (error) { /* optional */ }
      try { plate.property("Transform").property("Opacity").setValue(100); }
      catch (error) { /* optional */ }

      var cameraOutgoing = [];
      if (items.length > 1) {
        var ahead = source.layers.add(items[items.length - 2]);
        ahead.name = "前段画面";
        ahead.transform.anchorPoint.setValue([960, 540]);
        ahead.transform.position.setValue([960, 540]);
        ahead.transform.scale.setValue([100, 100]);
        addControlEffects(ahead, [
          { name: "DUR", id: "duration", slider: 1.2 },
          { name: "强度", id: "intensity", slider: 100 }
        ], {});
        applyCameraExpressions(ahead, camera.out);
        cameraOutgoing.push(ahead.id);
      }

      var flashLayer = findLayerByName(source, "闪光");
      if (flashLayer) {
        try { flashLayer.moveToBeginning(); } catch (error) { /* optional */ }
      }
      var streakLayer = findLayerByName(source, "光痕");
      if (streakLayer) {
        try { streakLayer.moveToBeginning(); } catch (error) { /* optional */ }
      }
      var lensLayer = findLayerByName(source, "镜头");
      if (lensLayer) {
        try { lensLayer.moveToBeginning(); } catch (error) { /* optional */ }
      }

      var cameraDuration = 0;
      try { cameraDuration = Number(plate.effect("DUR")("Slider")); }
      catch (error) { cameraDuration = 0; }
      if (isNaN(cameraDuration) || cameraDuration <= 0) {
        cameraDuration = Number(source.duration) || 1.2;
      }
      fitTransitionTiming(source, cameraDuration);
      return {
        action: "replace-background", preset: cameraPreset.id,
        layer: plate.id, item: incoming.id, outgoing: cameraOutgoing,
        ignored: Math.max(0, items.length - 2),
        comp: { id: source.id, name: source.name }
      };
    }

    var outgoingIds = [];
    var outgoingCount = items.length - 1;
    if (outgoingCount > 0) {
      // The incoming plate sits below the added clips, so keep it fully opaque
      // underneath them: fading it too would dip the whole frame darker in the
      // middle of the handoff.
      try { plate.property("Transform").property("Opacity").expression = ""; }
      catch (error) { /* optional */ }
      try { plate.property("Transform").property("Opacity").setValue(100); }
      catch (error) { /* optional */ }
    }
    var timing = [
      'var k=effect("强度")("Slider")/100;',
      'var tin=effect("IN")("Slider");',
      'var tout=effect("OUT")("Slider");',
      'var start=thisLayer.inPoint;',
      'var end=thisLayer.outPoint;',
      'function ease(x){return 1-Math.pow(1-x,3);}',
      'var pin=time<=start?0:(time>=start+tin?1:(time-start)/tin);',
      'var pout=time<=end-tout?0:(time>=end?1:(time-(end-tout))/tout);',
      'var q=ease(pin)*(1-ease(pout));'
    ].join("\n");
    for (var oi = outgoingCount - 1; oi >= 0; oi -= 1) {
      // Add the clips back-to-front: this host stacks the newest layer on top,
      // so the first clip in the list ends up on top and leaves first.
      var ahead = source.layers.add(items[oi]);
      ahead.name = "前段画面 " + (oi + 1);
      ahead.transform.anchorPoint.setValue([960, 540]);
      ahead.transform.position.setValue([960, 540]);
      ahead.transform.scale.setValue([150, 150]);
      addControlEffects(ahead, [
        { name: "IN", id: "inTime", slider: 0.2 },
        { name: "OUT", id: "outTime", slider: 0.2 },
        { name: "强度", id: "intensity", slider: 100 },
        { name: "DUR", id: "duration", slider: 1.2 }
      ], {});
      var fraction = outgoingCount === 1 ? 1 : 1 / outgoingCount;
      var local = 'var dur=effect("DUR")("Slider");'
        + 'var u=Math.max(0,Math.min(1,(time-thisLayer.inPoint)/Math.max(0.05,dur)));'
        + 'var ql=Math.max(0,Math.min(1,(u-' + (oi * fraction).toFixed(4)
        + ')/' + fraction.toFixed(4) + '));';
      ahead.property("Transform").property("Opacity").expression =
        timing + "\n" + local
        + "\nvar fade=Math.min(1,ql/0.65);\n100*(1-fade*fade*(3-2*fade));";
      ahead.property("Transform").property("Scale").expression =
        timing + "\n" + local + "\n[150+190*k*ql,150+190*k*ql];";
      try {
        ahead.effect.addProperty("Directional Blur").property("Length").expression =
          timing + "\n" + local + "\n90*k*ql*(1-ql);";
      } catch (error) { /* blur is optional */ }
      ahead.property("Transform").property("Rotation").expression =
        timing + "\n" + local + "\n" + ((oi % 2 ? 1 : -1) * 3)
        + "*k*ql;";
      outgoingIds.push(ahead.id);
    }
    var plateDuration = 0;
    try { plateDuration = Number(plate.effect("DUR")("Slider")); }
    catch (error) { plateDuration = 0; }
    if (isNaN(plateDuration) || plateDuration <= 0) {
      plateDuration = Number(source.duration) || 1.2;
    }
    // The outer layer was already trimmed to the chosen duration by apply();
    // do not re-fit here or a manual duration would be overwritten.
    fitTransitionTiming(source, plateDuration);
    return {
      action: "replace-background", layer: plate.id, item: incoming.id,
      outgoing: outgoingIds, comp: { id: source.id, name: source.name }
    };
  }

  // ------------------------------------------------------------ easing curves
  // Text animations are expressions, so their easing cannot live on a
  // keyframe. Instead the curve is data: four cubic-Bezier control points the
  // preset carries, baked into the expression string. The evaluator below is
  // the same cubic-Bezier solve CSS, the browser and every motion tool use, so
  // a curve dialed here reads identically everywhere. Nothing here depends on
  // any other tool; a curve is part of the preset.
  var CURVE_DEFAULT = [0.33, 0.0, 0.67, 1.0]; // a gentle ease-in-out

  var CURVES = [
    { id: "linear", label: "线性", points: [0, 0, 1, 1] },
    { id: "softout", label: "柔和", points: [0.32, 0.94, 0.6, 1] },
    { id: "easeout", label: "缓出", points: [0.25, 0.46, 0.45, 0.94] },
    { id: "expoout", label: "疾出", points: [0.16, 1, 0.3, 1] },
    { id: "easein", label: "缓入", points: [0.42, 0, 1, 1] },
    { id: "sharpin", label: "急入", points: [0.4, 0, 0.68, 0.06] },
    { id: "both", label: "双向", points: [0.66, 0, 0.34, 1] },
    { id: "smooth", label: "平滑", points: [0.37, 0, 0.63, 1] },
    { id: "snap", label: "骤停", points: [0.9, 0, 0.1, 1] },
    { id: "anticipate", label: "预备", points: [0.6, -0.28, 0.73, 0.04] },
    { id: "overshoot", label: "过冲", points: [0.17, 0.89, 0.32, 1.27] },
    { id: "backout", label: "回弹", points: [0.34, 1.56, 0.64, 1] },
    { id: "backinout", label: "重冲", points: [0.68, -0.6, 0.32, 1.6] },
    { id: "gentle", label: "轻缓", points: [0.45, 0, 0.55, 1] },
    { id: "earlyheavy", label: "前快", points: [0.3, 0, 0.6, 1] },
    { id: "lateheavy", label: "后快", points: [0.7, 0, 0.4, 1] }
  ];

  function axisAt(t, first, second) {
    var c = 3 * first;
    var b = 3 * (second - first) - c;
    var a = 1 - c - b;
    return ((a * t + b) * t + c) * t;
  }

  function axisSlope(t, first, second) {
    var c = 3 * first;
    var b = 3 * (second - first) - c;
    var a = 1 - c - b;
    return (3 * a * t + 2 * b) * t + c;
  }

  function curveSolve(x, first, second) {
    var t = x;
    var i;
    for (i = 0; i < 9; i += 1) {
      var error = axisAt(t, first, second) - x;
      if (Math.abs(error) < 1e-8) return t;
      var gradient = axisSlope(t, first, second);
      if (Math.abs(gradient) < 1e-8) break;
      t -= error / gradient;
    }
    var low = 0;
    var high = 1;
    t = x;
    for (i = 0; i < 32; i += 1) {
      var value = axisAt(t, first, second);
      if (Math.abs(value - x) < 1e-8) break;
      if (value < x) low = t; else high = t;
      t = (low + high) / 2;
    }
    return t;
  }

  // Curve values live on the preset as numbers; fall back to the gentle S.
  function curvePoints(values) {
    values = values || {};
    var points = [
      Number(values.curveX1), Number(values.curveY1),
      Number(values.curveX2), Number(values.curveY2)
    ];
    for (var i = 0; i < 4; i += 1) {
      if (isNaN(points[i])) points[i] = CURVE_DEFAULT[i];
    }
    return points;
  }

  function curveEase(x, x1, y1, x2, y2) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    return axisAt(curveSolve(x, x1, x2), y1, y2);
  }

  // The expression snippet every text generator appends so `es(p)` follows the
  // preset's curve instead of a fixed smoothstep. Self-contained: it defines
  // its own axis/solve/es so it never relies on another property's variables.
  function curveExpression(values) {
    var p = curvePoints(values);
    return [
      "function __ax(t,a,b){var c=3*a;var e=3*(b-a)-c;var f=1-c-e;return ((f*t+e)*t+c)*t;}",
      "function __sl(t,a,b){var c=3*a;var e=3*(b-a)-c;var f=1-c-e;return (3*f*t+2*e)*t+c;}",
      "function __sv(x,a,b){var t=x,i;for(i=0;i<9;i++){var r=__ax(t,a,b)-x;if(Math.abs(r)<1e-8)return t;var g=__sl(t,a,b);if(Math.abs(g)<1e-8)break;t-=r/g;}var lo=0,hi=1;t=x;for(i=0;i<32;i++){var v=__ax(t,a,b);if(Math.abs(v-x)<1e-8)break;if(v<x)lo=t;else hi=t;t=(lo+hi)/2;}return t;}",
      "function es(x){if(x<=0)return 0;if(x>=1)return 1;return __ax(__sv(x," + p[0] + "," + p[2] + ")," + p[1] + "," + p[3] + ");}"
    ].join("");
  }

  return {
    version: VERSION,
    bake: bake,
    replaceTransitionBackground: replaceTransitionBackground,
    setCatalog: setCatalog,
    curves: function () { return CURVES; },
    curveEase: curveEase,
    curvePoints: curvePoints,
    curveExpression: curveExpression,
    catalog: function () { return catalog; },
    themes: themes,
    themeOptions: themeOptions,
    categories: categories,
    presets: presets,
    getPreset: getPreset,
    defaultValues: defaultValues,
    valuesFor: valuesFor,
    describe: describe,
    apply: apply,
    build: function (presetOrId, options) {
      options = options || {};
      var preset = typeof presetOrId === "string" ? getPreset(presetOrId) : presetOrId;
      var values = valuesFor(preset, options.values);
      var comp = buildComp(preset, values, options);
      if (options.open !== false) comp.openInViewer();
      return comp;
    }
  };
})();
