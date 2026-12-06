#!/usr/bin/env python3
"""Build the text-motion preset library.

For every motion an IN preset and an OUT preset are written to presets/.
Apply a preset by selecting a text layer, moving the playhead to the desired
start time, and running anim.applyPreset (or the Effects & Presets panel).

Usage:
  export EFFECTCRAFT_CLI=/path/to/effectcraft-cli
  python3 tools/build.py
  python3 tools/build.py --only presets
"""
import argparse
import json
import os
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEMPLATE = ROOT / "src" / "preset_template.jsx"
PRESETS = ROOT / "presets"
WORK = ROOT / "work"

# The animator values are offsets from the character's laid-out position.
# Shape 2 = ramp up (left to right), Shape 3 = ramp down (right to left).
MOTIONS = {
    "slide": {
        "name": "横向滑入",
        "position": [300, 0, 0],
        "blur": [20, 20],
        "direction": 0,
        "smear": 130,
        "shape": 2,
        "in_duration": 0.80,
        "out_duration": 0.60,
    },
    "rise": {
        "name": "下方升起",
        "position": [0, 220, 0],
        "blur": [0, 20],
        "direction": 90,
        "smear": 120,
        "shape": 2,
        "in_duration": 0.85,
        "out_duration": 0.60,
    },
    "focus": {
        "name": "失焦聚焦",
        "scale": [82, 82, 100],
        "blur": [28, 28],
        "shape": 2,
        "in_duration": 0.70,
        "out_duration": 0.55,
    },
    "drift": {
        "name": "斜向漂移",
        "position": [260, 100, 0],
        "rotation": -5,
        "blur": [16, 16],
        "direction": 20,
        "smear": 120,
        "shape": 2,
        "in_duration": 0.85,
        "out_duration": 0.60,
    },
    "soft": {
        "name": "柔焦浮现",
        "blur": [32, 32],
        "shape": 2,
        "in_duration": 0.90,
        "out_duration": 0.60,
    },
    "drop": {
        "name": "上方落下",
        "position": [0, -240, 0],
        "blur": [0, 22],
        "direction": 90,
        "smear": 130,
        "shape": 2,
        "in_duration": 0.85,
        "out_duration": 0.60,
    },
    "tracking": {
        "name": "字距展开",
        "tracking": -42,
        "blur": [12, 12],
        "shape": 2,
        "in_duration": 0.80,
        "out_duration": 0.60,
    },
    "spin": {
        "name": "旋转落位",
        "position": [0, -70, 0],
        "rotation": -14,
        "blur": [14, 14],
        "direction": 90,
        "smear": 80,
        "shape": 2,
        "in_duration": 0.85,
        "out_duration": 0.60,
    },
    "bloom": {
        "name": "暖色闪现",
        "fillColor": [1, 0.78, 0.42, 1],
        "blur": [24, 24],
        "shape": 2,
        "in_duration": 0.75,
        "out_duration": 0.55,
    },
    "pop": {
        "name": "放大回弹",
        "scale": [135, 135, 100],
        "blur": [18, 18],
        "shape": 2,
        "in_duration": 0.55,
        "out_duration": 0.50,
    },
    "reveal": {
        "name": "纯净显出",
        "shape": 2,
        "in_duration": 0.70,
        "out_duration": 0.50,
    },
    "typewriter": {
        "name": "打字机",
        "pattern": "typewriter",
        "step": 0.18,
        "blur": [8, 8],
        "shape": 2,
        "in_duration": 0.22,
        "out_duration": 0.20,
    },
    "flicker": {
        "name": "闪烁",
        "pattern": "flicker",
        "blur": [16, 16],
        "shape": 2,
        "in_duration": 0.75,
        "out_duration": 0.55,
    },
    "wipe": {
        "name": "遮罩上擦",
        "pattern": "wipe",
        "shape": 2,
        "in_duration": 0.75,
        "out_duration": 0.55,
    },
    "glitch": {
        "name": "错位抖动",
        "pattern": "glitch",
        "position": [0, 0, 0],
        "blur": [10, 10],
        "shape": 2,
        "in_duration": 0.60,
        "out_duration": 0.50,
    },
    "stretch": {
        "name": "横向拉伸",
        "scale": [128, 82, 100],
        "blur": [14, 14],
        "shape": 2,
        "in_duration": 0.65,
        "out_duration": 0.50,
    },
    "outline": {
        "name": "描边生长",
        "stroke": 22,
        "blur": [8, 8],
        "shape": 2,
        "in_duration": 0.75,
        "out_duration": 0.55,
    },
    "colorwash": {
        "name": "暖色推移",
        "fillFrom": [0.64, 0.28, 0.16, 1],
        "blur": [10, 10],
        "shape": 2,
        "in_duration": 0.80,
        "out_duration": 0.55,
    },
    "wave": {
        "name": "波浪错峰",
        "position": [0, 78, 0],
        "blur": [10, 10],
        "shape": 6,
        "in_duration": 0.95,
        "out_duration": 0.60,
    },
    "bounce": {
        "name": "缩放回弹",
        "scale": [145, 145, 100],
        "blur": [10, 10],
        "shape": 2,
        "in_duration": 0.65,
        "out_duration": 0.50,
        "pattern": "bounce",
    },
    "tilt": {
        "name": "倾斜落位",
        "rotation": -11,
        "position": [0, -96, 0],
        "blur": [12, 12],
        "shape": 2,
        "in_duration": 0.85,
        "out_duration": 0.55,
    },
    "compress": {
        "name": "纵向压缩",
        "scale": [82, 132, 100],
        "blur": [12, 12],
        "shape": 2,
        "in_duration": 0.70,
        "out_duration": 0.50,
    },
    "unfold": {
        "name": "居中展开",
        "tracking": -46,
        "blur": [10, 10],
        "shape": 6,
        "in_duration": 0.90,
        "out_duration": 0.55,
    },
    "softbloom": {
        "name": "柔光显出",
        "fillFrom": [0.72, 0.66, 0.80, 1],
        "blur": [30, 30],
        "shape": 3,
        "in_duration": 1.00,
        "out_duration": 0.60,
    },
    "dropspin": {
        "name": "旋转落下",
        "position": [0, -280, 0],
        "rotation": 14,
        "blur": [16, 16],
        "direction": 90,
        "smear": 130,
        "shape": 2,
        "in_duration": 0.85,
        "out_duration": 0.55,
    },
    "pulse": {
        "name": "脉冲显出",
        "scale": [118, 118, 100],
        "blur": [8, 8],
        "shape": 2,
        "in_duration": 0.75,
        "out_duration": 0.50,
        "pattern": "flicker",
    },
    "slideup": {
        "name": "上移淡出",
        "position": [0, -150, 0],
        "blur": [14, 14],
        "shape": 3,
        "in_duration": 0.80,
        "out_duration": 0.55,
    },
    "zoomsharp": {
        "name": "缩放锐化",
        "scale": [142, 142, 100],
        "blur": [24, 24],
        "shape": 2,
        "in_duration": 0.62,
        "out_duration": 0.50,
    },
}


