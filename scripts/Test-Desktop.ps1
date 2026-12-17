param([Parameter(Mandatory=$true)][string]$Exe,[string]$OutputRoot)
$ErrorActionPreference = 'Stop'
$Exe = (Resolve-Path -LiteralPath $Exe).Path
if (!$OutputRoot) { $OutputRoot = Join-Path ([IO.Path]::GetTempPath()) ("SoulDesk-test-" + [guid]::NewGuid()) }
$dir = (New-Item -ItemType Directory -Path $OutputRoot -Force).FullName
$data = Join-Path $dir "smoke-data"
if(Test-Path $data){throw "Specify a fresh test directory"}
$process = Start-Process -FilePath $Exe -ArgumentList '--smoke' -WorkingDirectory $dir -PassThru -WindowStyle Hidden
if(!$process.WaitForExit(150000)){
    $process | Stop-Process
    throw "Desktop timed out. Inspect $data"
}
if ($process.ExitCode -ne 0){throw "Desktop exited with code $($process.ExitCode). Inspect $data"}
foreach($name in 'studio.json','chat.json','pass.json','preview.png'){
    if (!(Test-Path (Join-Path $data $name))){throw "Missing $name in $data"}
}
Get-Content (Join-Path $data 'studio.json'), (Join-Path $data 'pass.json'), (Join-Path $data 'chat.json')
Write-Output "Passed: $Exe in $dir"
