# Who may use the data, and how

Our code, our words and the logo are under the [MIT licence](LICENSE). A few files [are not ours and not
data](#not-ours-and-not-data). The data comes from several places, and each keeps its own licence. That is why the
[downloads](docs/data.md) have one folder for each, and why `data/` has a `LICENSE.txt` in each folder with a licence of its own.

| Data | Where | Licence | What you must do |
| --- | --- | --- | --- |
| Estimated 4G signal, from the final export of the Mozilla Location Service, March 2024 | `estimate/` in the downloads, `grid.json` and `grid/` in `data/ph/` | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The export itself is in the public domain | Nothing. Only the edge of the land in `grid/` comes from the borders below and needs their credit |
| Older sightings, from the same export | `mozilla-2024/` in the downloads | [Public domain](https://creativecommons.org/publicdomain/mark/1.0/) | Nothing |
| What people and phones reported, grouped | `reports/` in the downloads, `results/` in `data/` and `data/ph/` | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Nothing |
| The same estimate for the rest of the world | `estimate-world/` in the downloads, `data/world/signal/` | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Nothing for the estimate. Whether a mast counts also depends on a yes or no: is there any test of Ookla in the same square of about 40 km? No number of Ookla is in it. In the downloads the names and positions of the towns stand beside it, and need the credit of the next line |
| Names, positions, people and time zones of the towns of the world | `towns.csv` and `world-towns.csv` in the downloads, `data/world/towns/`, `data/world/zones.json` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [GeoNames](https://www.geonames.org/) | Credit GeoNames, and say if you changed something |
| The land of the world | `data/world/land.bin.gz` | [Public domain](https://github.com/nvkelso/natural-earth-vector/blob/v5.1.2/LICENSE.md), Natural Earth | Nothing |
| Our own lists of networks, brands and home internet companies, with a source for each | `networks.csv` in the downloads, [`networks/ph.json`](networks/ph.json), [`networks/world.json`](networks/world.json), [`networks/home/`](networks/home) and [`tools/more-codes.json`](tools/more-codes.json) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Nothing |
| Measured speeds, and where mobile internet works | `speeds-ookla/` in the downloads, `data/ookla/`, and the pictures in [`brand/ookla/`](brand/ookla) | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), Ookla | Give the credit in its `LICENSE.txt`. **Do not use it to make money.** What you make from it needs the same licence |
| Where phones showed 5G | `5g-tests/` in the downloads, `tests` in `data/ph/5g/facts.json`, `data/world/5g/` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [RTR-Netztest](https://www.netztest.at/en/interface) | Credit the Austrian Regulatory Authority for Broadcasting and Telecommunications (RTR) |
| How often our estimate was right in each country | [`networks/world-tested.json`](networks/world-tested.json) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), from the tests of [RTR-Netztest](https://www.netztest.at/en/interface) | Credit the same |
| The numbers that we quote about our mistakes | [`proof/numbers.json`](proof/numbers.json) | Sums from the tests of [RTR-Netztest](https://www.netztest.at/en/interface) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), of Arcep and of the State of Vermont | Credit the same |
| What networks say about 5G | [`networks/5g/`](networks/5g) and `sources` in `data/ph/5g/facts.json`, not in the downloads | Theirs, and not ours to license | Ask them. Each entry has its link |
| Philippine places and their borders | `boundaries/` in the downloads, `towns.json`, `names.json` and `town/` in `data/ph/`, `server/countries.json` | [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/), and [MIT](LICENSES/philippines-psgc-shapefiles-MIT.txt) for the work of [James Faeldon](https://github.com/faeldon/philippines-psgc-shapefiles), who matched them to the official codes and drew some of the borders | Credit NAMRIA and PSA, through OCHA. Link the licence. Say if you changed something. Keep James Faeldon's notice |
| Well-known areas, such as BGC | [`tools/areas/`](tools/areas) and `data/ph/areas.json`, not in the downloads | [ODbL 1.0](https://www.openstreetmap.org/copyright), OpenStreetMap | Credit OpenStreetMap contributors, and keep the licence for what you make from the list |
| Streets and names on the map | not in our files. OpenFreeMap sends them to the browser | [ODbL](https://www.openstreetmap.org/copyright) | Credit OpenFreeMap, OpenMapTiles and OpenStreetMap |

A few things that are easy to miss:

- **Credit is welcome, also where it is not a duty.** For example: "Mobile Signal Map, December 2026". Using the data does
  not mean that we endorse you or what you say.
- **Government works.** Philippine law gives no copyright to works of the government, but asks for approval before
  somebody uses them to make money ([Republic Act 8293](https://lawphil.net/statutes/repacts/ra1997/ra_8293_1997.html),
  section 176.1). The place codes and names come from the Philippine Statistics Authority. We cannot give that approval
  for them.
- **We changed the borders.** They are simplified for the web. Four barangays have no published border. Their shapes, and
  those of the four around them, are guesses by James Faeldon.
- **The parts must not be mixed.** The licences of Ookla's speeds and of OpenStreetMap reach over to whatever they are
  joined with. So please do not put any of them into a file under another licence. `tools/release-check.js` looks for that
  in our own downloads. We take one thing from Ookla for our estimate of the rest of the world: the yes or no in its line above.
- **What the tests in [`proof/`](proof) read is not in this repository.** They download the measurements of Arcep, the
  French regulator (Licence Ouverte 2.0), the tests of RTR-Netztest (CC BY 4.0) and a drive test of the state of Vermont (open
  data, only selling copies is forbidden). Only sums come out of them.

What you add to this repository comes under the same licences: code and words under MIT, facts about networks, brands and
companies under CC0.

## Not ours, and not data

You may use all of these, also in something that makes money. Keep the licence with them, and for the picture the credit.

| What | Where | Licence | Where its text is |
| --- | --- | --- | --- |
| The font [Public Sans](https://github.com/uswds/public-sans) | `site/fonts/`, `tools/pictures/fonts/`, `android/app/src/main/res/font/` | SIL Open Font License 1.1 | `OFL.txt` beside it. For the app `android/app/src/main/assets/licences/public-sans.txt` |
| The libraries [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) (`maplibre-gl`) and [H3](https://github.com/uber/h3-js) (`h3-js`) | `vendor/` on the website. They are not in this repository: `npm ci` gets them | BSD 3-Clause, and Apache 2.0 | Beside them in `vendor/` |
| The [Gradle](https://gradle.org) wrapper, which builds the app | `android/gradlew`, `android/gradlew.bat`, `android/gradle/wrapper/` | Apache 2.0 | In `gradle-wrapper.jar`, as `META-INF/LICENSE` |
| The land in the picture at the top of the README | `brand/readme-header.webp` | [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/), NAMRIA and PSA, through OCHA | Behind the link. The rest of the picture is ours |