def cli_path() -> str:
    path = os.environ.get("EFFECTCRAFT_CLI") or shutil.which("effectcraft-cli")
    if not path:
        raise SystemExit("Set EFFECTCRAFT_CLI or put effectcraft-cli on PATH")
    return path


def run(cli: str, args: list[str]) -> None:
    subprocess.run([cli, *args], check=True, stdout=subprocess.DEVNULL)


def make_preset(cli: str, slug: str, direction: str, params: dict) -> None:
    source = TEMPLATE.read_text()
    payload = dict(params)
    payload["duration"] = payload[f"{direction}_duration"]
    if direction == "out":
        payload["amountFrom"] = 0
        payload["amountTo"] = 100
        # A ramp selector leaves one end untouched at full amount, which would
        # keep a sliver of text visible. Square covers every character.
        payload["shape"] = 1
        # Keep moving in the same direction on exit, at reduced distance.
        if isinstance(payload.get("position"), list):
            payload["position"] = [round(v * -0.6) for v in payload["position"]]
        if payload.get("tracking"):
            payload["tracking"] = -payload["tracking"]
        if payload.get("rotation"):
            payload["rotation"] = -payload["rotation"]
    else:
        payload["amountFrom"] = 100
        payload["amountTo"] = 0

    pattern = params.get("pattern")
    duration = payload["duration"]
    if pattern == "typewriter":
        payload["amountKeys"] = [[0.0, 100], [duration * 0.3, 0], [2.0, 0]]
    elif pattern == "flicker":
        seq = [100, 0, 70, 0] if direction == "in" else [0, 70, 0, 100]
        payload["amountKeys"] = [
            [0.0, seq[0]], [duration * 0.3, seq[1]],
            [duration * 0.58, seq[2]], [duration, seq[3]], [2.0, seq[3]],
        ]
    elif pattern == "wipe":
        payload["wipe"] = True
        a, b = (100, 0) if direction == "in" else (0, 100)
        payload["wipeKeys"] = [[0.0, a], [duration, b], [2.0, b]]
    elif pattern == "glitch":
        base = payload.get("position") or [0, 0, 0]
        offsets = [20, -14, 6, 0] if direction == "in" else [0, 6, -14, 20]
        payload["positionKeys"] = [
            [0.0, [base[0] + offsets[0], base[1], base[2]]],
            [duration * 0.3, [base[0] + offsets[1], base[1], base[2]]],
            [duration * 0.58, [base[0] + offsets[2], base[1], base[2]]],
            [duration, [base[0] + offsets[3], base[1], base[2]]],
            [2.0, [base[0] + offsets[3], base[1], base[2]]],
        ]
    source = source.replace("__PARAMS__", json.dumps(payload, ensure_ascii=False))
    script = WORK / f"_gen-{slug}-{direction}.jsx"
    script.write_text(source)
    project = WORK / f"_gen-{slug}-{direction}.ecproj"
    destination = PRESETS / f"{slug}-{direction}.ecpreset"
    run(cli, [
        "--empty", "--save-as", str(project), "run",
        "script.run", json.dumps({"code": script.read_text()}),
        "anim.savePreset", json.dumps({
            "path": str(destination),
            "name": f"CT {params['name']} ({'IN' if direction == 'in' else 'OUT'})",
        }),
    ])
    script.unlink()
    project.unlink()
    report = json.loads(destination.read_text())
    animators = len(report.get("textAnimators", []))
    effects = len(report.get("effects", []))
    print(f"{slug}-{direction}.ecpreset  animators={animators} effects={effects}")


