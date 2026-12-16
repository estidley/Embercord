param([switch]$Stage)
$ErrorActionPreference = 'Stop'
$fx = "$env:windir\Microsoft.NET\Framework64\v4.0.30319"
$out = Join-Path $PSScriptRoot 'bin'
if ($Stage) { $out = Join-Path $out 'stage' }
New-Item -ItemType Directory -Force $out | Out-Null
$env:TEMP = $env:TMP = $out
& "$fx\csc.exe" /nologo /target:winexe /platform:x64 "/out:$out\Embercord.exe" "/lib:$fx\WPF" /r:UIAutomationClient.dll,UIAutomationTypes.dll,WindowsBase.dll,System.Web.Extensions.dll "$PSScriptRoot\Embercord.cs" "$PSScriptRoot\MessageCollector.cs" "$PSScriptRoot\Tools.cs"
if ($LASTEXITCODE) { throw 'Build failed' }
