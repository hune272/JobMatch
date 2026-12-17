$Root = Split-Path -Parent $PSScriptRoot
$env:Path = "$Root\.data\bin;$env:Path"
Set-Location $Root