def build_presets(cli: str) -> None:
    PRESETS.mkdir(exist_ok=True)
    WORK.mkdir(exist_ok=True)
    for slug, params in MOTIONS.items():
        make_preset(cli, slug, "in", params)
        make_preset(cli, slug, "out", params)


def demo_code(name: str, label: str) -> str:
    return """var c=app.project.items.addComp(NAME,1920,1080,1,2.5,30);
var L=c.layers.addText(LABEL);
var doc=L.property("ADBE Text Properties").property("ADBE Text Document").value;
doc.font="Noto Sans CJK SC";doc.fontSize=180;doc.fillColor=[1,1,1];
L.property("ADBE Text Properties").property("ADBE Text Document").setValue(doc);
L.property("Transform").property("Position").setValue([960,540]);
c.time=0.4;L.selected=true;
""".replace("NAME", json.dumps(name)).replace("LABEL", json.dumps(label))


def build_demo(cli: str) -> None:
    (ROOT / "aep").mkdir(exist_ok=True)
    for slug, params in MOTIONS.items():
        for direction in ("in", "out"):
            name = f"DEMO {slug} {direction.upper()}"
            project = WORK / f"demo-{slug}-{direction}.ecproj"
            run(cli, [
                "--empty", "--save-as", str(project), "run",
                "script.run", json.dumps({
                    "code": demo_code(name, params["name"])
                }),
                "anim.applyPreset", json.dumps({
                    "path": str(PRESETS / f"{slug}-{direction}.ecpreset")
                }),
            ])
            run(cli, ["--project", str(project), "exec", "file.exportAep",
                      "--params", json.dumps({
                          "path": str(ROOT / "aep" / f"demo-{slug}-{direction}.aep"),
                          "allowLosses": True,
                      })])
            project.unlink()


