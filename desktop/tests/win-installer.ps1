<#
  The Windows installer, really run (CI only: it installs Paperwing on this
  computer). For the current user, then for everyone (/allusers):

  - installs, and Windows has Paperwing in Default apps' list of apps
    (RegisteredApplications), with a PDF file type that starts it
  - an update from a version without that registration adds it
  - Open with offers it for PDFs (Windows' own list), once, and still does
    after another PDF app took over or removed the "PDF Document" file type
  - uninstalling takes all of it away

  Then the portable copy: not offered until Preferences, Default PDF app is
  used in it, and offered from then on.

    win-installer.ps1 -Setup desktop\release\Paperwing-Setup-2.2.2-x64.exe
#>
param([Parameter(Mandatory)][string]$Setup, [Parameter(Mandatory)][string]$Portable)
$ErrorActionPreference = 'Stop'
if (-not $env:CI) { throw 'This installs and removes Paperwing: it runs in CI only.' }
$script:failed = 0

function Test-That([bool]$Ok, [string]$What, $Detail = '') {
  if (-not $Ok) { $script:failed++ }
  $mark = if ($Ok) { 'ok  ' } else { 'FAIL' }
  $more = if ($Detail) { ": $Detail" } else { '' }
  Write-Host "$mark $What$more"
}

# The apps Windows offers in Open with for .pdf, as File Explorer asks for them
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class OpenWith {
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHAssocEnumHandlers(string ext, int filter, out IEnumAssocHandlers list);
  [ComImport, Guid("973810ae-9599-4b88-9e4d-6ee98c9552da"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IEnumAssocHandlers { [PreserveSig] int Next(int n, out IAssocHandler handler, out int got); }
  [ComImport, Guid("F04061AC-1659-4a3f-A954-775AA57FC083"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAssocHandler {
    [PreserveSig] int GetName([MarshalAs(UnmanagedType.LPWStr)] out string s);
    [PreserveSig] int GetUIName([MarshalAs(UnmanagedType.LPWStr)] out string s);
  }
  public static string[] Paths(string ext) {
    var found = new List<string>();
    IEnumAssocHandlers list; IAssocHandler handler; int got; string path;
    SHAssocEnumHandlers(ext, 0, out list);
    while (list.Next(1, out handler, out got) == 0 && got == 1) {
      handler.GetName(out path);
      found.Add(path ?? "");
    }
    return found.ToArray();
  }
}
'@

function Test-Offered([string]$Exe, [string]$Label, [int]$Times = 1) {
  $all = [OpenWith]::Paths('.pdf')
  $n = @($all | Where-Object { $_ -eq $Exe }).Count
  Test-That ($n -eq $Times) "${Label}: in Open with $Times time(s)" "$n of $($all.Count) apps"
}

function Get-Value([string]$Key, [string]$Name) {
  if (-not (Test-Path -LiteralPath $Key)) { return $null }
  return (Get-Item -LiteralPath $Key).GetValue($Name)
}

function Wait-Until([scriptblock]$Is, [int]$Seconds = 120) {
  $end = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $end) {
    if (& $Is) { return $true }
    Start-Sleep -Milliseconds 500
  }
  return $false
}

function Invoke-Setup([string[]]$Arguments) {
  $p = Start-Process -FilePath $Setup -ArgumentList $Arguments -Wait -PassThru
  return $p.ExitCode
}

function Test-Registered([string]$Hive, [string]$Label) {
  $at = Get-Value "${Hive}:\Software\RegisteredApplications" 'Paperwing'
  Test-That ($at -eq 'Software\Paperwing\Capabilities') "${Label}: in Default apps' list of apps" $at
  if (-not $at) { return $null }
  $name = Get-Value "${Hive}:\$at" 'ApplicationName'
  Test-That ($name -eq 'Paperwing') "${Label}: under its name" $name
  $icon = (Get-Value "${Hive}:\$at" 'ApplicationIcon') -replace ',0$', ''
  Test-That ([bool]$icon -and (Test-Path -LiteralPath $icon)) "${Label}: with its icon" $icon
  $type = Get-Value "${Hive}:\$at\FileAssociations" '.pdf'
  $command = Get-Value "${Hive}:\Software\Classes\$type\shell\open\command" ''
  $exe = if ($command -match '^"?(.+?\.exe)"?\s') { $Matches[1] } else { '' }
  Test-That ([bool]$exe -and (Test-Path -LiteralPath $exe)) "${Label}: its PDF file type starts it" $command
  return $exe
}

foreach ($case in @(
    @{ Label = 'for one user'; Hive = 'HKCU'; Mode = '/currentuser' },
    @{ Label = 'for everyone'; Hive = 'HKLM'; Mode = '/allusers' })) {
  $label = $case.Label
  $hive = $case.Hive
  Write-Host "== $label"
  $code = Invoke-Setup @('/S', $case.Mode)
  Test-That ($code -eq 0) "${label}: installs" "exit code $code"
  $exe = Test-Registered $hive $label

  if ($exe) {
    Test-Offered $exe $label
    # Another PDF app takes the shared file type, then removes it
    $shared = "${hive}:\Software\Classes\PDF Document"
    Set-Item -LiteralPath "$shared\shell\open\command" -Value '"C:\Other\Other.exe" "%1"'
    Test-Offered $exe "$label, file type taken by another app"
    Remove-Item -LiteralPath $shared -Recurse
    Test-Offered $exe "$label, file type removed by another app"
  }

  # An older version, without the registration, updates itself
  foreach ($key in 'Paperwing.Document', 'Applications\Paperwing.exe') {
    if (Test-Path -LiteralPath "${hive}:\Software\Classes\$key") { Remove-Item -LiteralPath "${hive}:\Software\Classes\$key" -Recurse }
  }
  if (Test-Path -LiteralPath "${hive}:\Software\Paperwing") { Remove-Item -LiteralPath "${hive}:\Software\Paperwing" -Recurse }
  Remove-ItemProperty -LiteralPath "${hive}:\Software\RegisteredApplications" -Name 'Paperwing' -ErrorAction SilentlyContinue
  $code = Invoke-Setup @('--updated', '/S', $case.Mode)
  Test-That ($code -eq 0) "$label, updated: installs" "exit code $code"
  $exe = Test-Registered $hive "$label, updated"
  if ($exe) { Test-Offered $exe "$label, updated" }

  if (-not $exe) { continue }
  $uninstall = Join-Path (Split-Path $exe) 'Uninstall Paperwing.exe'
  # (it carries on from a copy of itself in the temp folder)
  Start-Process -FilePath $uninstall -ArgumentList @('/S', $case.Mode) -Wait
  Test-That (Wait-Until { -not (Test-Path -LiteralPath $exe) }) "${label}: uninstalls"
  Test-That (Wait-Until { -not (Get-Value "${hive}:\Software\RegisteredApplications" 'Paperwing') } 20) "${label}: gone from Default apps' list"
  Test-That (-not (Test-Path -LiteralPath "${hive}:\Software\Paperwing")) "${label}: nothing left of its registration"
  foreach ($key in 'PDF Document', 'Paperwing.Document', 'Applications\Paperwing.exe') {
    Test-That (Wait-Until { -not (Test-Path -LiteralPath "${hive}:\Software\Classes\$key") } 20) "${label}: $key is gone"
  }
  Test-Offered $exe "${label}, uninstalled" 0
}

Write-Host '== portable'
$exe = (Resolve-Path (Join-Path $Portable 'Paperwing.exe')).Path
Test-Offered $exe 'as unzipped' 0
$env:BENCH_APP = $exe
node (Join-Path $PSScriptRoot '..\bench\check-default-app.mjs') --real
Test-That ($LASTEXITCODE -eq 0) 'Preferences, Default PDF app'
Test-Offered $exe 'after that'
$type = Get-Value 'HKCU:\Software\Paperwing\Capabilities\FileAssociations' '.pdf'
$command = Get-Value "HKCU:\Software\Classes\$type\shell\open\command" ''
Test-That ($command -eq "`"$exe`" `"%1`"") "in Default apps' list, starting this copy" $command

if ($script:failed) { Write-Host "$($script:failed) check(s) failed"; exit 1 }
Write-Host 'The installer registers Paperwing with Windows, and takes it all away.'
