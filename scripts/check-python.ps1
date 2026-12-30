$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$venv = Join-Path $root '.venv'
$originalPath = $env:Path
$originalVenv = $env:VIRTUAL_ENV
function Invoke-RihalCheck {
    param([string]$Tool,[string[]]$Options)
    Write-Host "Checking $Tool $Options"
    & (Join-Path $venv "Scripts/$Tool.exe") @Options
    if ($LASTEXITCODE -ne 0) { throw "$Tool returned $LASTEXITCODE" }
}
Push-Location $root
try {
    $env:Path = "$(Join-Path $venv 'Scripts');$originalPath"
    $env:VIRTUAL_ENV = $venv
    Invoke-RihalCheck ruff @('format','--check','.')
    Invoke-RihalCheck ruff @('check','.')
    Invoke-RihalCheck ruff @('check','.', '--select', 'ALL')
    Invoke-RihalCheck mypy @('lab')
    Invoke-RihalCheck pyright @()
    Invoke-RihalCheck coverage @('run','-m','pytest','-q')
    Invoke-RihalCheck coverage @('report','-m','--fail-under=80')
    Invoke-RihalCheck bandit @('-r','lab','-q')
    Invoke-RihalCheck vulture @('lab')
    Invoke-RihalCheck pip-audit @('--progress-spinner','off')
} finally {
    $env:Path = $originalPath
    $env:VIRTUAL_ENV = $originalVenv
    Pop-Location
}
