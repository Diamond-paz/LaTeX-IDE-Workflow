<#
.SYNOPSIS
  Installs the doqment-style live PDF theme switcher, Okular UX engine, and
  optional Wacom/stylus PDF ink overlay into LaTeX Workshop's internal PDF.js
  viewer for both VS Code and Antigravity IDE.

.DESCRIPTION
  Safe & idempotent — re-run this script anytime LaTeX Workshop updates.
#>

$ErrorActionPreference = 'Stop'
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$cssSrc    = Join-Path $scriptDir 'doq-themes.css'
$jsSrc     = Join-Path $scriptDir 'doq-themes.js'
$inkCssSrc = Join-Path $scriptDir 'doq-ink.css'
$inkJsSrc  = Join-Path $scriptDir 'doq-ink.js'
$stylusJsSrc = Join-Path $scriptDir 'doq-stylus.js'
$zIconSrc  = Join-Path $scriptDir 'zournal-open-icon.png'

$roots = @(
    @{ Name = 'VS Code';         Path = Join-Path $env:USERPROFILE '.vscode\extensions' },
    @{ Name = 'Antigravity IDE'; Path = Join-Path $env:USERPROFILE '.antigravity-ide\extensions' }
)

$tagStart = '<!-- doq-themes start -->'
$tagEnd   = '<!-- doq-themes end -->'

$hasInk = (Test-Path $inkCssSrc) -and (Test-Path $inkJsSrc)
if ($hasInk) {
    $snippet = @"
    $tagStart
    <link rel="stylesheet" href="doq-themes.css" />
    <link rel="stylesheet" href="doq-ink.css" />
    <script src="doq-themes.js" type="module"></script>
    <script src="doq-ink.js" type="module"></script>
    <script src="doq-stylus.js" type="module"></script>
    $tagEnd
"@
} else {
    $snippet = @"
    $tagStart
    <link rel="stylesheet" href="doq-themes.css" />
    <script src="doq-themes.js" type="module"></script>
    $tagEnd
"@
}

foreach ($r in $roots) {
    if (-not (Test-Path $r.Path)) { continue }
    $exts = Get-ChildItem -Path $r.Path -Directory -Filter 'james-yu.latex-workshop*' -ErrorAction SilentlyContinue
    foreach ($ext in $exts) {
        $viewerDir = Join-Path $ext.FullName 'viewer'
        $viewerHtml = Join-Path $viewerDir 'viewer.html'
        if (-not (Test-Path $viewerHtml)) { continue }

        Copy-Item -LiteralPath $cssSrc -Destination (Join-Path $viewerDir 'doq-themes.css') -Force
        Copy-Item -LiteralPath $jsSrc  -Destination (Join-Path $viewerDir 'doq-themes.js')  -Force
        if (Test-Path $zIconSrc) {
            Copy-Item -LiteralPath $zIconSrc -Destination (Join-Path $viewerDir 'zournal-open-icon.png') -Force
        }
        if ($hasInk) {
            Copy-Item -LiteralPath $inkCssSrc -Destination (Join-Path $viewerDir 'doq-ink.css') -Force
            Copy-Item -LiteralPath $inkJsSrc  -Destination (Join-Path $viewerDir 'doq-ink.js')  -Force
        } else {
            Remove-Item -LiteralPath (Join-Path $viewerDir 'doq-ink.css') -ErrorAction SilentlyContinue
            Remove-Item -LiteralPath (Join-Path $viewerDir 'doq-ink.js')  -ErrorAction SilentlyContinue
        }
        if (Test-Path $stylusJsSrc) {
            Copy-Item -LiteralPath $stylusJsSrc -Destination (Join-Path $viewerDir 'doq-stylus.js') -Force
        }

        $bakPath = "$viewerHtml.doq.bak"
        if (-not (Test-Path $bakPath)) {
            Copy-Item -LiteralPath $viewerHtml -Destination $bakPath -Force
        }

        $html = Get-Content -LiteralPath $viewerHtml -Raw -Encoding UTF8
        if ($html -match [regex]::Escape($tagStart)) {
            $pattern = "(?s)\s*" + [regex]::Escape($tagStart) + ".*?" + [regex]::Escape($tagEnd)
            $html = [regex]::Replace($html, $pattern, "`r`n$snippet")
        } else {
            $html = $html -replace '(?i)</head>', "$snippet`r`n  </head>"
        }
        [System.IO.File]::WriteAllText($viewerHtml, $html, (New-Object System.Text.UTF8Encoding $false))
        Write-Output "Installed doqment PDF theme + Okular UX + Ink -> [$($r.Name)] $($ext.Name)"
    }
}
