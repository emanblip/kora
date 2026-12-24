# Kora for Android

A small, dependency-free WebView wrapper for your public Kora address. It adds:

- A full-screen WebView with local storage and file uploads.
- The Android file picker for the composer's attach button.
- Sharing text from other apps into Kora (opens `/share?title=…&text=…` as a draft).
- System voice input for the composer's mic button (through `KoraAndroid.startVoice()` and `window.__koraVoiceResult` / `window.__koraVoiceError`).
- External links open in the phone's browser; links on the Kora host stay in the app.
- Exported files (backup JSON, website HTML, chat share image) are saved through a chunked bridge to the phone's public Downloads folder on Android 10+ (Android 7–9: the app's own Download folder). The web app shows “saved to Downloads” when the bridge succeeds.

Chats, keys and settings stay inside the WebView's local storage, like the browser version. The app requests only the `INTERNET` permission. It does not ask for microphone or storage permission; speech and file picking are handled by the system.

## What you need

1. A public **HTTPS** Kora URL with `/share`, `/s/<id>`, `/api/*` and `/v1/*` routed to the Node server (see `../DEPLOY.md`).
2. A release keystore (keep it safe; you need the same key for every update).
3. JDK 17 and Android SDK 35, or the GitHub Actions workflow in `.github/workflows/android-release.yml`.

## Build on GitHub (no local Android tools)

1. Push this repository to GitHub.
2. Create a release keystore on your computer:

   ```bash
   keytool -genkeypair -v -keystore kora-release.keystore -alias kora \
     -keyalg RSA -keysize 2048 -validity 10000
   base64 -w0 kora-release.keystore > kora-release.keystore.b64
   ```

   On macOS use `base64 -i kora-release.keystore -o kora-release.keystore.b64`.
   Do **not** commit the keystore or the `.b64` file. `.gitignore` already excludes `*.keystore` and `*.jks` under `android/`.

3. In GitHub: **Settings → Secrets and variables → Actions**.
   - Variable: `KORA_URL` = `https://your-kora.example` (no trailing slash needed).
   - Secret: `KORA_KEYSTORE_BASE64` = the contents of `kora-release.keystore.b64`.
   - Secret: `KORA_KEYSTORE_PASSWORD` = your keystore password.
   - Secret: `KORA_KEY_ALIAS` = `kora` (or your alias).
   - Secret: `KORA_KEY_PASSWORD` = your key password (usually the same as the keystore password).
4. Run the **Android release** workflow. Download the `kora-android-release` artifact: it contains a signed `app-release.apk` (sideload, Orion Store, direct download) and `app-release.aab` (Google Play).
5. To attach the APK to a GitHub release, push a tag such as `v1.0.0`. The workflow creates the release if needed and uploads the APK. The AAB stays in the workflow artifact for Play Console.

## Build locally

With JDK 17 and Android SDK 35 installed:

```bash
cd android
gradle assembleRelease bundleRelease -PkoraStartUrl="https://your-kora.example"
```

Outputs:

- `android/app/build/outputs/apk/release/app-release.apk`
- `android/app/build/outputs/bundle/release/app-release.aab`

For a signed build, export `KORA_KEYSTORE_FILE`, `KORA_KEYSTORE_PASSWORD`, `KORA_KEY_ALIAS` and `KORA_KEY_PASSWORD` first. Without them Gradle produces an unsigned APK (`app-release-unsigned.apk`) that you cannot install or upload.

For a quick debug build against any URL:

```bash
gradle assembleDebug -PkoraStartUrl="https://your-kora.example"
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

`http://` URLs are blocked by `usesCleartextTraffic="false"`. Use HTTPS, including for a tunnel or staging address.

### Test on a USB phone against a local server (debug only)

A debug build can load a Kora server on the same computer over USB:

```bash
# 1. In the repository root, start the app server (port 3000)
npm run dev
# 2. In another terminal, with the phone connected and USB debugging on:
adb reverse tcp:3000 tcp:3000
cd android
gradle assembleDebug -PkoraStartUrl="http://127.0.0.1:3000"
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Debug builds allow cleartext HTTP only for `127.0.0.1` and `localhost` (`app/src/debug/res/xml/network_security_config.xml`); release builds still block all cleartext. `adb reverse` stops when the cable is unplugged, the phone restarts, or the server stops.

## Change app ID, name or version

- App name: `android/app/src/main/res/values/strings.xml`.
- Application ID, version and SDK levels: `android/app/build.gradle.kts`. Change `applicationId` to your own reverse-domain ID (for example `com.yourname.kora`) before the first store upload.
- Icons: replace `ic_launcher.png` and `ic_launcher_round.png` in `android/app/src/main/res/mipmap-*` (48, 72, 96, 144 and 192 px).

## Before you submit

- Host Kora on a stable HTTPS address (see `../DEPLOY.md`) and set `KORA_URL` to it. The wrapper needs no API keys of its own.
- Test sign-in-free use, a chat reply, a built page preview, **Share link** (open it in the phone browser), image and text attachment picks, the mic button, the back button, and sharing text from another app into Kora.
- Test all three file saves: **Export backup** (Settings), **Download HTML** (preview tools) and **Download image** (Share chat). Each should show “saved to Downloads” and appear in the phone's Files app under Downloads. On Android 9 and older, look in `Android/data/app.kora.mobile/files/Download`.
- Set `KORA_CONTACT_EMAIL` and `KORA_REPO_URL` on the server so the public privacy page has a real contact.
- Complete the store data-safety form from the real behavior described in `../store/listing.md`.
- If you use Google Play, upload the `.aab`; for direct download or stores that take APKs, use the `.apk`.

## Files

```
android/
  settings.gradle.kts, build.gradle.kts, gradle.properties
  app/build.gradle.kts
  app/src/main/AndroidManifest.xml
  app/src/main/java/app/kora/mobile/MainActivity.kt
  app/src/main/res/values/strings.xml
  app/src/debug/AndroidManifest.xml
  app/src/debug/res/xml/network_security_config.xml
  app/src/main/res/mipmap-*/ic_launcher*.png
```

## Build status

Debug and release builds compile locally with Gradle 8.9, Android Gradle Plugin 8.7.3, Kotlin 2.0.21, JDK 21 and Android SDK 35. `assembleDebug` was installed and opened on an Android 16 phone (OPPO CPH2719) against `http://127.0.0.1:3000` over `adb reverse`. The edge-to-edge status-bar fix (window-inset padding and bar icon colour) was added after that test and still needs a re-install on a device to confirm.

`assembleRelease` and `bundleRelease` also compile and produce `app-release-unsigned.apk` and `app-release.aab`. They stay unsigned until `KORA_KEYSTORE_FILE`, `KORA_KEYSTORE_PASSWORD`, `KORA_KEY_ALIAS` and `KORA_KEY_PASSWORD` are set. The signed GitHub Actions workflow has not been run yet: it still needs the `KORA_URL` variable and the four signing secrets.
