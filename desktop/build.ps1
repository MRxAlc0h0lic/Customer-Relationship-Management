# Builds "Lead Group.exe" (Windows desktop launcher) with the .NET Framework compiler built into Windows.
#   powershell -ExecutionPolicy Bypass -File desktop\build.ps1 [-Out D:\CRM]
param([string]$Out = "D:\CRM")
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
Push-Location $root
try {
  node desktop/make-icon.mjs
  New-Item -ItemType Directory -Force $Out | Out-Null
  $csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
  & $csc /nologo /target:winexe /optimize+ /win32icon:desktop\lead-group.ico /reference:System.Windows.Forms.dll /reference:Microsoft.CSharp.dll /reference:System.Core.dll "/out:$Out\Lead Group.exe" desktop\LeadGroup.cs
  if ($LASTEXITCODE -ne 0) { throw "csc failed" }
  Get-Item "$Out\Lead Group.exe" | Select-Object FullName, Length
} finally { Pop-Location }
