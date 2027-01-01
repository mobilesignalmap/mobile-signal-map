# How to help

Are you looking for something to begin with? [Good first issues](../../labels/good%20first%20issue) are small, name the file, and say how to see that it
is done. Those with the label [no code needed](../../labels/no%20code%20needed) take a browser or a phone.

## Without code

### Correct a network of your country

Networks close, join and change their names. Each one is a line in a list, and you can correct it in the browser:
[docs/add-a-country.md](docs/add-a-country.md#a-network-is-wrong) shows how, and what else helps a country.

### Say what is wrong

There is a form for [a network](../../issues/new?template=wrong-network.yml), one for
[what the map says at a place](../../issues/new?template=wrong-result.yml), one for
[a barangay or town in the Philippines](../../issues/new?template=wrong-place.yml), and one for
[a page that does not work](../../issues/new?template=page-broken.yml) on your phone or computer. For anything else, open an empty issue.
Issues are public, so please leave out phone numbers, home addresses and names.

### Make a sentence clearer

All words of the website are in [`site/i18n/en.json`](site/i18n/en.json), and those of the app in `android/app/src/main/res/values/strings.xml`.
Is one hard to understand? Change the text on the right side of its line. Leave the words in `{curly brackets}` as they are: the website puts a
number or a name there. Write the way you would explain it to a neighbour, and do not let a sentence promise more than it did.

### Ask

Questions and ideas have a place of their own: [Discussions](../../discussions). You need no plan and no finished thought.

## With code

You need [Node](https://nodejs.org) 22.13 or newer. Run `npm ci` once.

| What | How |
| --- | --- |
| The tests | `npm test`. Run `npm ci --prefix server` once before, with Node 22.19 or newer, and it also tests the server the way Cloudflare runs it. Some tests need Google Chrome or Chromium, [DuckDB](https://duckdb.org/install) 2.0 or newer, or the finished data. Without them they are skipped, and say so. When `networks/world.json` is newer than the data, three tests of "the finished world" fail: `NEWER_LIST=yes npm test` skips them. If Chrome is not in its usual place, write its path into `CHROME_PATH` |
| The website | `npm run get-data` once, for the ready-made data. Then `npm start` builds the website and shows it at http://127.0.0.1:8137, as it will be online. After a change, load the page twice: first the browser shows what it has kept |
| The report form | `npm start -- reports` shows the website with the form, and a small server that keeps your reports in memory. `npm start -- http://127.0.0.1:8080` uses a real one: its `ORIGINS` must name the website |
| Made-up answers | `node tools/pretend.js` before that. They are marked on the page. To get rid of them, run `npm run get-data` again |
| Pictures of the website | `node tools/pictures/shots.js` puts them into `build/shots`. `tools/pictures/brand.js` draws the logo, the icons and the marks, `tools/pictures/share.js` the pictures for Facebook and GitHub, and `tools/pictures/tour.js` the moving one in the README |
| The server | `node server/node.js`. [server/README.md](server/README.md) has the settings |
| The Android app | `cd android && ./gradlew test assembleDebug`. You need a JDK 21 and the Android SDK; Android Studio brings both. Set `JAVA_HOME` and `ANDROID_HOME` first: see [android/README.md](android/README.md#build) |
| The data | [docs/data.md](docs/data.md#make-the-files-yourself) |

### Before you change something

- [docs/design.md](docs/design.md) is the contract between the parts. If your change needs another contract, change that
  page in the same pull request and say why.
- **A rule that can change an answer** is in five places: `core/`, the Android app, `spec/vectors.json` (made by
  `npm run vectors`), `METHOD` in `core/rules.js`, and the examples in `docs/method.md`. The tests compare
  them, but only you can know that `METHOD` has to go up.
- **A fact needs a link** to a page where everybody can read it. If you are not sure of it, say so.
- **A bug gets a test** that fails without your fix.
- Few files, few dependencies, short comments that say why.
- Words for visitors are short and plain. Write "phones reported", not "covered". Do not call a network the best or the
  worst, or a place a dead zone. [brand/brand.md](brand/brand.md#how-we-speak) has more, with examples.

### What we will not take

- Rankings of networks, their logos or their colours.
- Accounts, trackers, or anything that sends an exact position.
- Data that we may not give away, or files that mix data under different licences. [LICENSE-DATA.md](LICENSE-DATA.md)
  shows how we keep them apart.

### After you have sent it

GitHub runs the tests of the website and of the app on it. For your first one a maintainer has to start them. A red cross is no judgement: open it, and
the last lines say what is wrong. A change to a list, such as `networks/world.json`, is on the map when we make its data again, and not at once.

We follow a [code of conduct](CODE_OF_CONDUCT.md). Problems with security or privacy
[go another way](SECURITY.md).
