# AI UI — Android shell

AI UI is a self-hosted AI chat app (see the [main project](../README.md)). This
is a thin Android wrapper that opens your instance in a full-screen WebView.

**Why it exists:** a web page can't ask for a high refresh rate — the browser
decides, and Chrome/mobile WebView usually cap page content at 60Hz. This app owns
its window, so it can request the panel's highest mode. That's the whole point.

**Should you download it?** Only if you already run an AI UI server and want it
as a home-screen app. The APK contains no backend.

## Build

Requires Android SDK (platform + build-tools), JDK 17+, and PowerShell 7. Set
`ANDROID_HOME` and `JAVA_HOME`.

```bash
pwsh ./build.ps1
```

Output: `ai-ui.apk`.

## Install

```bash
adb install -r ai-ui.apk
```

On first launch, enter your instance address (for example
`https://aichat.example.com`). It is saved until the app's data is cleared.
