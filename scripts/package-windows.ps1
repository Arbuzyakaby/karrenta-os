$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$stagingRoot = Join-Path ([IO.Path]::GetTempPath()) ('karrenta-windows-' + [guid]::NewGuid().ToString('N'))
$packageRoot = Join-Path $stagingRoot 'KarrentaOS'
New-Item -ItemType Directory -Path $packageRoot | Out-Null
Copy-Item -LiteralPath (Join-Path $projectRoot 'web') -Destination $packageRoot -Recurse
$nestedArchive = Join-Path $packageRoot 'web\downloads\karrenta-windows.zip'
if (Test-Path -LiteralPath $nestedArchive) { Remove-Item -LiteralPath $nestedArchive }
foreach ($name in @('server.mjs','server','.env.example','Start-Karrenta.cmd','package.json','release.config.json','CHANGELOG.md','README.md','tests','scripts')) {
  Copy-Item -LiteralPath (Join-Path $projectRoot $name) -Destination $packageRoot -Recurse
}
$targetArchive = Join-Path $projectRoot 'web\downloads\karrenta-windows.zip'
Compress-Archive -LiteralPath $packageRoot -DestinationPath $targetArchive -Force
Write-Output $targetArchive
# Temporary staging stays in the system temp directory for normal OS cleanup.
