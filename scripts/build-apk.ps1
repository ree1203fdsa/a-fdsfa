# Builds the Android app (apk\ColorWars.apk) and copies it to the desktop as 컬러워즈.apk.
# Gradle refuses non-ASCII project paths, so the project is mapped to a temporary drive letter for the build.
# OneDrive can keep old build folders locked, so the app's build output is cleared first.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$drive = 'X:'
Set-Location $root
npx cap sync android
$build = Join-Path $root 'android\app\build'
if (Test-Path $build) { Remove-Item $build -Recurse -Force }
subst $drive $root 2>$null
try {
  $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
  $log = Join-Path $env:TEMP 'colorwars-apk.log'
  $p = Start-Process -FilePath "$drive\android\gradlew.bat" -ArgumentList 'assembleDebug', '--no-daemon', '-q' -WorkingDirectory "$drive\android" -NoNewWindow -Wait -PassThru -RedirectStandardError $log
  if ($p.ExitCode -ne 0) { Get-Content $log -Head 20; throw 'APK build failed' }
  New-Item -ItemType Directory -Force (Join-Path $root 'apk') | Out-Null
  Copy-Item "$drive\android\app\build\outputs\apk\debug\app-debug.apk" (Join-Path $root 'apk\ColorWars.apk') -Force
  Copy-Item (Join-Path $root 'apk\ColorWars.apk') (Join-Path ([Environment]::GetFolderPath('Desktop')) '컬러워즈.apk') -Force
  Write-Host 'apk\ColorWars.apk ready (and 컬러워즈.apk on the desktop)'
} finally {
  subst $drive /D
}