def build_catalog() -> None:
    """Write editable, expression-driven presets into the catalog."""
    import sys

    catalog_path = ROOT.parent / "presets" / "catalog.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    categories = {c["id"] for c in catalog["categories"]}
    if "text-motion" not in categories:
        catalog["categories"].append({
            "id": "text-motion", "name": "Text Motion",
            "description": "Editable Chinese text motions with in/out sliders.",
        })
    catalog["presets"] = [p for p in catalog["presets"]
                          if not p["id"].startswith("text-motion.")]

    common = [
        'var k=effect("强度")("Slider")/100;',
        'var tin=effect("IN")("Slider");',
        'var tout=effect("OUT")("Slider");',
        'var start=thisLayer.inPoint;',
        'var end=thisLayer.outPoint;',
        'function ease(x){return 1-Math.pow(1-x,3);}',
        'var pin=time<=start?0:(time>=start+tin?1:(time-start)/tin);',
        'var pout=time<=end-tout?0:(time>=end?1:(time-(end-tout))/tout);',
        'var q=ease(pin)*(1-ease(pout));',
    ]

    for slug, params in MOTIONS.items():
        animators = [
            {
                "name": "逐字错峰",
                "property": "ADBE Text Opacity",
                "value": 0,
                "shape": 2,
                "expression": "\n".join(common + [
                    '100*ease(pin)*(1-ease(pout));',
                ]),
            },
            {
                "name": "整体显隐",
                "property": "ADBE Text Opacity",
                "value": 0,
                "shape": 1,
                "expression": "\n".join(common + [
                    'if(time<start) 0;',
                    'else if(time<start+tin) 100*pin;',
                    'else if(time<end-tout) 100;',
                    'else 100*(1-pout);',
                ]),
            },
        ]

        pattern = params.get("pattern")
        pos = params.get("position")
        if pos:
            dx, dy = pos[0], pos[1]
            animators.append({
                "name": "位移",
                "property": "ADBE Text Position 3D",
                "value": [dx, dy, 0],
                "shape": 2,
                "expression": "\n".join(common + [
                    '[%d*k*(1-q),%d*k*(1-q),0];' % (dx, dy),
                ]),
            })
        if params.get("scale"):
            sc = params["scale"]
            animators.append({
                "name": "缩放",
                "property": "ADBE Text Scale 3D",
                "value": [sc[0], sc[1], 100],
                "shape": 2,
                "expression": "\n".join(common + [
                    '[100+(%d-100)*k*(1-q),100+(%d-100)*k*(1-q),100];'
                    % (sc[0], sc[1]),
                ]),
            })
        if params.get("tracking"):
            tr = params["tracking"]
            animators.append({
                "name": "字距",
                "property": "ADBE Text Tracking Amount",
                "value": tr,
                "shape": params.get("shape", 2),
                "expression": "\n".join(common + [
                    "%d*k*(1-q);" % tr,
                ]),
            })
        if params.get("rotation"):
            r = params["rotation"]
            animators.append({
                "name": "旋转",
                "property": "ADBE Text Rotation",
                "value": r,
                "shape": 2,
                "expression": "\n".join(common + ['%d*k*(1-q);' % r]),
            })
        if params.get("stroke"):
            animators.append({
                "name": "描边",
                "property": "ADBE Text Stroke Width",
                "value": params["stroke"],
                "shape": 2,
                "expression": "\n".join(common + [
                    "%d*k*(1-q);" % params["stroke"],
                ]),
            })
        if params.get("fillFrom"):
            col = params["fillFrom"]
            animators.append({
                "name": "色彩",
                "property": "ADBE Text Fill Color",
                "value": col,
                "shape": 2,
                "expression": "\n".join(common + [
                    "[%.2f+(1-%.2f)*q,%.2f+(1-%.2f)*q,%.2f+(1-%.2f)*q,1];"
                    % (col[0], col[0], col[1], col[1], col[2], col[2]),
                ]),
            })

        if params.get("blur"):
            radius = round(max(params["blur"]) / 2)
            animators.append({
                "name": "模糊",
                "property": "ADBE Text Blur",
                "value": [radius, radius],
                "shape": 2,
                "expression": "\n".join(common + [
                    '[%d*k*(1-q),%d*k*(1-q)];' % (radius, radius),
                ]),
            })

        if pattern == "typewriter":
            animators[0]["expression"] = "\n".join(common + [
                'var stepIn=Math.floor(pin*10)/10;',
                '100*stepIn*(1-ease(pout));',
            ])
        elif pattern == "flicker":
            animators[0]["expression"] = "\n".join(common + [
                'var flick=0.75+0.25*Math.sin(pin*Math.PI*6);',
                '100*ease(pin)*flick*(1-ease(pout));',
            ])
        elif pattern == "bounce":
            animators[-1]["expression"] = "\n".join(common + [
                "[100+45*k*(1-q)*Math.cos(q*Math.PI*2),"
                "100+45*k*(1-q)*Math.cos(q*Math.PI*2),100];",
            ])
        elif pattern == "glitch" and pos is None:
            animators.append({
                "name": "错位",
                "property": "ADBE Text Position 3D",
                "value": [0, 0, 0],
                "shape": 2,
                "expression": "\n".join(common + [
                    '[14*k*Math.sin(time*28)*(1-q),0,0];',
                ]),
            })

        program = [
            {
                "op": "text",
                "as": "line",
                "text": "{{line}}",
                "font": "{{font}}",
                "fontStyle": "Regular",
                "size": 180,
                "fill": ("{{accent}}" if slug in ("bloom", "colorwash")
                          else "{{theme.ink}}"),
                "stroke": ("#F2B94B" if slug == "outline" else None),
                "strokeWidth": 2,
                "tracking": -4,
                "align": "center",
                "position": [960, 540],
                "autoFit": True,
                "controls": [
                    {"name": "IN", "id": "inTime", "slider": params["in_duration"]},
                    {"name": "OUT", "id": "outTime", "slider": params["out_duration"]},
                    {"name": "强度", "id": "intensity", "slider": 100},
                ],
                "animators": animators,
            },
        ]

        catalog["presets"].append({
            "id": f"text-motion.{slug}",
            "name": ("* " if slug in ("outline", "colorwash", "wave", "bounce",
                "tilt", "compress", "unfold", "softbloom", "dropspin", "pulse",
                "slideup", "zoomsharp") else "") + params["name"],
            "category": "text-motion",
            "mode": "overlay",
            "tags": ["text", "chinese", "motion", "editable"],
            "summary": f"Editable Chinese text with a {params['name']} motion.",
            "size": [1920, 1080],
            "duration": 8.0,
            "fps": 30,
            "background": "transparent",
            "params": [
                {"id": "theme", "label": "Palette", "type": "theme",
                 "default": "midnight"},
                {"id": "line", "label": "文字", "type": "text",
                 "default": "光影之间"},
                {"id": "font", "label": "字体", "type": "font",
                 "default": "Noto Sans CJK SC"},
                {"id": "inTime", "label": "入场", "type": "number",
                 "default": params["in_duration"], "min": 0.20, "max": 2.00},
                {"id": "outTime", "label": "出场", "type": "number",
                 "default": params["out_duration"], "min": 0.20, "max": 2.00},
                {"id": "intensity", "label": "强度", "type": "number",
                 "default": 100, "min": 0, "max": 300},
                {"id": "accent", "label": "Accent", "type": "color",
                 "default": "", "themeKey": "accent"},
            ],
            "program": program,
        })

    catalog_path.write_text(
        json.dumps(catalog, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )
    subprocess.run([sys.executable, str(ROOT.parent / "tools" / "build_panel.py")],
                   check=True, stdout=subprocess.DEVNULL)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", choices=["presets", "demo", "catalog"], default=None)
    args = parser.parse_args()
    cli = None
    if args.only in (None, "presets", "demo"):
        cli = cli_path()
    if args.only in (None, "presets"):
        build_presets(cli)
    if args.only in (None, "demo"):
        build_demo(cli)
    if args.only in (None, "catalog"):
        build_catalog()
    print("done")


if __name__ == "__main__":
    main()
