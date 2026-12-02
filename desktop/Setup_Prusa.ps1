$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$version = '2.9.4'
$expected = '1eee41ed81134797936cc69ba9f8caa179ae066f5c00fe405a199291b5af860a'
$archive = Join-Path ([IO.Path]::GetTempPath()) "PrusaSlicer-$version.zip"
$destination = Join-Path $PSScriptRoot 'tools'
$installed = Get-ChildItem -LiteralPath $destination -Filter 'prusa-slicer-console.exe' -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $installed) {
    $url = "https://github.com/prusa3d/PrusaSlicer/releases/download/version_$version/PrusaSlicer-$version.zip"
    Invoke-WebRequest -Uri $url -OutFile $archive
    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected) {
        throw 'PrusaSlicer archive checksum mismatch.'
    }
    Expand-Archive -LiteralPath $archive -DestinationPath $destination
}
if (-not (Get-Command python -ErrorAction SilentlyContinue)) { throw 'Install Python 3.10 or newer with the python command on PATH, then run setup again.' }
python -m venv .venv
if ($LASTEXITCODE -ne 0) { throw 'Could not create the local Python environment.' }
& '.\.venv\Scripts\python.exe' -m pip install -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'Installing image and geometry dependencies failed.' }
Write-Host 'Setup complete. Open Start_Studio.cmd.'
