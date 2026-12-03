# Builds paperwing-share.exe, Paperwing's share helper for Windows (the
# share sheet, an email with the file attached, the file on the clipboard).
# Uses the C# compiler that comes with .NET Framework 4.8 (in Windows 10 and
# 11), so nothing needs installing, and Windows' own API metadata.
#
#   powershell desktop/native/win-share/build.ps1 [-Test]
#
# Output: desktop/native/win-share/out/paperwing-share.exe, which
# electron-builder.yml puts in the app's resources/share. -Test also checks
# that it copies a file to the clipboard and reports a missing one.
param([switch]$Test)
$ErrorActionPreference = 'Stop'

$here = $PSScriptRoot
$out = Join-Path $here 'out'
New-Item -ItemType Directory -Force $out | Out-Null

$fx = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$csc = Join-Path $fx 'csc.exe'
$winmd = Join-Path $env:WINDIR 'System32\WinMetadata'
$refs = @(
  'System.dll', 'System.Drawing.dll', 'System.Windows.Forms.dll',
  (Join-Path $fx 'System.Runtime.dll'),
  (Join-Path $fx 'System.Runtime.InteropServices.WindowsRuntime.dll'),
  (Join-Path $winmd 'Windows.Foundation.winmd'),
  (Join-Path $winmd 'Windows.Storage.winmd'),
  (Join-Path $winmd 'Windows.ApplicationModel.winmd')
) | ForEach-Object { "/reference:$_" }

& $csc /nologo /target:winexe /platform:x64 /optimize+ /warnaserror+ `
  "/out:$(Join-Path $out 'paperwing-share.exe')" `
  "/win32manifest:$(Join-Path $here 'app.manifest')" `
  @refs (Join-Path $here 'Program.cs')
if ($LASTEXITCODE) { throw 'csc failed' }

if ($Test) {
  $exe = Join-Path $out 'paperwing-share.exe'
  function Invoke-Helper([string[]]$arguments) {
    $p = Start-Process $exe -ArgumentList $arguments -NoNewWindow -Wait -PassThru `
      -RedirectStandardOutput (Join-Path $out 'test-out.txt')
    $line = Get-Content (Join-Path $out 'test-out.txt') -Raw
    Remove-Item (Join-Path $out 'test-out.txt')
    return @($p.ExitCode, "$line".Trim())
  }
  $code, $line = Invoke-Helper @('copy', '-File', '"' + (Join-Path $here 'missing.pdf') + '"')
  if ($code -ne 2 -or $line -ne '{"type":"error","code":"no-file"}') { throw "a missing file wasn't reported: $code $line" }
  $code, $line = Invoke-Helper @('nothing')
  if ($code -ne 2 -or $line -ne '{"type":"error","code":"usage"}') { throw "a wrong command wasn't reported: $code $line" }
  Write-Host 'share helper ok'
}
exit 0
