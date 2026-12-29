$ErrorActionPreference = 'Stop'

$RootDir = Split-Path -Parent $PSScriptRoot
$MobileDir = Join-Path $RootDir 'mobile'
$GoogleServicesMobile = Join-Path $MobileDir 'google-services.json'

if (-not (Test-Path $GoogleServicesMobile)) {
  Write-Error "Missing mobile\google-services.json. Download it from Firebase Console -> Project Settings -> Android app (com.pgmanagement.saas) and place it at $GoogleServicesMobile."
}

$SdkPlatformTools = "$env:LOCALAPPDATA\Android\Sdk\platform-tools"
if (Test-Path $SdkPlatformTools) {
  $env:Path = "$SdkPlatformTools;$env:Path"
}

$AndroidHome = "$env:LOCALAPPDATA\Android\Sdk"
if (Test-Path $AndroidHome) {
  $env:ANDROID_HOME = $AndroidHome
}

# Keep the physical device's loopback URL stable even when Spring uses a custom port.
$serverPort = 8080
$backendEnv = Join-Path $RootDir '.env'
if (Test-Path -LiteralPath $backendEnv) {
  foreach ($line in Get-Content -LiteralPath $backendEnv) {
    if ($line -match '^\s*SERVER_PORT\s*=\s*(\d+)\s*$') { $serverPort = [int]$Matches[1] }
  }
}
$mobileEnv = Join-Path $MobileDir '.env'
$apiAddress = $env:EXPO_PUBLIC_API_BASE_URL
if (-not $apiAddress -and (Test-Path -LiteralPath $mobileEnv)) {
  foreach ($line in Get-Content -LiteralPath $mobileEnv) {
    if ($line -match '^\s*EXPO_PUBLIC_API_BASE_URL\s*=\s*(\S+)') { $apiAddress = $Matches[1] }
  }
}
if (-not $apiAddress -or $apiAddress -match '^http://(127\.0\.0\.1|localhost):8080/') {
  & adb.exe reverse tcp:8080 "tcp:$serverPort"
  if ($LASTEXITCODE -ne 0) { throw 'Unable to forward the API port. Connect one authorized Android device or select it with ANDROID_SERIAL.' }
}

Push-Location $MobileDir
try {
  Write-Host "Running Expo Android prebuild..." -ForegroundColor Cyan
  npx expo prebuild --platform android
  Write-Host "Building and running Android development client..." -ForegroundColor Cyan
  npx expo run:android
} finally {
  Pop-Location
}
