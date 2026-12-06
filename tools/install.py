#!/usr/bin/env python3
"""Install, verify or remove the TextCraft panel and its preview frames.

The panel resolves preview frames relative to its own location, so both must
live in the same ScriptUI Panels folder. This script autodetects that folder
on Linux (native and Flatpak) and macOS; the shell / PowerShell wrappers add
Windows support and font registration.
"""

from __future__ import annotations

import argparse
import os
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PANEL = ROOT / "panel" / "TextCraft.jsx"
PREVIEW_DIR = ROOT / "text-motion" / "preview" / "frames"
FONT_DIR = ROOT / "assets" / "fonts"

PANEL_NAME = "TextCraft.jsx"
PREVIEW_NAME = "TextCraft-preview"


def panel_dir_candidates() -> list[Path]:
    override = os.environ.get("EFFECTCRAFT_PANEL_DIR")
    if override:
        return [Path(override).expanduser()]
    home = Path.home()
    config = Path(os.environ.get("XDG_CONFIG_HOME", home / ".config"))
    candidates = [
        config / "effectcraft" / "Scripts" / "ScriptUI Panels",
        home / ".var" / "app" / "ai.storyteller.effectcraft" / "config"
        / "effectcraft" / "Scripts" / "ScriptUI Panels",
        home / "Library" / "Application Support" / "effectcraft"
        / "Scripts" / "ScriptUI Panels",
        home / "Library" / "Application Support" / "EffectCraft"
        / "Scripts" / "ScriptUI Panels",
    ]
    # Flatpak / AppImage variants: search one level of app ids.
    for pattern in (
        str(home / ".var" / "app" / "*" / "config" / "effectcraft"
            / "Scripts" / "ScriptUI Panels"),
        str(home / ".config" / "*" / "effectcraft" / "Scripts"
            / "ScriptUI Panels"),
    ):
        import glob
        candidates.extend(Path(p) for p in sorted(glob.glob(pattern)))
    seen: set[str] = set()
    result: list[Path] = []
    for path in candidates:
        key = str(path)
        if key not in seen:
            seen.add(key)
            result.append(path)
    return result


def detect_panel_dir() -> Path:
    for path in panel_dir_candidates():
        if path.is_dir():
            return path
    return panel_dir_candidates()[0]


def install_fonts() -> Path | None:
    if not FONT_DIR.is_dir():
        return None
    if sys.platform == "win32":
        # The PowerShell wrapper registers fonts in HKCU; nothing to do here.
        return None
    base = Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share"))
    target = base / "fonts" / "textcraft"
    target.mkdir(parents=True, exist_ok=True)
    for font in sorted(FONT_DIR.iterdir()):
        if font.suffix.lower() in {".ttf", ".otf", ".txt"}:
            shutil.copy2(font, target / font.name)
    if shutil.which("fc-cache"):
        os.system("fc-cache -f >/dev/null 2>&1")
    return target


def install(destination: Path, fonts: bool) -> None:
    if not PANEL.is_file():
        raise SystemExit(f"missing build artifact: {PANEL.relative_to(ROOT)}; "
                         "run tools/build_panel.py")
    destination.mkdir(parents=True, exist_ok=True)

    installed_panel = destination / PANEL_NAME
    if installed_panel.exists():
        backup = destination / (PANEL_NAME + ".bak")
        shutil.copy2(installed_panel, backup)
        print(f"backup: {backup}")

    preview = destination / PREVIEW_NAME
    if preview.exists():
        shutil.rmtree(preview)
    frames = preview / "frames"
    frames.mkdir(parents=True, exist_ok=True)
    count = 0
    for slug_dir in sorted(PREVIEW_DIR.glob("*")):
        if not slug_dir.is_dir():
            continue
        target = frames / slug_dir.name
        target.mkdir(parents=True, exist_ok=True)
        for frame in sorted(slug_dir.glob("f_*.png")):
            shutil.copy2(frame, target / frame.name)
            count += 1

    source = PANEL.read_text(encoding="utf-8")
    installed_panel.write_text(
        source.replace("__PREVIEW_DIR__", str(preview)), encoding="utf-8"
    )

    # Verify the installed copy against the source.
    normalized = installed_panel.read_text(encoding="utf-8").replace(
        str(preview), "__PREVIEW_DIR__"
    )
    if normalized != source:
        raise SystemExit("install verification failed: installed panel differs "
                         "from the generated source")

    print(f"panel: {installed_panel}")
    print(f"preview: {preview} ({count} frames)")
    if fonts:
        font_target = install_fonts()
        if font_target:
            print(f"fonts: {font_target} (restart the host to see them)")
    print("Done. Restart the host and open Window > TextCraft.")


def verify(destination: Path) -> None:
    panel = destination / PANEL_NAME
    preview = destination / PREVIEW_NAME / "frames"
    if not panel.is_file():
        raise SystemExit(f"missing panel: {panel}")
    if not preview.is_dir():
        raise SystemExit(f"missing preview frames: {preview}")
    dirs = [d for d in preview.iterdir() if d.is_dir()]
    frames = list(preview.rglob("f_*.png"))
    print(f"verified: {panel}")
    print(f"verified: {len(dirs)} presets, {len(frames)} frames")


def uninstall(destination: Path) -> None:
    removed = 0
    for name in (PANEL_NAME, PANEL_NAME + ".bak", PREVIEW_NAME):
        path = destination / name
        if path.is_dir():
            shutil.rmtree(path)
            removed += 1
        elif path.exists():
            path.unlink()
            removed += 1
    print(f"removed {removed} item(s) from {destination}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Install the TextCraft panel.")
    parser.add_argument("--dir", help="ScriptUI Panels folder (override autodetection)")
    parser.add_argument("--no-fonts", action="store_true", help="skip bundled fonts")
    parser.add_argument("--verify", action="store_true", help="only check an existing install")
    parser.add_argument("--uninstall", action="store_true", help="remove TextCraft")
    args = parser.parse_args()

    destination = Path(args.dir).expanduser() if args.dir else detect_panel_dir()
    if args.uninstall:
        uninstall(destination)
    elif args.verify:
        verify(destination)
    else:
        install(destination, fonts=not args.no_fonts)


if __name__ == "__main__":
    main()
