# Builds the AI UI Android shell as a signed APK.
# No Gradle and no AndroidX: aapt2 + javac + d8 + zipalign + apksigner.

$ErrorActionPreference = "Stop"

$onWindows = ($env:OS -eq "Windows_NT")
$exe = if ($onWindows) { ".exe" } else { "" }
$bat = if ($onWindows) { ".bat" } else { "" }

$root  = Split-Path -Parent $MyInvocation.MyCommand.Path
$build = Join-Path $root "build"
$res   = Join-Path $root "res"

$outName = "ai-ui.apk"

function Find-SdkRoot {
    foreach ($candidate in @($env:ANDROID_SDK_ROOT, $env:ANDROID_HOME)) {
        if ($candidate -and (Test-Path $candidate)) { return $candidate }
    }
    if ($env:LOCALAPPDATA) {
        $local = Join-Path $env:LOCALAPPDATA "Android/Sdk"
        if (Test-Path $local) { return $local }
    }
    throw "Android SDK not found. Set ANDROID_HOME or ANDROID_SDK_ROOT."
}

$sdk = Find-SdkRoot

$buildToolsDir = Get-ChildItem (Join-Path $sdk "build-tools") -Directory |
    Sort-Object { try { [version]($_.Name -replace '[^0-9.].*$', '') } catch { [version]"0.0" } } -Descending |
    Select-Object -First 1
if (-not $buildToolsDir) { throw "No Android build-tools installed." }

$platformDir = Get-ChildItem (Join-Path $sdk "platforms") -Directory |
    Where-Object { Test-Path (Join-Path $_.FullName "android.jar") } |
    Sort-Object {
        $match = [regex]::Match($_.Name, '^android-(\d+)')
        if ($match.Success) { [int]$match.Groups[1].Value } else { 0 }
    } -Descending |
    Select-Object -First 1
if (-not $platformDir) { throw "No Android platform installed." }

$androidJar = Join-Path $platformDir.FullName "android.jar"

if ($env:JAVA_HOME -and (Test-Path (Join-Path $env:JAVA_HOME "bin/javac$exe"))) {
    $javaBin = Join-Path $env:JAVA_HOME "bin"
} else {
    $javacCmd = Get-Command javac -ErrorAction SilentlyContinue
    if (-not $javacCmd) { throw "JDK not found. Set JAVA_HOME." }
    $javaBin = Split-Path -Parent $javacCmd.Source
}
$env:JAVA_HOME = Split-Path -Parent $javaBin

$javac     = Join-Path $javaBin ("javac" + $exe)
$jar       = Join-Path $javaBin ("jar" + $exe)
$keytool   = Join-Path $javaBin ("keytool" + $exe)
$aapt2     = Join-Path $buildToolsDir.FullName ("aapt2" + $exe)
$d8        = Join-Path $buildToolsDir.FullName ("d8" + $bat)
$zipalign  = Join-Path $buildToolsDir.FullName ("zipalign" + $exe)
$apksigner = Join-Path $buildToolsDir.FullName ("apksigner" + $bat)

foreach ($tool in @($javac, $jar, $keytool, $aapt2, $d8, $zipalign, $apksigner)) {
    if (-not (Test-Path $tool)) { throw "Missing tool: $tool" }
}

Remove-Item $build -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path $build | Out-Null
New-Item -ItemType Directory -Path (Join-Path $build "classes") | Out-Null
New-Item -ItemType Directory -Path (Join-Path $build "dex") | Out-Null

Write-Host "[1/8] compiling resources"
$compiled = Join-Path $build "compiled.zip"
& $aapt2 compile --dir $res -o $compiled
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed" }

Write-Host "[2/8] linking manifest"
& $aapt2 link -o (Join-Path $build "base.apk") -I $androidJar `
    --manifest (Join-Path $root "AndroidManifest.xml") $compiled
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed" }

Write-Host "[3/8] compiling java"
$sources = Get-ChildItem (Join-Path $root "src") -Recurse -Filter "*.java" |
    ForEach-Object { $_.FullName }
& $javac -encoding UTF-8 -source 8 -target 8 -classpath $androidJar `
    -d (Join-Path $build "classes") $sources
if ($LASTEXITCODE -ne 0) { throw "javac failed" }

Write-Host "[4/8] packaging classes"
Push-Location (Join-Path $build "classes")
& $jar cf (Join-Path $build "classes.jar") .
Pop-Location
if ($LASTEXITCODE -ne 0) { throw "jar failed" }

Write-Host "[5/8] dexing"
& $d8 --min-api 26 --release --lib $androidJar `
    --output (Join-Path $build "dex") (Join-Path $build "classes.jar")
if ($LASTEXITCODE -ne 0) { throw "d8 failed" }

Write-Host "[6/8] adding classes.dex"
Push-Location (Join-Path $build "dex")
& $jar uf (Join-Path $build "base.apk") classes.dex
Pop-Location
if ($LASTEXITCODE -ne 0) { throw "jar uf failed" }

Write-Host "[7/8] aligning"
& $zipalign -f -p 4 (Join-Path $build "base.apk") (Join-Path $build "aligned.apk")
if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }

Write-Host "[8/8] signing"
$ksPath = Join-Path $root "debug.keystore"
$ksPass = "android"
$keyAlias = "androiddebugkey"
$keyPass = "android"

# Optional release signing: set these four env vars (e.g. from CI secrets).
if ($env:AIUI_KEYSTORE_BASE64) {
    $ksPath = Join-Path $build "release.keystore"
    [IO.File]::WriteAllBytes(
        $ksPath,
        [Convert]::FromBase64String($env:AIUI_KEYSTORE_BASE64))
    $ksPass = $env:AIUI_KEYSTORE_PASSWORD
    $keyAlias = $env:AIUI_KEY_ALIAS
    $keyPass = $env:AIUI_KEY_PASSWORD
    if (-not $ksPass -or -not $keyAlias -or -not $keyPass) {
        throw "AIUI_KEYSTORE_PASSWORD, AIUI_KEY_ALIAS and AIUI_KEY_PASSWORD are required."
    }
}

if (-not (Test-Path $ksPath)) {
    & $keytool -genkeypair -v -keystore $ksPath -storepass $ksPass -alias $keyAlias `
        -keypass $keyPass -keyalg RSA -keysize 2048 -validity 10000 `
        -dname "CN=AI UI,O=AI UI,C=US"
    if ($LASTEXITCODE -ne 0) { throw "keytool failed" }
}

$out = Join-Path $root $outName
& $apksigner sign --v4-signing-enabled false --ks $ksPath `
    --ks-key-alias $keyAlias --ks-pass "pass:$ksPass" --key-pass "pass:$keyPass" `
    --out $out (Join-Path $build "aligned.apk")
if ($LASTEXITCODE -ne 0) { throw "apksigner failed" }

& $apksigner verify $out
Write-Host ""
Write-Host "BUILT: $out"
