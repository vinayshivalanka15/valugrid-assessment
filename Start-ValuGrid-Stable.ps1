[CmdletBinding()]
param([switch]$Build, [switch]$NoOpen)

$ErrorActionPreference='Stop'
$root=$PSScriptRoot
$port=5517
$url="http://127.0.0.1:$port"
$node=(Get-Command node.exe -ErrorAction Stop).Source
$docker=(Get-Command docker.exe -ErrorAction Stop).Source
$server=Join-Path $root 'server'
$client=Join-Path $root 'client'
$logDirectory=Join-Path $env:LOCALAPPDATA 'ValuGrid-Local\Logs'

function Test-ValuGridHealth {
    try {
        $health=Invoke-RestMethod "$url/api/health/db" -TimeoutSec 3 -ErrorAction Stop
        return $health.status -eq 'ok' -and $health.database -eq 'connected'
    } catch { return $false }
}
function Test-ValuGridPort {
    $probe=[Net.Sockets.TcpClient]::new()
    try { $probe.Connect('127.0.0.1',$port); return $true }
    catch { return $false }
    finally { $probe.Dispose() }
}

if (!(Test-Path -LiteralPath (Join-Path $root '.env') -PathType Leaf)) { throw 'Set up the root .env first; see README.md.' }
Push-Location -LiteralPath $root
try {
    & $docker compose up -d --no-recreate --wait --wait-timeout 60 postgres
    if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL did not start. Open Docker Desktop and try again.' }
    if (Test-ValuGridHealth) {
        if ($Build) { throw 'The stable preview is already running. Stop that preview before rebuilding it.' }
        Write-Host "ValuGrid is already ready: $url"
        if (!$NoOpen) { Start-Process $url -WindowStyle Normal }
        return
    }
    if (Test-ValuGridPort) { throw "Port $port is occupied by an unhealthy or unknown service; nothing was stopped." }
    if ($Build) {
        npm.cmd --prefix server run build
        if ($LASTEXITCODE -ne 0) { throw 'API build failed.' }
        npm.cmd --prefix client run build
        if ($LASTEXITCODE -ne 0) { throw 'Website build failed.' }
    }
    if (!(Test-Path -LiteralPath (Join-Path $server 'dist\server.js') -PathType Leaf) -or
        !(Test-Path -LiteralPath (Join-Path $client 'dist\index.html') -PathType Leaf)) {
        throw 'No built copy. Run .\Start-ValuGrid-Stable.ps1 -Build after completing the README setup.'
    }
    New-Item -Path $logDirectory -ItemType Directory -Force | Out-Null
    $saved=@{}
    $settings=@{NODE_ENV='production'; HOST='127.0.0.1'; PORT=[string]$port; VG_WEBHOOK_URL=''}
    try {
        foreach ($name in $settings.Keys) {
            $saved[$name]=[Environment]::GetEnvironmentVariable($name,'Process')
            [Environment]::SetEnvironmentVariable($name,$settings[$name],'Process')
        }
        # An empty process-level value overrides the .env setting for local preview.
        # Windows may unset empty values; the inline launcher sets an explicit empty string.
        $launch='process.env.VG_WEBHOOK_URL=""; import("./dist/server.js");'
        $process=Start-Process -FilePath $node -ArgumentList @('-e',('"'+$launch.Replace('"','\"')+'"')) -WorkingDirectory $server -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDirectory 'stable.log') -RedirectStandardError (Join-Path $logDirectory 'stable.err') -PassThru
    } finally {
        foreach ($name in $saved.Keys) { [Environment]::SetEnvironmentVariable($name,$saved[$name],'Process') }
    }
    $deadline=(Get-Date).AddSeconds(75)
    do {
        if (Test-ValuGridHealth) {
            Write-Host "ValuGrid is ready: $url"
            if (!$NoOpen) { Start-Process $url -WindowStyle Normal }
            return
        }
        $process.Refresh()
        if ($process.HasExited) { throw "The stable server exited. See $logDirectory\stable.err." }
        Start-Sleep -Seconds 1
    } while ((Get-Date) -lt $deadline)
    throw "The stable server did not become healthy. See $logDirectory\stable.err."
} finally {
    Pop-Location
}
