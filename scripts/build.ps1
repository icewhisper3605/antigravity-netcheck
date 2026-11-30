param(
    [switch]$PackageZip
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$wpfDir = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\WPF"
$fxDir = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319"

if (-not (Test-Path $csc)) {
    throw "Cannot find Windows .NET Framework C# compiler at: $csc"
}

$outExe = Join-Path $repoRoot "AntigravityNetCheck.exe"
$srcCs = Join-Path $repoRoot "src\Program.cs"
$icoFile = Join-Path $repoRoot "assets\app.ico"
$pngRes = Join-Path $repoRoot "assets\icon.png"

# Ensure UTF-8 with BOM so csc.exe parses Chinese literals accurately on any system locale
$rawBytes = [System.IO.File]::ReadAllBytes($srcCs)
if ($rawBytes.Length -lt 3 -or $rawBytes[0] -ne 0xEF -or $rawBytes[1] -ne 0xBB -or $rawBytes[2] -ne 0xBF) {
    $utf8Text = [System.Text.Encoding]::UTF8.GetString($rawBytes)
    [System.IO.File]::WriteAllText($srcCs, $utf8Text, (New-Object System.Text.UTF8Encoding($true)))
}

$cscArgs = @(
    "/nologo",
    "/target:winexe",
    "/optimize+",
    "/codepage:65001",
    "/out:$outExe",
    "/r:$wpfDir\PresentationFramework.dll",
    "/r:$wpfDir\PresentationCore.dll",
    "/r:$wpfDir\WindowsBase.dll",
    "/r:$fxDir\System.Xaml.dll",
    "/r:$fxDir\System.Web.Extensions.dll"
)

if (Test-Path $icoFile) {
    $cscArgs += "/win32icon:$icoFile"
}
if (Test-Path $pngRes) {
    $cscArgs += "/resource:$pngRes,AntigravityNetCheck.icon.png"
}

$cscArgs += "$srcCs"

& $csc @cscArgs
if ($LASTEXITCODE -ne 0) {
    throw "Compilation failed with exit code $LASTEXITCODE"
}

Write-Host "[OK] Built executable: $outExe" -ForegroundColor Green

if ($PackageZip) {
    $distDir = Join-Path $repoRoot "dist"
    $stageDir = Join-Path $distDir "AntigravityNetCheck-win-x64"
    if (Test-Path $distDir) { Remove-Item $distDir -Recurse -Force }
    New-Item -ItemType Directory -Force -Path (Join-Path $stageDir "engine") | Out-Null

    Copy-Item $outExe (Join-Path $stageDir "AntigravityNetCheck.exe")
    Copy-Item (Join-Path $repoRoot "engine\checker.mjs") (Join-Path $stageDir "engine\checker.mjs")
    Copy-Item (Join-Path $repoRoot "config.example.json") (Join-Path $stageDir "config.example.json")
    Copy-Item (Join-Path $repoRoot "README.md") (Join-Path $stageDir "README.md")
    Copy-Item (Join-Path $repoRoot "LICENSE") (Join-Path $stageDir "LICENSE")

    $zipPath = Join-Path $distDir "AntigravityNetCheck-win-x64.zip"
    Compress-Archive -Path "$stageDir\*" -DestinationPath $zipPath -Force
    Write-Host "[OK] Packaged portable release archive: $zipPath" -ForegroundColor Cyan
}
