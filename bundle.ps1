# Build the host and its exact, version-pinned native panels as a single release.
param([switch]$Inspect)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
$previous = $env:KOS_BUILD_MANIFEST
try {
    $panels = Get-ChildItem -LiteralPath packages -Filter '*.rs' -File | Sort-Object Name
    $targets = foreach ($panel in $panels) { '--example'; "kos_$($panel.BaseName)" }
    cargo build --release --locked @targets
    if ($LASTEXITCODE) { throw 'Panel build failed' }
    $catalog = [ordered]@{}
    $artifacts = [ordered]@{}
    foreach ($panel in $panels) {
        $key = $panel.BaseName
        $file = Get-Item -LiteralPath "target/release/examples/kos_$key.dll"
        $digest = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
        $catalog[$key] = [ordered]@{ sha256 = $digest; size = $file.Length }
        $artifacts["kos-$key-$($digest.Substring(0,16)).kosapp"] = $file.FullName
    }
    $env:KOS_BUILD_MANIFEST = ConvertTo-Json -InputObject $catalog -Compress -Depth 4
    $extra = @()
    if ($Inspect) { $extra = @('--example', 'inspection') }
    cargo build --release --locked --bin KarrentaOS --example verify_bundle @extra
    if ($LASTEXITCODE) { throw 'Shell build failed' }
    $hostFile = Get-Item -LiteralPath 'target/release/KarrentaOS.exe'
    $build = (Get-FileHash -LiteralPath $hostFile.FullName -Algorithm SHA256).Hash.Substring(0,16)
    $dist = Join-Path $PSScriptRoot "target/dist/$build"
    $mirror = New-Item -Path "$dist/KOS-Packages" -ItemType Directory -Force
    foreach ($entry in $artifacts.GetEnumerator()) {
        Copy-Item -LiteralPath $entry.Value -Destination (Join-Path $mirror.FullName $entry.Key)
    }
    Copy-Item -LiteralPath 'target/release/examples/verify_bundle.exe' -Destination $dist
    & "$dist/verify_bundle.exe"
    if ($LASTEXITCODE) { throw "Bundle verification failed ($LASTEXITCODE)" }
    Remove-Item -LiteralPath "$dist/verify_bundle.exe"
    Copy-Item -LiteralPath $hostFile.FullName -Destination $dist
    Write-Output "Verified bundle in $dist"
} finally {
    $env:KOS_BUILD_MANIFEST = $previous
    Pop-Location
}
