# Android app

Experimental app that measures which network works along your route. Measurements stay on the phone unless you turn on sharing. It isn't in any store yet.

It needs Android 11 or newer and a SIM, and has no trackers or proprietary Google libraries. [docs/reports.md](../docs/reports.md) describes what it measures and sends.

## Build

Requirements: JDK 21, and the Android SDK with *Platform 36* and *Build Tools 36.1.0*. Android Studio includes both.

Set `JAVA_HOME` to the JDK. On a Mac, Android Studio's copy is in `/Applications/Android Studio.app/Contents/jbr/Contents/Home`. Set `ANDROID_HOME` to the SDK, or add `sdk.dir=/path/to/sdk` to `android/local.properties`.

```sh
cd android
./gradlew assembleDebug
./gradlew test lint
```

The APK is written to `app/build/outputs/apk/debug/app-debug.apk`. `./gradlew connectedDebugAndroidTest` runs the instrumented tests, which need a phone or emulator and uninstall the app at the end.

Place names and the server address come from the `website` set in [`site/config.json`](../site/config.json). It can be changed in the app under *More*.

## Code

Everything is in `app/src/main/kotlin/io/github/mobilesignalmap/`.

| File | Purpose |
| --- | --- |
| `Signal.kt` | State of a SIM, or the reason it can't be determined |
| `Vote.kt`, `Area.kt`, `Rules.kt` | The same rules as `core/`, tested against `spec/vectors.json` |
| `Places.kt` | Finds the barangay for a position, like `site/js/places.js` |
| `Share.kt`, `ShareWorker.kt`, `Web.kt` | Uploads, deletions and retries |
| `PhoneReader.kt`, `Survey.kt` | Read from Android every ten seconds during a survey |
| `Store.kt`, `Settings.kt` | Local storage |
| `*Page.kt`, `Look.kt`, `Words.kt` | The four screens, theme and text lookup |
| `Hexagons.kt` | Results per hexagon for the in-app map |

The text is in `app/src/main/res/values/strings.xml`. `Look.kt` uses the colors of `site/css/tokens.css`, and `node tools/pictures/brand.js` generates the icons. `res/font/public_sans.ttf` is the website's WOFF2 font, unpacked with [fontTools](https://github.com/fonttools/fonttools).

## Permissions

| Permission | Used for |
| --- | --- |
| Precise location | The position of each measurement. Android also hides cells and network codes without it |
| Phone (`READ_PHONE_STATE`) | Detecting each SIM and its network. The app doesn't read phone numbers and can't make calls |
| Notifications | Showing that a survey is running |
| Foreground service with location | Continuing a survey with the screen off |
| Internet, network state | Loading places and sending reports |
| Wake lock, start at boot | Required by WorkManager to send pending reports after a restart. Surveys never start on their own |

The app doesn't request background location, so a survey can only be started by tapping the button.

## Testing on an emulator

The emulator's SIM has the code 310-260. Debug builds recognize it as a network called "Emulator", so every step works. A real server rejects its reports.

| Command | Effect |
| --- | --- |
| `adb emu geo fix 123.7438 13.1391` | Sets the position, longitude first |
| `adb emu gsm signal-profile 1` | Weak signal. 2 to 4 are good. The emulator also changes this on its own |
| `adb emu gsm voice off` | No signal, after a full minute with a weak cell. `adb emu gsm voice home` restores it |
| `adb emu gsm voice denied` | The network rejects the SIM |
| `adb shell cmd connectivity airplane-mode enable` | Airplane mode. Use `disable` to turn it off |
| `adb reverse tcp:8080 tcp:8080` | Lets a debug build use http://127.0.0.1:8080 |

After `voice off` and `voice denied`, the emulator still lists its own cell. If that cell has a good signal, the app treats both as a rejected SIM and doesn't count the measurement. To test "No signal", repeat `signal-profile 1` about every ten seconds.

## Before a release

So far the app has only run on the Android 16 emulator. These cases have unit tests but haven't been seen on a device: two SIMs, 2G to 4G, non-standalone 5G, Wi-Fi calling, satellite, emergency calls only, and a wrong clock.

Test on phones that are common in the Philippines:

- Globe, Smart and DITO SIMs, and two SIMs at once
- Wi-Fi calling in a place without signal
- removing the SIM during a survey, and an expired SIM
- an hour with the screen off
- non-standalone 5G, comparing the app with the status bar icon, once while streaming video and once while idle

Also check if phones list a 5G cell with `CONNECTION_SECONDARY_SERVING`. If they do, change the app to count only those cells, because they prove a connection. The current check can sometimes count 4G as 5G.

### Signing

`./gradlew assembleRelease` creates `app/build/outputs/apk/release/app-release-unsigned.apk`. Android only accepts updates signed with the same key. If you lose it, you can't update the app anymore, and anyone who steals it can. Keep it outside this folder, with a backup.

Create the key once:

```sh
keytool -genkeypair -keystore ~/mobile-signal-map.jks -alias mobile-signal-map -keyalg RSA -keysize 4096 -validity 10000
```

Sign each release with it:

```sh
BUILD_TOOLS=$ANDROID_HOME/build-tools/36.1.0
APK=app/build/outputs/apk/release
$BUILD_TOOLS/apksigner sign --ks ~/mobile-signal-map.jks --out $APK/mobile-signal-map.apk $APK/app-release-unsigned.apk
$BUILD_TOOLS/apksigner verify --print-certs $APK/mobile-signal-map.apk
```

For Google Play, build a bundle with `./gradlew bundleRelease` and sign it with `jarsigner`. Increase `versionCode` in `app/build.gradle.kts` for every release.
