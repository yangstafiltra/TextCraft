# TextCraft — one-click install for Windows (no Python, no build step).
#
#   .\install.ps1                          install panel, previews and fonts
#   .\install.ps1 -NoFonts                 skip the bundled Instrument Serif font
#   .\install.ps1 -Verify                  check an existing install
#   .\install.ps1 -Uninstall               remove TextCraft
#   .\install.ps1 -Dir "C:\...\ScriptUI Panels"   install to a specific folder
[CmdletBinding()]
param(
    [string]$Dir,
    [switch]$NoFonts,
    [switch]$Verify,
    [switch]$Uninstall
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$PanelName = "TextCraft.jsx"
$PreviewName = "TextCraft-preview"
$Panel = $null
$Preview = $null

if ($Dir) {
    $Destination = $Dir
} elseif ($env:EFFECTCRAFT_PANEL_DIR) {
    $Destination = $env:EFFECTCRAFT_PANEL_DIR
} else {
    $Destination = $null
    $candidates = @(
        (Join-Path $env:APPDATA "effectcraft\Scripts\ScriptUI Panels"),
        (Join-Path $env:LOCALAPPDATA "effectcraft\Scripts\ScriptUI Panels"),
        (Join-Path $env:APPDATA "EffectCraft\Scripts\ScriptUI Panels")
    )
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path -LiteralPath $candidate -PathType Container)) {
            $Destination = $candidate; break
        }
    }
    if (-not $Destination) {
        $found = Get-ChildItem -Path $env:APPDATA, $env:LOCALAPPDATA -Directory -Filter "ScriptUI Panels" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($found) { $Destination = $found.FullName }
    }
}
if (-not $Destination) {
    throw "TextCraft: could not find the ScriptUI Panels folder. Use -Dir or set EFFECTCRAFT_PANEL_DIR."
}
$Panel = Join-Path $Destination $PanelName
$Preview = Join-Path $Destination $PreviewName

if ($Uninstall) {
    foreach ($path in @($Panel, "$Panel.bak", $Preview)) {
        if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Recurse -Force }
    }
    Write-Host "Removed TextCraft from $Destination"
    return
}
if ($Verify) {
    if (-not (Test-Path -LiteralPath $Panel -PathType Leaf)) { throw "TextCraft: missing $Panel" }
    $FramesPath = Join-Path $Preview "frames"
    if (-not (Test-Path -LiteralPath $FramesPath -PathType Container)) { throw "TextCraft: missing $FramesPath" }
    $presets = @(Get-ChildItem -LiteralPath $FramesPath -Directory).Count
    $frames = @(Get-ChildItem -LiteralPath $FramesPath -Recurse -File -Filter "f_*.png").Count
    Write-Host "Verified: $Panel"
    Write-Host "Verified: $presets presets, $frames frames"
    return
}

$SourcePanel = Join-Path $Root "panel\$PanelName"
if (-not (Test-Path -LiteralPath $SourcePanel -PathType Leaf)) {
    throw "TextCraft: panel\$PanelName is missing; the package is incomplete."
}
New-Item -ItemType Directory -Force -Path $Destination | Out-Null
if (Test-Path -LiteralPath $Panel -PathType Leaf) {
    Copy-Item -LiteralPath $Panel -Destination "$Panel.bak" -Force
    Write-Host "Backup: $Panel.bak"
}
if (Test-Path -LiteralPath $Preview) { Remove-Item -LiteralPath $Preview -Recurse -Force }
$SourceFrames = Join-Path $Root "text-motion\preview\frames"
Copy-Item -LiteralPath $SourceFrames -Destination $Preview -Recurse

$content = [IO.File]::ReadAllText($SourcePanel).Replace("__PREVIEW_DIR__", $Preview)
[IO.File]::WriteAllText($Panel, $content, (New-Object System.Text.UTF8Encoding($false)))

$frames = @(Get-ChildItem -LiteralPath (Join-Path $Preview "frames") -Recurse -File -Filter "f_*.png").Count
if ($frames -lt 1) { throw "TextCraft: no preview frames were installed." }

if (-not $NoFonts) {
    $FontSource = Join-Path $Root "assets\fonts"
    if (Test-Path -LiteralPath $FontSource -PathType Container) {
        $FontDir = Join-Path $env:LOCALAPPDATA "Microsoft\Windows\Fonts"
        New-Item -ItemType Directory -Force -Path $FontDir | Out-Null
        $Fonts = @(
            @{ File = "InstrumentSerif-Regular.ttf"; Name = "Instrument Serif (TrueType)" },
            @{ File = "InstrumentSerif-Italic.ttf"; Name = "Instrument Serif Italic (TrueType)" }
        )
        $Key = "HKCU:\Software\Microsoft\Windows NT\CurrentVersion\Fonts"
        New-Item -Path $Key -Force | Out-Null
        foreach ($Font in $Fonts) {
            $Source = Join-Path $FontSource $Font.File
            if (-not (Test-Path -LiteralPath $Source)) { continue }
            $Target = Join-Path $FontDir $Font.File
            Copy-Item -LiteralPath $Source -Destination $Target -Force
            New-ItemProperty -Path $Key -Name $Font.Name -Value $Target -PropertyType String -Force | Out-Null
        }
        $License = Join-Path $FontSource "OFL.txt"
        if (Test-Path -LiteralPath $License) { Copy-Item -LiteralPath $License -Destination (Join-Path $FontDir "TextCraft-OFL.txt") -Force }
        Write-Host "Fonts: registered for the current user"
    }
}

Write-Host "Panel: $Panel"
Write-Host "Preview: $Preview ($frames frames)"
Write-Host "Done. Restart the host and open Window > TextCraft."
