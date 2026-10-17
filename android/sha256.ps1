# Write SHA256 checksum files for the built APKs.
# Kept as a separate ASCII-only script so build.bat stays free of
# cmd.exe quoting/pipe pitfalls.

$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

Get-ChildItem -Path $root -Filter 'quiz-app-*.apk' | ForEach-Object {
    $hash = (Get-FileHash $_.FullName -Algorithm SHA256).Hash
    $line = $hash + '  ' + $_.Name
    $out = $_.FullName + '.sha256'
    [System.IO.File]::WriteAllText($out, $line, [System.Text.Encoding]::ASCII)
    Write-Host ($_.Name + '  ' + $hash)
}
Write-Host 'sha256 files written.'
