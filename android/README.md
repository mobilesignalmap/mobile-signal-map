# The Android app

It measures which network works where you go, also where there is none. It keeps the measurements on the phone, shows
them on a small map of hexagons, and sends votes only after its owner has turned sharing on.

It needs Android 11 or newer and a SIM. It uses no Google libraries and has no trackers. What it counts and what it
sends is in [docs/design.md](../docs/design.md).

## Build

You need JDK 21 and the Android SDK with *Platform 36* and *Build Tools 36.1.0*. Android Studio brings all of
it. Set `JAVA_HOME` to the JDK; on a Mac the one in Android Studio is
`/Applications/Android Studio.app/Contents/jbr/Contents/Home`. Set `ANDROID_HOME` to the folder of the SDK, or write
`sdk.dir=/path/to/sdk` into `android/local.properties`.

```sh
cd android
./gradlew assembleDebug
./gradlew test lint
```

The first command of Gradle makes `app/build/outputs/apk/debug/app-debug.apk`. The second runs the tests that need no phone, and the checks of
Android. The other tests need a phone or an emulator, and remove the app from it afterwards: `./gradlew connectedDebugAndroidTest`.

`gradlew` loads Gradle itself and stops if its checksum is not the one in `gradle/wrapper/gradle-wrapper.properties`.

**The website.** The app reads places, and who runs the server, from a Mobile Signal Map website. Its address is
`website` in [`site/config.json`](../site/config.json). It is empty as long as there is no website. The owner of a phone can
change it in the app under *More*. Without it the app measures, but it cannot name places or share.

## Where to find things

Everything is in `app/src/main/kotlin/io/github/mobilesignalmap/`.

| File | Job |
| --- | --- |
| `Signal.kt` | Decides what a SIM has at one moment, or that we cannot be sure. Plain values in, one answer out. Also how long "inside" stays true |
| `Vote.kt`, `Area.kt`, `Rules.kt` | The same rules as `core/`. A test compares them with `spec/vectors.json` |
| `Places.kt` | Finds the barangay of a position, the same way as `site/js/places.js` |
| `Share.kt`, `ShareWorker.kt`, `Web.kt` | What is sent, what is deleted, and when to try again |
| `PhoneReader.kt`, `Survey.kt` | Ask Android, once every ten seconds while a survey runs |
| `Store.kt`, `Settings.kt` | What the phone remembers |
| `*Page.kt`, `Look.kt`, `Words.kt` | The four pages, how they look, and which words go with which answer |
| `Hexagons.kt` | The owner's own list: what the phone measured in each hexagon |

The app looks like the website: `Look.kt` has the colours and sizes of `site/css/tokens.css`, and
`node tools/pictures/brand.js` draws the icons and the marks of the levels for both. The font is the website's too.
Android cannot read `.woff2`, so `res/font/public_sans.ttf` is `site/fonts/public-sans-latin-wght-normal.woff2`,
unpacked with [fontTools](https://github.com/fonttools/fonttools).

The words are in `app/src/main/res/values/strings.xml`.

## Permissions

| Permission | Why |
| --- | --- |
| Precise location | To know where a measurement was. Without it Android also hides the cells and the network code |
| Phone (`READ_PHONE_STATE`) | To see each SIM and its network. The app does not read numbers and cannot call |
| Notifications | To show that a survey is running |
| Foreground service, with location | So that a survey goes on when the screen is off |
| Internet, network state | To load places and to send votes |
| Wake lock, start after boot | From Android's WorkManager library. It keeps votes waiting for a connection, also after a restart. A survey never starts by itself |

The app does not ask for location in the background, so it cannot start a survey without a tap.

## Try it on an emulator

The SIM of the emulator is 310-260. A debug build knows it as the network "Emulator", so every step works. A real
server refuses its votes.

| Command | What it does |
| --- | --- |
| `adb emu geo fix 123.7438 13.1391` | Sets the position, longitude first |
| `adb emu gsm signal-profile 1` | Weak signal. 2 to 4 are good. The emulator also changes it by itself |
| `adb emu gsm voice off` | No signal, after a full minute with a weak cell. `adb emu gsm voice home` brings it back |
| `adb emu gsm voice denied` | The network refuses the SIM |
| `adb shell cmd connectivity airplane-mode enable` | Airplane mode. `disable` ends it |
| `adb reverse tcp:8080 tcp:8080` | A debug build may then use http://127.0.0.1:8080 |

The emulator still lists its own cell after `voice off` and `voice denied`. When that one is good, the app takes both
for a refused SIM, and nothing counts. So for "no signal" repeat `signal-profile 1` about every ten seconds.

So far the app has run only on the Android 16 emulator. That one has a single SIM and only 5G that stands alone, takes the
time of its position from the phone's clock, and cannot show "emergency calls only". So these cases have tests, but no
phone has shown them yet: two SIMs, 2G to 4G, 5G on top of 4G, Wi-Fi calling, satellites, emergency calls only, a wrong
clock.

**Before a release, try it on real phones**: with a Globe, a Smart and a DITO SIM, with two SIMs, with Wi-Fi calling in a
place without signal, with a SIM pulled out during a survey, with an expired SIM, with the screen off for an hour, and
on phones of the makers people here use. For 5G on top of 4G, compare what the app writes with the sign on the screen,
once while a video plays and once while nothing loads. Also look if the phone lists a 5G cell with
`CONNECTION_SECONDARY_SERVING`. If the phones do, count only those cells: that is a connection, and what counts now can
sometimes be 4G alone.

## Sign a release

`./gradlew assembleRelease` makes `app/build/outputs/apk/release/app-release-unsigned.apk`. Android installs only signed
apps, and it accepts an update only with the same key. **Whoever loses the key can never update the app again, and
whoever steals it can.** So make it once, keep it outside this folder, and keep a copy in a second place.

```sh
keytool -genkeypair -keystore ~/mobile-signal-map.jks -alias mobile-signal-map -keyalg RSA -keysize 4096 -validity 10000
```

It asks for a password. Then sign each release with the key:

```sh
BUILD_TOOLS=$ANDROID_HOME/build-tools/36.1.0
APK=app/build/outputs/apk/release
$BUILD_TOOLS/apksigner sign --ks ~/mobile-signal-map.jks --out $APK/mobile-signal-map.apk $APK/app-release-unsigned.apk
$BUILD_TOOLS/apksigner verify --print-certs $APK/mobile-signal-map.apk
```

For Google Play make a bundle with `./gradlew bundleRelease` and sign it with `jarsigner`. Raise `versionCode` in
`app/build.gradle.kts` for every release.
