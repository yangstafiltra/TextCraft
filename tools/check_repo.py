#!/usr/bin/env python3
"""Repository hygiene checks.

This is deliberately dependency-free. It enforces the mechanical parts of the
project rules:

* exactly 3 categories and 141 presets: 93 text-motion, 30 text-3d
  and 18 text-loop;
* one theme parameter per preset and no duplicate aliases;
* the checked-in panel matches its sources;
* no personal paths, secrets, reference-product names or binary project files;
* bundled fonts stay inside assets/fonts and keep their license;
* no symlinks or hard links;
* no file above the size budget.

Run from the repository root or from any directory.
"""

from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKIP_DIRS = {"target", "node_modules", "__pycache__"}
TEXT_SUFFIXES = {
    ".md", ".toml", ".lock", ".json", ".jsx", ".js", ".rs", ".py",
    ".sh", ".ps1", ".yml", ".yaml", ".txt", ".gitignore", ".editorconfig",
}
FORBIDDEN_SUFFIXES = {
    ".aep", ".aepx", ".atom", ".ecproj", ".mov", ".mp4", ".m4v",
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".psd", ".ai", ".zip",
}
FONT_DIR = Path("assets") / "fonts"
ALLOWED_FONTS = {
    FONT_DIR / "InstrumentSerif-Regular.ttf",
    FONT_DIR / "InstrumentSerif-Italic.ttf",
}
FONT_LICENSE = FONT_DIR / "OFL.txt"
FORBIDDEN_TEXT = [
    (re.compile("ease" + "craft", re.IGNORECASE), "reference product name"),
    (re.compile("flow" + "craft", re.IGNORECASE), "reference product name"),
    (re.compile("craft" + "cut" + "basics", re.IGNORECASE), "parent project name"),
    (re.compile(r"/home/[A-Za-z0-9._-]+"), "absolute home path"),
    (re.compile(r"/Users/[A-Za-z0-9._-]+"), "absolute home path"),
    (re.compile(r"[A-Za-z]:\\\\Users\\\\", re.IGNORECASE), "absolute home path"),
    (re.compile(r"\b(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\.\d{1,3}\b"), "private address"),
    (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"), "private key"),
    (re.compile(r"\bAKIA[0-9A-Z]{16}\b"), "access key"),
    (re.compile(r"\bsk-[A-Za-z0-9]{20,}\b"), "API key"),
    (re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"), "email address"),
]
MAX_BYTES = 2_000_000


def fail(problems: list[str], message: str) -> None:
    problems.append(message)


def checked_files() -> list[Path]:
    files: list[Path] = []
    for base, directories, names in os.walk(ROOT):
        directories[:] = [name for name in directories if name not in SKIP_DIRS and name != ".git"]
        for name in names:
            path = Path(base) / name
            files.append(path)
    return sorted(files)


def check_links(problems: list[str], files: list[Path]) -> None:
    for path in files:
        try:
            stat = path.lstat()
        except OSError as error:
            fail(problems, f"{path.relative_to(ROOT)}: cannot inspect: {error}")
            continue
        if path.is_symlink():
            fail(problems, f"{path.relative_to(ROOT)}: symlink")
        if stat.st_nlink > 1:
            fail(problems, f"{path.relative_to(ROOT)}: hard link ({stat.st_nlink} names)")


def check_text(problems: list[str], files: list[Path]) -> None:
    for path in files:
        relative = path.relative_to(ROOT)
        if path.suffix.lower() in FORBIDDEN_SUFFIXES:
            # Only the two deliverable folders may carry binary assets.
            if relative.parts[0] not in ("text-motion", "assets"):
                fail(problems, f"{relative}: binary/project asset is not allowed")
            continue
        if path.stat().st_size > MAX_BYTES:
            fail(problems, f"{relative}: larger than {MAX_BYTES} bytes")
        if path.suffix.lower() in {".ttf", ".otf", ".woff", ".woff2"}:
            if relative not in ALLOWED_FONTS:
                fail(problems, f"{relative}: font outside assets/fonts is not allowed")
            continue
        if path.suffix.lower() not in TEXT_SUFFIXES and path.name not in {".gitignore"}:
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            fail(problems, f"{relative}: not valid UTF-8 text")
            continue
        if "\x00" in text:
            fail(problems, f"{relative}: contains a NUL byte")
        for pattern, label in FORBIDDEN_TEXT:
            match = pattern.search(text)
            if match:
                fail(problems, f"{relative}: {label}: {match.group(0)!r}")


def check_fonts(problems: list[str]) -> None:
    for relative in sorted(ALLOWED_FONTS):
        path = ROOT / relative
        if not path.exists():
            fail(problems, f"{relative}: bundled font is missing")
            continue
        magic = path.read_bytes()[:4]
        if magic not in (b"\x00\x01\x00\x00", b"OTTO", b"true"):
            fail(problems, f"{relative}: not a TrueType/OpenType font")
    license_path = ROOT / FONT_LICENSE
    if not license_path.exists():
        fail(problems, f"{FONT_LICENSE}: font license is missing")
        return
    license_text = license_path.read_text(encoding="utf-8", errors="replace")
    if "SIL Open Font License" not in license_text:
        fail(problems, f"{FONT_LICENSE}: expected the SIL Open Font License text")


def check_catalog(problems: list[str]) -> None:
    path = ROOT / "presets" / "catalog.json"
    try:
        catalog = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        fail(problems, f"presets/catalog.json: {error}")
        return

    categories = catalog.get("categories", [])
    presets = catalog.get("presets", [])
    if len(categories) != 3:
        fail(problems, f"catalog: {len(categories)} categories, expected 3")
    if len(presets) != 141:
        fail(problems, f"catalog: {len(presets)} presets, expected 141")

    ids = [preset.get("id") for preset in presets]
    if len(set(ids)) != len(ids):
        fail(problems, "catalog: duplicate preset ids")
    category_ids = {category.get("id") for category in categories}
    counts = {category: 0 for category in category_ids}
    for preset in presets:
        category = preset.get("category")
        if category not in category_ids:
            fail(problems, f"catalog: {preset.get('id')} uses unknown category {category}")
            continue
        counts[category] += 1
        theme_params = [param for param in preset.get("params", []) if param.get("type") == "theme"]
        if len(theme_params) != 1:
            fail(problems, f"catalog: {preset.get('id')} has {len(theme_params)} theme parameters")
        aliases = [step.get("as") for step in preset.get("program", []) if step.get("as")]
        if len(set(aliases)) != len(aliases):
            fail(problems, f"catalog: {preset.get('id')} repeats an alias")
        # Every effect("X") in an expression must resolve to a control on the
        # same program step; otherwise the layer silently loses its driver.
        for step in preset.get("program", []):
            controls = {control.get("name") for control in step.get("controls", [])}
            snippets = list((step.get("expressions") or {}).values())
            for anim in step.get("animators", []):
                snippets.append(anim.get("expression", ""))
                snippets.extend((anim.get("selector") or {}).values())
            for effect in step.get("effects") or []:
                snippets.extend((effect.get("expressions") or {}).values())
            for snippet in snippets:
                for name in re.findall(r'effect\("([^"]+)"\)', snippet or ""):
                    if name not in controls:
                        fail(problems, f"catalog: {preset.get('id')} references "
                             f"missing control {name}")
        if preset.get("mode") == "grade":
            for step in preset.get("program", []):
                if step.get("op") not in ("adjustment", "effect"):
                    fail(problems, f"catalog: {preset.get('id')} is a grade but contains {step.get('op')}")
        elif len(theme_params) == 1 and preset.get("mode") not in ("composition", "overlay", "transition", "text-mask", "camera"):
            fail(problems, f"catalog: {preset.get('id')} has unknown mode {preset.get('mode')}")
        if category == "text-loop":
            control_ids = {
                control.get("id")
                for step in preset.get("program", [])
                for control in step.get("controls", [])
            }
            if not preset.get("loop"):
                fail(problems, f"catalog: {preset.get('id')} is text-loop without loop")
            if "cycle" not in control_ids or "intensity" not in control_ids:
                fail(problems, f"catalog: {preset.get('id')} is missing cycle/intensity")
            if "inTime" in control_ids or "outTime" in control_ids:
                fail(problems, f"catalog: {preset.get('id')} mixes loop with in/out")
        elif preset.get("loop"):
            fail(problems, f"catalog: {preset.get('id')} sets loop outside text-loop")
        elif preset.get("mode") == "camera":
            if not isinstance(preset.get("camera"), dict):
                fail(problems, f"catalog: {preset.get('id')} has no camera block")
                continue
            camera = preset["camera"]
            for side in ("in", "out"):
                if not camera.get(side):
                    fail(problems, f"catalog: {preset.get('id')} camera.{side} is empty")
            control_ids = {
                control.get("id")
                for step in preset.get("program", [])
                for control in step.get("controls", [])
            }
            if "duration" not in control_ids or "intensity" not in control_ids:
                fail(problems, f"catalog: {preset.get('id')} is missing duration/intensity")
            if "inTime" in control_ids or "outTime" in control_ids:
                fail(problems, f"catalog: {preset.get('id')} camera mixes in/out")
            ops = [step.get("op") for step in preset.get("program", [])]
            if "adjustment" not in ops:
                fail(problems, f"catalog: {preset.get('id')} camera has no lens adjustment layer")
    for category, count in sorted(counts.items()):
        expected = {"text-motion": 93, "text-3d": 30, "text-loop": 18}.get(category, 0)
        if count != expected:
            fail(problems, f"catalog: {category} has {count} presets, expected {expected}")


def check_panel(problems: list[str]) -> None:
    sys.path.insert(0, str(ROOT / "tools"))
    try:
        import build_panel  # type: ignore
    except ImportError as error:
        fail(problems, f"tools/build_panel.py: {error}")
        return
    try:
        expected = build_panel.build()
    except SystemExit as error:
        fail(problems, f"panel build failed: {error}")
        return
    output = ROOT / "panel" / "TextCraft.jsx"
    if not output.exists():
        fail(problems, "panel/TextCraft.jsx: missing; run tools/build_panel.py")
        return
    if output.read_text(encoding="utf-8") != expected:
        fail(problems, "panel/TextCraft.jsx: out of date; run tools/build_panel.py")


def main() -> int:
    problems: list[str] = []
    files = checked_files()
    check_links(problems, files)
    check_text(problems, files)
    check_fonts(problems)
    check_catalog(problems)
    check_panel(problems)

    if problems:
        print("repository check failed:")
        for problem in problems:
            print(f"  - {problem}")
        return 1
    print(f"repository check ok: {len(files)} files, 141 presets in 3 categories")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
