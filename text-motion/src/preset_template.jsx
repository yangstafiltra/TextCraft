/*
 * Animation-preset source template.
 *
 * The build tool substitutes __PARAMS__ with a JSON literal before running
 * this file. It creates one text layer carrying the requested animator and
 * effects, then selects the relevant properties so `anim.savePreset` writes
 * the whole animator plus the effects into a reusable .ecpreset.
 *
 * Apache-2.0. Copyright BlockEffect contributors.
 */

var P = __PARAMS__;

var c = app.project.items.addComp("Preset Source", 1920, 1080, 1, 2.0, 30);
var L = c.layers.addText("占位");
var doc = L.property("ADBE Text Properties").property("ADBE Text Document").value;
doc.font = "Noto Sans CJK SC";
doc.fontSize = 180;
doc.fillColor = [1, 1, 1];
L.property("ADBE Text Properties").property("ADBE Text Document").setValue(doc);
L.property("Transform").property("Position").setValue([960, 540]);

var anim = L.property("ADBE Text Properties").property("ADBE Text Animators")
  .addProperty("ADBE Text Animator");
var ap = anim.property("ADBE Text Animator Properties");
var animatedProps = [];
var animProps = {};

function addAnim(name, value) {
  var p = ap.addProperty(name);
  p.setValue(value);
  animatedProps.push(p);
  animProps[name] = p;
  return p;
}

function setKeys(prop, keys) {
  if (!keys) return;
  while (prop.numKeys > 0) prop.removeKey(1);
  for (var i = 0; i < keys.length; i += 1) {
    prop.setValueAtTime(keys[i][0], keys[i][1]);
  }
}

addAnim("ADBE Text Opacity", 0);
if (P.position) addAnim("ADBE Text Position 3D", P.position);
if (P.scale) addAnim("ADBE Text Scale 3D", P.scale);
if (P.rotation) addAnim("ADBE Text Rotation", P.rotation);
if (P.tracking) addAnim("ADBE Text Tracking Amount", P.tracking);
if (P.fillColor) addAnim("ADBE Text Fill Color", P.fillColor);
if (P.strokeWidth) addAnim("ADBE Text Stroke Width", P.strokeWidth);
if (P.blur) addAnim("ADBE Text Blur", P.blur);

var sel = anim.property("ADBE Text Selectors").addProperty("ADBE Text Selector");
var adv = null;
for (var i = 1; i <= sel.numProperties; i += 1) {
  if (sel.property(i).name === "Advanced") adv = sel.property(i);
}
adv.property("Shape").setValue(P.shape);

var amt = adv.property("Amount");
if (P.amountKeys) {
  setKeys(amt, P.amountKeys);
} else {
  amt.setValueAtTime(0.0, P.amountFrom);
  amt.setValueAtTime(P.duration, P.amountTo);
  amt.setValueAtTime(2.0, P.amountTo);
}
setKeys(animProps["ADBE Text Position 3D"], P.positionKeys);
setKeys(animProps["ADBE Text Opacity"], P.opacityKeys);
try {
  amt.setInterpolationTypeAtKey(1, KeyframeInterpolationType.BEZIER,
    KeyframeInterpolationType.BEZIER);
  amt.setInterpolationTypeAtKey(2, KeyframeInterpolationType.BEZIER,
    KeyframeInterpolationType.BEZIER);
  amt.setTemporalEaseAtKey(1, [new KeyframeEase(0, 70)],
    [new KeyframeEase(0, 12)]);
  amt.setTemporalEaseAtKey(2, [new KeyframeEase(0, 82)],
    [new KeyframeEase(0, 18)]);
} catch (e) {}

var selectedEffects = [];
if (P.wipe) {
  var w = L.property("ADBE Effect Parade").addProperty("Linear Wipe");
  w.property("Wipe Angle").setValue(90);
  w.property("Feather").setValue(28);
  var wc = w.property("Transition Completion");
  setKeys(wc, P.wipeKeys);
  selectedEffects.push(wc);
}
if (P.smear) {
  var d = L.property("ADBE Effect Parade").addProperty("Directional Blur");
  d.property("Direction").setValue(P.direction);
  var len = d.property("Blur Length");
  len.setValueAtTime(0.0, P.smear);
  len.setValueAtTime(Math.min(0.6, P.duration), 0);
  len.setValueAtTime(2.0, 0);
  selectedEffects.push(len);
}

// Selection must happen last: earlier property edits clear the selection.
for (var j = 0; j < selectedEffects.length; j += 1) selectedEffects[j].selected = true;
animatedProps[0].selected = true;

"preset source ready";
