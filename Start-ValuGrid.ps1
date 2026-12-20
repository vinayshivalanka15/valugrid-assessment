[CmdletBinding()]
param([switch]$NoOpen)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$apiDir = Join-Path $root 'server'
$clientDir = Join-Path $root 'client'
$node = (Get-Command node.exe -ErrorAction Stop).Source
$docker = (Get-Command docker.exe -ErrorAction Stop).Source
function Try-Json([string]$Uri) {
    try { Invoke-RestMethod -Uri $Uri -TimeoutSec 3 -ErrorAction Stop }
    catch { $null }
}
function Test-Port([int]$Port) {
    $probe = [Net.Sockets.TcpClient]::new()
    try { $probe.Connect('127.0.0.1', $Port); $true }
    catch { $false }
    finally { $probe.Dispose() }
}
function Wait-For([string]$Name, [scriptblock]$Check, [int]$Seconds = 35) {
    $limit = (Get-Date).AddSeconds($Seconds)
    do {
        if (& $Check) { return }
        Start-Sleep -Seconds 1
    } while ((Get-Date) -lt $limit)
    throw "$Name is not ready. Check the messages above and logs in $logDir."
}
$logDir = Join-Path ([IO.Path]::GetTempPath()) 'ValuGrid'
New-Item -Path $logDir -ItemType Directory -Force | Out-Null
if (!(Test-Path -LiteralPath (Join-Path $root '.env') -PathType Leaf)) {
    throw 'The root .env is missing. Complete the one-time setup in README.md first.'
}
foreach ($dep in @(
    (Join-Path $apiDir 'node_modules\tsx\dist\cli.mjs'),
    (Join-Path $clientDir 'node_modules\vite\bin\vite.js')
)) {
    if (!(Test-Path -LiteralPath $dep -PathType Leaf)) {
        throw 'Dependencies are missing. Follow the install steps in README.md first.'
    }
}
Push-Location -LiteralPath $root
try {
    $port = & $node -e "const fs=require('node:fs');const env=require('./server/node_modules/dotenv').parse(fs.readFileSync('.env'));const p=Number(process.env.PORT || env.PORT || '5000');if(!Number.isInteger(p)||p<1||p>65535)process.exit(1);console.log(p)"
    if ($LASTEXITCODE -ne 0) { throw 'Invalid API port in the local startup configuration.' }
    $apiUrl = "http://127.0.0.1:$port"
    $clientUrl = 'http://127.0.0.1:5173'
    if ($port -eq 5173) { throw 'The API and frontend cannot both use port 5173.' }

    Write-Host 'Starting PostgreSQL…'
    & $docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) {
        & $docker desktop start --timeout 60
        if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop did not start. Open it and try again.' }
        Wait-For 'Docker' { & $docker info --format '{{.ServerVersion}}' 2>$null | Out-Null; $LASTEXITCODE -eq 0 } 60
    }
    & $docker compose up -d --no-recreate --wait --wait-timeout 60 postgres
    if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL did not become healthy. Check docker compose ps.' }

    Write-Host 'Checking ValuGrid API…'
    if ((Try-Json "$apiUrl/api/health").service -ne 'valugrid-api') {
        if (Test-Port $port) { throw "Port $port is occupied by a different service. Nothing was stopped." }
        $previousHost = $env:HOST
        $env:HOST = '127.0.0.1'
        try {
            Start-Process -FilePath $node -ArgumentList @('--import','tsx','src/server.ts') -WorkingDirectory $apiDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'api.log') -RedirectStandardError (Join-Path $logDir 'api.err')
        } finally { $env:HOST = $previousHost }
    }
    Wait-For 'ValuGrid API and database' { (Try-Json "$apiUrl/api/health/db").database -eq 'connected' }

    Write-Host 'Checking the website…'
    if (!(Test-Port 5173)) {
        Start-Process -FilePath $node -ArgumentList @('node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5173','--strictPort') -WorkingDirectory $clientDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'client.log') -RedirectStandardError (Join-Path $logDir 'client.err')
    }
    Wait-For 'ValuGrid website and API proxy' {
        $site = try { Invoke-WebRequest -UseBasicParsing -Uri "$clientUrl/" -TimeoutSec 3 -ErrorAction Stop } catch { $null }
        ($site.Content -match '<title>ValuGrid') -and ((Try-Json "$clientUrl/api/health/db").database -eq 'connected')
    }
    Write-Host "ValuGrid is ready: $clientUrl"
    if (!$NoOpen) { Start-Process $clientUrl -WindowStyle Normal }
} finally {
    Pop-Location
}
