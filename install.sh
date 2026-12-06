#!/usr/bin/env sh
# TextCraft — one-click install for Linux / macOS (no Python, no build step).
#
#   ./install.sh                 install the panel, previews and fonts
#   ./install.sh --no-fonts      skip the bundled Instrument Serif font
#   ./install.sh --verify        check an existing install
#   ./install.sh --uninstall     remove TextCraft
#   ./install.sh --dir "/path/to/ScriptUI Panels"   install to a specific folder
#
# Set EFFECTCRAFT_PANEL_DIR to choose the destination without an argument.
set -eu

root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
panel_name="TextCraft.jsx"
preview_name="TextCraft-preview"

dir=""
fonts=1
mode="install"
while [ "$#" -gt 0 ]; do
  case "$1" in
    --no-fonts) fonts=0; shift ;;
    --verify) mode="verify"; shift ;;
    --uninstall) mode="uninstall"; shift ;;
    --dir)
      if [ "$#" -lt 2 ]; then echo "TextCraft: --dir needs a path" >&2; exit 2; fi
      dir=$2; shift 2
      ;;
    -h|--help)
      sed -n '2,12p' "$0"
      exit 0
      ;;
    *)
      echo "TextCraft: unknown option $1" >&2
      exit 2
      ;;
  esac
done

if [ -z "$dir" ]; then
  dir=${EFFECTCRAFT_PANEL_DIR:-}
fi
if [ -z "$dir" ]; then
  home=${HOME:-}
  xdg=${XDG_CONFIG_HOME:-"$home/.config"}
  for candidate in \
    "$xdg/effectcraft/Scripts/ScriptUI Panels" \
    "$home/.var/app/ai.storyteller.effectcraft/config/effectcraft/Scripts/ScriptUI Panels" \
    "$home/Library/Application Support/effectcraft/Scripts/ScriptUI Panels" \
    "$home/Library/Application Support/EffectCraft/Scripts/ScriptUI Panels"; do
    if [ -n "$candidate" ] && [ -d "$candidate" ]; then dir=$candidate; break; fi
  done
fi
if [ -z "$dir" ] && [ -n "${HOME:-}" ]; then
  dir=$(find "$HOME/.var/app" "$HOME/.config" -type d -path "*/effectcraft/Scripts/ScriptUI Panels" -print 2>/dev/null | head -n 1 || true)
fi
if [ -z "$dir" ]; then
  echo "TextCraft: could not find the ScriptUI Panels folder." >&2
  echo "Pass it with --dir or set EFFECTCRAFT_PANEL_DIR." >&2
  exit 1
fi

panel="$dir/$panel_name"
preview="$dir/$preview_name"

case "$mode" in
  uninstall)
    rm -f "$panel" "$panel.bak"
    rm -rf "$preview"
    echo "Removed TextCraft from $dir"
    exit 0
    ;;
  verify)
    [ -f "$panel" ] || { echo "TextCraft: missing $panel" >&2; exit 1; }
    [ -d "$preview/frames" ] || { echo "TextCraft: missing $preview/frames" >&2; exit 1; }
    presets=$(find "$preview/frames" -mindepth 1 -maxdepth 1 -type d | wc -l | tr -d ' ')
    frames=$(find "$preview/frames" -type f -name 'f_*.png' | wc -l | tr -d ' ')
    echo "Verified: $panel"
    echo "Verified: $presets presets, $frames frames"
    exit 0
    ;;
esac

if [ ! -f "$root/panel/TextCraft.jsx" ]; then
  echo "TextCraft: panel/TextCraft.jsx is missing; the package is incomplete." >&2
  exit 1
fi

mkdir -p "$dir"
if [ -f "$panel" ]; then
  cp -p "$panel" "$panel.bak"
  echo "Backup: $panel.bak"
fi

rm -rf "$preview"
mkdir -p "$preview"
cp -R "$root/text-motion/preview/frames" "$preview/"

# Substitute the preview path into the installed panel. Escape sed metacharacters.
escaped=$(printf '%s' "$preview" | sed 's/[\\&|]/\\&/g')
sed "s|__PREVIEW_DIR__|$escaped|g" "$root/panel/TextCraft.jsx" > "$panel"

frames=$(find "$preview/frames" -type f -name 'f_*.png' | wc -l | tr -d ' ')
if [ "$frames" -lt 1 ]; then
  echo "TextCraft: no preview frames were installed." >&2
  exit 1
fi

if [ "$fonts" -eq 1 ] && [ -d "$root/assets/fonts" ]; then
  fotdir=${XDG_DATA_HOME:-"$HOME/.local/share"}/fonts/textcraft
  mkdir -p "$fotdir"
  cp -p "$root"/assets/fonts/*.ttf "$root"/assets/fonts/OFL.txt "$fotdir/" 2>/dev/null || true
  if command -v fc-cache >/dev/null 2>&1; then fc-cache -f >/dev/null 2>&1 || true; fi
  echo "Fonts: $fotdir"
fi

echo "Panel: $panel"
echo "Preview: $preview ($frames frames)"
echo "Done. Restart the host and open Window > TextCraft."
