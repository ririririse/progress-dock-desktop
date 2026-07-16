$ErrorActionPreference = 'Stop'

$projectRoot = $PSScriptRoot
$env:NEXT_TELEMETRY_DISABLED = '1'
$npm = Get-Command npm.cmd -ErrorAction SilentlyContinue

if (-not $npm -and (Test-Path "$env:ProgramFiles\nodejs\npm.cmd")) {
    $env:Path = "$env:ProgramFiles\nodejs;$env:Path"
    $npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
}

if (-not $npm) {
    throw 'The runtime is not installed. Run install.cmd first.'
}

Set-Location $projectRoot
if (-not (Test-Path 'node_modules') -or -not (Test-Path '.next')) {
    Write-Host 'Progress Dock is not installed yet. Starting the installer...' -ForegroundColor Yellow
    & (Join-Path $projectRoot 'install-windows.ps1')
    exit
}

$url = 'http://127.0.0.1:3000'
$browserJob = Start-Job -ScriptBlock {
    param($appUrl)
    for ($attempt = 0; $attempt -lt 90; $attempt++) {
        try {
            Invoke-WebRequest -UseBasicParsing -Uri $appUrl -TimeoutSec 2 | Out-Null
            $edgeCandidates = @(
                (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
                (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe')
            ) | Where-Object { $_ -and (Test-Path $_) }
            if ($edgeCandidates.Count -gt 0) {
                Start-Process $edgeCandidates[0] -ArgumentList "--app=$appUrl"
            } else {
                Start-Process $appUrl
            }
            return
        } catch {
            Start-Sleep -Milliseconds 500
        }
    }
} -ArgumentList $url

Write-Host 'Progress Dock is running. Close this window to stop the app.' -ForegroundColor Cyan
try {
    & $npm.Source run start
} finally {
    Stop-Job $browserJob -ErrorAction SilentlyContinue
    Remove-Job $browserJob -Force -ErrorAction SilentlyContinue
}
