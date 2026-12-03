<#
.SYNOPSIS
  Installs the doqment-style live PDF theme switcher (Original, Nord Light,
  Nord Dark, Firefox Sepia) into LaTeX Workshop's internal PDF.js viewer
  for both VS Code and Antigravity IDE.

.DESCRIPTION
  Safe & idempotent — re-run this script anytime LaTeX Workshop updates.
#>

$ErrorActionPreference = 'Stop'
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$cssSrc = Join-Path $scriptDir 'doq-themes.css'
$jsSrc  = Join-Path $scriptDir 'doq-themes.js'

$roots = @(
    @{ Name = 'VS Code';         Path = Join-Path $env:USERPROFILE '.vscode\extensions' },
    @{ Name = 'Antigravity IDE'; Path = Join-Path $env:USERPROFILE '.antigravity-ide\extensions' }
)

$tagStart = '<!-- doq-themes start -->'
$tagEnd   = '<!-- doq-themes end -->'
$snippet  = @"
    $tagStart
    <link rel="stylesheet" href="doq-themes.css" />
    <script src="doq-themes.js" type="module"></script>
    $tagEnd
"@

foreach ($r in $roots) {
    if (-not (Test-Path $r.Path)) { continue }
    $exts = Get-ChildItem -Path $r.Path -Directory -Filter 'james-yu.latex-workshop*' -ErrorAction SilentlyContinue
    foreach ($ext in $exts) {
        $viewerDir = Join-Path $ext.FullName 'viewer'
        $viewerHtml = Join-Path $viewerDir 'viewer.html'
        if (-not (Test-Path $viewerHtml)) { continue }

        Copy-Item -LiteralPath $cssSrc -Destination (Join-Path $viewerDir 'doq-themes.css') -Force
        Copy-Item -LiteralPath $jsSrc  -Destination (Join-Path $viewerDir 'doq-themes.js')  -Force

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
        Write-Output "Installed doqment PDF theme toolbar -> [$($r.Name)] $($ext.Name)"
    }
}
