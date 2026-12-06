#!/usr/bin/env python3
"""Build the self-contained ScriptUI panel.

The panel is a build artifact: it embeds the catalog and the runtime so it can
be installed as one file and shared without the rest of the repository. The
template lives in panel/panel.jsx; run this script after editing the catalog or
the runtime.

Usage:
    python3 tools/build_panel.py           # write panel/TextCraft.jsx
    python3 tools/build_panel.py --check   # verify the checked-in file is current
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "presets" / "catalog.json"
RUNTIME = ROOT / "runtime" / "textcraft-runtime.jsx"
TEMPLATE = ROOT / "panel" / "panel.jsx"
OUTPUT = ROOT / "panel" / "TextCraft.jsx"

BANNER = (
    "/*\n"
    " * TextCraft panel - generated file, do not edit by hand.\n"
    " *\n"
    " * Source: presets/catalog.json + runtime/textcraft-runtime.jsx + panel/panel.jsx\n"
    " * Rebuild: python3 tools/build_panel.py\n"
    " *\n"
    " * Apache-2.0. Copyright BlockEffect contributors.\n"
    " */\n"
)


def build() -> str:
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    runtime = RUNTIME.read_text(encoding="utf-8")
    template = TEMPLATE.read_text(encoding="utf-8")

    if "__CATALOG__" not in template or "__RUNTIME__" not in template:
        raise SystemExit("panel/panel.jsx needs __CATALOG__ and __RUNTIME__ placeholders")
    if "__CATALOG__" in runtime or "__RUNTIME__" in runtime:
        raise SystemExit("runtime contains a panel placeholder")

    compact = json.dumps(catalog, ensure_ascii=False, separators=(",", ":"))
    source = template.replace("__RUNTIME__", runtime, 1).replace("__CATALOG__", compact, 1)

    # Keep the generated banner first without duplicating the template notice.
    if source.startswith("/*"):
        end = source.find("*/")
        if end != -1:
            source = BANNER + source[end + 2 :].lstrip("\n")
    else:
        source = BANNER + source
    if not source.endswith("\n"):
        source += "\n"
    return source


def main(arguments: list[str]) -> int:
    source = build()
    if "--check" in arguments:
        current = OUTPUT.read_text(encoding="utf-8") if OUTPUT.exists() else ""
        if current != source:
            print("panel/TextCraft.jsx is out of date; run python3 tools/build_panel.py")
            return 1
        print(f"panel current: {len(source)} bytes")
        return 0

    OUTPUT.write_text(source, encoding="utf-8")
    print(f"wrote {OUTPUT.relative_to(ROOT)} ({len(source)} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
