param(
    [string]$OutputDirectory,
    [switch]$LocalQA,
    [switch]$Package
)

$ErrorActionPreference = "Stop"
if ($LocalQA -and $Package) {
    throw "El paquete público solo se puede construir en modo de producción."
}
$projectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "../..")).Path
if (-not $OutputDirectory) {
    $OutputDirectory = Join-Path $projectRoot "outputs/windows-notices"
}

$framework = Join-Path $env:WINDIR "Microsoft.NET/Framework64/v4.0.30319"
if (-not (Test-Path -LiteralPath (Join-Path $framework "csc.exe"))) {
    $framework = Join-Path $env:WINDIR "Microsoft.NET/Framework/v4.0.30319"
}

$compiler = Join-Path $framework "csc.exe"
if (-not (Test-Path -LiteralPath $compiler)) {
    throw "Se requiere el compilador de .NET Framework 4.8 o posterior."
}

New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$buildPath = (Resolve-Path -LiteralPath $OutputDirectory).Path
$executable = Join-Path $buildPath "Chile3X.Avisos.exe"
$icon = Join-Path $projectRoot "public/chile3x-icon-black-20261127.ico"
$manifest = Join-Path $PSScriptRoot "app.manifest"
$references = @("Microsoft.CSharp", "System", "System.Core", "System.Drawing", "System.Net.Http", "System.Security", "System.Web.Extensions", "System.Windows.Forms")
$flags = @("/nologo", "/langversion:5", "/codepage:65001", "/optimize+", "/warnaserror+", "/target:winexe", "/out:$executable", "/win32manifest:$manifest", "/win32icon:$icon")
foreach ($reference in $references) {
    $flags += "/reference:$(Join-Path $framework ($reference + '.dll'))"
}
$files = @("AppInfo.cs", "WindowsNoticeClient.cs", "Program.cs", "Installation.cs")
if ($LocalQA) {
    $executable = Join-Path $buildPath "Chile3X.Avisos.QA.exe"
    $flags += @("/define:LOCAL_QA", "/target:exe", "/out:$executable")
    $files += "SelfTest.cs"
}

& $compiler @flags @($files | ForEach-Object { Join-Path $PSScriptRoot $_ })
if ($LASTEXITCODE -ne 0) {
    throw "No se pudo compilar Chile3X Avisos."
}
Get-Item -LiteralPath $executable
if ($Package) {
    $archive = Join-Path $buildPath "Chile3X-Windows.zip"
    $inputs = @($executable, (Join-Path $PSScriptRoot "Instalar Chile3X.cmd"), (Join-Path $PSScriptRoot "Quitar Chile3X.cmd"), (Join-Path $PSScriptRoot "README.md"))
    Compress-Archive -LiteralPath $inputs -DestinationPath $archive -CompressionLevel Optimal -Force
    $sha256 = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
    "$sha256  Chile3X-Windows.zip" | Set-Content -LiteralPath "$archive.sha256" -Encoding ascii
    Get-Item -LiteralPath $archive
    Write-Output "SHA256 $sha256"
}
