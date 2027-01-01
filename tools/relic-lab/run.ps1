# Opens the Relic Lab. Builds it first when it is missing or older than its source.
#   .\run.ps1
#   .\run.ps1 --open results\run-3000-from-1.jsonl
Set-Location $PSScriptRoot
$exe = '.\relic-lab.exe'
$newest = (Get-ChildItem *.blood | Sort-Object LastWriteTime | Select-Object -Last 1).LastWriteTime
if (-not (Test-Path $exe) -or (Get-Item $exe).LastWriteTime -lt $newest) {
    $blood = "$HOME\.local\blood\bin\blood.exe"
    if (-not (Test-Path $blood)) { $blood = 'blood' }
    if (-not (Get-Command $blood -ErrorAction SilentlyContinue)) { 'Blood is missing. It is the language this app is written in. README.md says how to get it.'; exit 1 }
    'Building the Relic Lab. This takes under a minute.'
    & $blood build relic_lab.main -o relic-lab.exe
    if ($LASTEXITCODE) { 'The build failed. The lines above say why.'; exit 1 }
}
& $exe @args
