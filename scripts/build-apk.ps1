# Builds the shareable APK.
#
# The project lives in OneDrive, which marks its folders read-only and
# virtualised. EAS packs those markers into the upload, and Expo's build
# server then fails to unpack it ("Cannot mkdir: Permission denied") before
# any build log exists — which is why the failure says only "Unknown error".
#
# So the build runs from a plain copy outside OneDrive. This script keeps
# that copy in step and builds from it. Edit code where you always do.
$ErrorActionPreference = 'Stop'

$source = Split-Path -Parent $PSScriptRoot
$clone  = 'C:\dev\vega-rey-native'
$profileName = if ($args[0]) { $args[0] } else { 'share' }

if (-not (Test-Path $clone)) {
    Write-Host "Creating the build copy at $clone"
    git clone --quiet $source $clone
    Copy-Item (Join-Path $source 'credentials.json') $clone
    Copy-Item (Join-Path $source 'credentials') $clone -Recurse
    Push-Location $clone; npm ci; Pop-Location
}

Push-Location $source
if (git status --porcelain) {
    Write-Host 'Uncommitted changes — commit them first, then run this again.' -ForegroundColor Yellow
    git status --short
    Pop-Location
    exit 1
}
Pop-Location

Write-Host "Syncing $clone"
Push-Location $clone
git pull --quiet $source master
Write-Host "Building the '$profileName' profile"
& .\node_modules\.bin\eas build --platform android --profile $profileName --non-interactive
Pop-Location
