

https://github.com/user-attachments/assets/0b8f210a-d85e-4fc6-a59c-b9ec3a425477

<div align="center">

# TextCraft

**Editable text animation for EffectCraft**
**可编辑的 EffectCraft 文字动画预设**

`141 presets` · `3 categories` · `8 themes` · `24 curves` · `Apache-2.0`
<img width="1254" height="1254" alt="9d049cad818a4d0e0feff96598d34a62" src="https://github.com/user-attachments/assets/e8426699-da82-4f03-921f-57b69cbbaa3b" />

[English](#english) · [中文](#中文)

</div>

---

## English

### What it is

TextCraft is a standalone ScriptUI panel that adds **141 editable text-animation presets** to EffectCraft. Pick a preset, type your own copy, choose a font and a theme, then **Build** a new composition or **Insert** the animation into the active timeline.

The text stays text. The motion is driven by expressions rather than baked keyframes, so changing the copy, font, size or timing does not require rebuilding the preset.

### Highlights

| | |
|---|---|
| **141 presets** | 93 text-motion, 30 3D text, 18 endless loops |
| **Editable** | copy, font, palette, in/out timing, strength, per-preset options |
| **8 themes** | Midnight, Porcelain, Forest, Ember, Cobalt, Rose, Mono, Linen |
| **24 curves** | named bezier curves, dragged directly on the canvas |
| **Live previews** | 3,525 rendered frames (25 per preset) inside the panel |
| **One-click install** | Linux/macOS shell installer, Windows PowerShell installer |
| **No extra plugins** | the curve data ships with the preset; no other curve tool is required |

### Quick start

**Linux / macOS**

```bash
chmod +x install.sh
./install.sh
./install.sh --verify
```

**Windows**

```powershell
.\install.bat
```

Then open EffectCraft → **Window → TextCraft.jsx** (the tab is **TextCraft**).

1. Click **预设库 (Preset Library)** to open the catalog.
2. Choose a preset, edit the copy, font and theme.
3. Click **Build** for a new composition or **Insert** for the active timeline.
4. Click **收起 (Collapse)** to close the catalog and tune the curve.

For an existing overlay, **应用改动 (Apply changes)** writes the current text, font and timing back to the selected layer.

### The curve editor

The curve sits at the **top of the panel**. With the catalog collapsed the panel does not scroll, so the pointer stays on the canvas and the handles drag cleanly.

- Drag **P1** (start) and **P2** (end) on the square canvas.
- Click one of the **24 named thumbnails** to apply a curve.
- The native dropdown is also available for a quick pick.
- The curve is stored in `app.settings` (`TextCraft / curve`) and baked into the expression when you Build or Insert.

> The catalog is collapsed by default on purpose: a scrolling ScriptUI panel can turn a canvas drag into a panel scroll. Collapsing the catalog keeps the editor in a fixed, non-scrolling view.

### Preset library

| Category | Count | What it does | Examples |
|---|---:|---|---|
| Text Motion | 93 | staggered character arrival, blur resolve, masks, typewriter, emphasis | 失焦聚焦 · 斜向漂移 · 字距展开 · 旋转落位 · 打字机 |
| 3D Text | 30 | extrusion, bevel, shadow and dimensional moves | 立体挤压·放大 · 立体挤压·升起 · 立体挤压·旋转 |
| Loops | 18 | endless cycles with no in/out; cycle length and strength are editable | ∞ 呼吸律动 · ∞ 心跳脉冲 · ∞ 8字环绕 |

### Install details

| Platform | Installer | Options |
|---|---|---|
| Linux / macOS | `install.sh` | `--verify`, `--uninstall`, `--no-fonts`, `--dir "<path>"` |
| Windows | `install.ps1` / `install.bat` | `-Verify`, `-Uninstall`, `-NoFonts`, `-Dir "<path>"` |

The installer copies `TextCraft.jsx` and the preview frames, substitutes the preview path, and (unless disabled) installs the bundled **Instrument Serif** font. Set `EFFECTCRAFT_PANEL_DIR` to override the destination.

Manual installation is possible but not recommended: copy the panel and the preview folder into the ScriptUI Panels directory and replace the `__PREVIEW_DIR__` placeholder with the absolute preview path.

### Repository layout

```text
panel/panel.jsx               panel template (edit this)
panel/TextCraft.jsx           generated panel (do not edit)
presets/catalog.json          141 presets, themes, categories
runtime/textcraft-runtime.jsx declarative runtime and curve math
assets/fonts/                 Instrument Serif + OFL license
text-motion/preview/frames/   3,525 preview frames used by the panel
tools/build_panel.py          inline runtime + catalog into TextCraft.jsx
tools/panel_smoke.js          headless panel test
tools/check_repo.py           repository hygiene checks
install.sh / install.ps1      one-click installers
 tools/install.py              Python installer for Linux/macOS
```

`text-motion/aep`, `presets`, `src` and `tools` are optional development sources for the legacy text-motion pack; the installer only needs `text-motion/preview/frames`.

### Build and test

```bash
python3 tools/build_panel.py      # regenerate panel/TextCraft.jsx
node tools/panel_smoke.js         # headless UI test
python3 tools/check_repo.py       # catalog, panel and hygiene checks
./install.sh --verify             # verify an installed copy
```

Requirements: Python 3.10+ for the build tools, Node.js for the smoke test, and an EffectCraft installation for the panel itself.

### Compatibility

- EffectCraft **0.26** (tested with 0.26.0 on Linux/Wayland).
- ScriptUI panel; no native extension or external plugin.
- Installers are provided for Linux, macOS and Windows. The Linux installer is the tested path; the macOS and Windows scripts use the same layout logic.

### License and credits

- Code and presets: **Apache-2.0**, copyright **BlockEffect contributors**.
- Bundled **Instrument Serif** is licensed under the **SIL Open Font License 1.1**; the license travels with the font in `assets/fonts/OFL.txt`.
- The presets are original declarative programs; no third-party preset, project file, preview asset or panel code is included.


https://github.com/user-attachments/assets/4c9ff38f-9067-4e5b-a9a0-97db62495ff9


---

## 中文

### 这是什么

TextCraft 是一个独立的 ScriptUI 面板，为 EffectCraft 增加 **141 个可编辑的文字动画预设**。选一个预设、换成自己的文案、选好字体和主题，然后 **Build** 新建合成，或 **Insert** 插入当前时间线。

文字始终是文字。动画由表达式驱动，不是烤死的关键帧，所以改文案、字体、字号或时长都不需要重新生成预设。

### 亮点

| | |
|---|---|
| **141 个预设** | 93 个文字动画、30 个 3D 文字、18 个持续循环 |
| **完全可编辑** | 文案、字体、配色、入/出场时间、强度、每个预设的专属选项 |
| **8 套主题** | Midnight、Porcelain、Forest、Ember、Cobalt、Rose、Mono、Linen |
| **24 条曲线** | 带名称的贝塞尔曲线，直接在画布上拖两个端点 |
| **实时预览** | 面板内置 3,525 帧（每个预设 25 帧） |
| **一键安装** | Linux/macOS 用 shell，Windows 用 PowerShell |
| **不依赖额外插件** | 曲线数据随预设一起发布，不需要别的曲线工具 |

### 快速开始

**Linux / macOS**

```bash
chmod +x install.sh
./install.sh
./install.sh --verify
```

**Windows**

```powershell
.\install.bat
```

然后打开 EffectCraft → **窗口 → TextCraft.jsx**（标签页是 **TextCraft**）。

1. 点 **预设库** 展开预设列表。
2. 选预设，改文案、字体、主题。
3. 点 **Build** 新建合成，或 **Insert** 插入当前时间线。
4. 点 **收起** 收起列表，再调曲线。

对已经插入的叠加层，点 **应用改动** 会把当前文案、字体和时间写回选中的图层。

### 曲线编辑器

曲线在面板**最上方**。预设库收起时面板不滚动，指针始终落在画布上，端点可以稳定拖动。

- 在正方形画布上拖 **P1**（起步）和 **P2**（收尾）。
- 点 **24 个带名称的缩略图** 直接套用曲线。
- 也可以用原生下拉框快速切换。
- 曲线保存在 `app.settings`（`TextCraft / curve`），Build / Insert 时烘进表达式。

> 预设库默认收起是有意为之：滚动中的 ScriptUI 面板会把画布拖拽变成面板滚动；收起列表后编辑器处于固定、不滚动的视图，拖拽才不会被宿主截走。

### 预设库

| 分类 | 数量 | 内容 | 示例 |
|---|---:|---|---|
| 文字动画 | 93 | 逐字错峰入场、模糊收敛、遮罩、打字机、强调 | 失焦聚焦 · 斜向漂移 · 字距展开 · 旋转落位 · 打字机 |
| 3D 文字 | 30 | 立体挤压、倒角、阴影和空间位移 | 立体挤压·放大 · 立体挤压·升起 · 立体挤压·旋转 |
| 持续循环 | 18 | 无出入场的无限循环，周期和强度可调 | ∞ 呼吸律动 · ∞ 心跳脉冲 · ∞ 8字环绕 |

### 安装细节

| 平台 | 安装脚本 | 选项 |
|---|---|---|
| Linux / macOS | `install.sh` | `--verify`、`--uninstall`、`--no-fonts`、`--dir "<path>"` |
| Windows | `install.ps1` / `install.bat` | `-Verify`、`-Uninstall`、`-NoFonts`、`-Dir "<path>"` |

安装脚本会复制 `TextCraft.jsx` 和预览帧、替换预览路径，并按需安装 **Instrument Serif** 字体。设置 `EFFECTCRAFT_PANEL_DIR` 可以覆盖目标目录。

手动安装也可以，但不推荐：把面板和预览目录复制到 ScriptUI Panels，再把 `__PREVIEW_DIR__` 替换成预览目录的绝对路径。

### 目录结构

```text
panel/panel.jsx              面板模板（改这个）
panel/TextCraft.jsx          生成的成品面板（不要手改）
presets/catalog.json         141 个预设、主题、分类
runtime/textcraft-runtime.jsx 声明式运行时和曲线数学
assets/fonts/                Instrument Serif + OFL 许可
text-motion/preview/frames/  面板使用的 3,525 帧预览
tools/build_panel.py         把运行时和 catalog 内联进 TextCraft.jsx
tools/panel_smoke.js         无头面板测试
tools/check_repo.py          仓库完整性 / 清洁检查
install.sh / install.ps1     一键安装脚本
 tools/install.py             Linux/macOS 的 Python 安装器
```

`text-motion/aep`、`presets`、`src`、`tools` 是旧文字动势包的开发源，安装器只需要 `text-motion/preview/frames`。

### 构建与检查

```bash
python3 tools/build_panel.py      # 重新生成 panel/TextCraft.jsx
node tools/panel_smoke.js         # 无头 UI 测试
python3 tools/check_repo.py       # catalog、面板和仓库检查
./install.sh --verify             # 校验已安装副本
```

需要 Python 3.10+（构建工具）、Node.js（冒烟测试）和 EffectCraft（面板本体）。

### 兼容性

- EffectCraft **0.26**（在 Linux/Wayland 上用 0.26.0 实测）。
- ScriptUI 面板，不需要原生扩展或额外插件。
- 提供 Linux、macOS、Windows 安装脚本；Linux 路径已实测，macOS/Windows 脚本使用同样的目录查找逻辑。

### 许可与致谢

- 代码和预设：**Apache-2.0**，版权归 **BlockEffect contributors**。
- 内置 **Instrument Serif** 使用 **SIL Open Font License 1.1**，许可文本随字体放在 `assets/fonts/OFL.txt`。
- 预设均来自本仓库的声明式程序；不包含第三方预设、工程文件、预览素材或面板代码。
