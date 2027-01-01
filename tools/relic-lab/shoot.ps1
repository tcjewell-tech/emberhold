# Draws the app to shots\NAME.png without opening a window. $More goes to the app.
#   .\shoot.ps1 empty
#   .\shoot.ps1 done -More '--open results\run.jsonl --duos'
param([string]$Name, [string]$More = '', [int]$Frames = 20, [string]$Exe = '.\relic-lab.exe')
New-Item -ItemType Directory -Force shots | Out-Null
$p = Start-Process $Exe -ArgumentList "$More --headless-render shots\$Name.png --frames $Frames" -WindowStyle Hidden -PassThru
if (-not $p.WaitForExit(90000)) { $p.Kill(); 'The app did not finish in 90 seconds.' }
