$ErrorActionPreference = 'Stop'

$projectRoot = $PSScriptRoot
$env:NEXT_TELEMETRY_DISABLED = '1'

function Find-NodeTools {
    $node = Get-Command node.exe -ErrorAction SilentlyContinue
    $npm = Get-Command npm.cmd -ErrorAction SilentlyContinue

    if ((-not $node -or -not $npm) -and (Test-Path "$env:ProgramFiles\nodejs")) {
        $env:Path = "$env:ProgramFiles\nodejs;$env:Path"
        $node = Get-Command node.exe -ErrorAction SilentlyContinue
        $npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
    }

    return @{ Node = $node; Npm = $npm }
}

$tools = Find-NodeTools
if (-not $tools.Node -or -not $tools.Npm) {
    $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
    if (-not $winget) {
        throw 'Node.js is missing and winget is unavailable. Install Node.js LTS from https://nodejs.org and try again.'
    }

    Write-Host 'Installing Node.js LTS. This may take a few minutes...' -ForegroundColor Cyan
    & $winget.Source install --id OpenJS.NodeJS.LTS -e --source winget --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) {
        throw 'Automatic Node.js installation failed. Install Node.js LTS from https://nodejs.org and try again.'
    }

    $tools = Find-NodeTools
    if (-not $tools.Node -or -not $tools.Npm) {
        throw 'Node.js was installed but is not visible yet. Close this window and run install.cmd again.'
    }
}

Set-Location $projectRoot
Write-Host 'Installing Progress Dock components...' -ForegroundColor Cyan
& $tools.Npm.Source install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw 'Component installation failed.' }

Write-Host 'Building Progress Dock...' -ForegroundColor Cyan
& $tools.Npm.Source run build
if ($LASTEXITCODE -ne 0) { throw 'Progress Dock build failed.' }

$desktop = [Environment]::GetFolderPath('Desktop')
$shortcutPath = Join-Path $desktop 'Progress Dock.lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = Join-Path $projectRoot 'start.cmd'
$shortcut.WorkingDirectory = $projectRoot
$shortcut.Description = 'Start the Progress Dock desktop widget'
$edgeIcon = Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'
if (Test-Path $edgeIcon) { $shortcut.IconLocation = "$edgeIcon,0" }
$shortcut.Save()

Write-Host ''
Write-Host 'Installation completed. A Progress Dock shortcut was created on the desktop.' -ForegroundColor Green
Write-Host 'Keep the launcher window open while using the app. Close it to stop the app.' -ForegroundColor DarkGray
Start-Process -FilePath (Join-Path $projectRoot 'start.cmd')
