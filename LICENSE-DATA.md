# Data licenses

The code, texts and logo are under the [MIT License](LICENSE). The data comes from several sources and keeps their licenses. Each folder of the [downloads](docs/data.md) has a `LICENSE`, and each folder in `data/` with its own license has a `LICENSE.txt`.

| Data | Where | License | Conditions |
| --- | --- | --- | --- |
| Estimated 4G signal, from the final export of the Mozilla Location Service (public domain) | `estimate/` and `estimate-world/` in the downloads, `grid.json` and `grid/` in `data/ph/`, `data/world/signal/` | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | None for the estimate. The land outline in `grid/` comes from the Philippine borders below and needs their credit. The town names in `estimate-world/` need GeoNames' credit |
| Older sightings, from the same export | `mozilla-2024/` in the downloads | [Public domain](https://creativecommons.org/publicdomain/mark/1.0/) | None |
| Signal reports, grouped (none yet) | `reports/` in the downloads, `results/` in `data/` and `data/ph/` | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | None |
| Lists of networks, brands and home internet providers | `networks.csv` in the downloads, [`networks/ph.json`](networks/ph.json), [`networks/world.json`](networks/world.json), [`networks/home/`](networks/home), [`tools/more-codes.json`](tools/more-codes.json) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | None |
| Mobile and Wi-Fi speeds, and where mobile data works | `speeds-ookla/` in the downloads, `data/ookla/`, images in [`brand/ookla/`](brand/ookla) | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), Ookla | **Non-commercial use only.** Include the credit from its `LICENSE.txt`, state changes, and share adaptations under the same license |
| 5G detected by phones | `5g-tests/` in the downloads, `tests` in `data/ph/5g/facts.json`, `data/world/5g/` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [RTR-Netztest](https://www.netztest.at/en/interface) | Credit the Austrian Regulatory Authority for Broadcasting and Telecommunications (RTR), state changes |
| Accuracy of the estimate by country | [`networks/world-tested.json`](networks/world-tested.json) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [RTR-Netztest](https://www.netztest.at/en/interface) | Credit RTR as above |
| Validation results | [`proof/numbers.json`](proof/numbers.json) | Totals from RTR-Netztest ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), Arcep and the State of Vermont | Credit the same |
| Towns: names, positions, population, time zones | `towns.csv` and `world-towns.csv` in the downloads, `data/world/towns/`, `data/world/zones.json` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [GeoNames](https://www.geonames.org/) | Credit GeoNames, state changes |
| World land areas | `data/world/land.bin.gz` | [Public domain](https://github.com/nvkelso/natural-earth-vector/blob/v5.1.2/LICENSE.md), Natural Earth | None |
| Philippine places and borders | `boundaries/` in the downloads, `towns.json`, `names.json` and `town/` in `data/ph/`, `server/countries.json` | [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/), and [MIT](LICENSES/philippines-psgc-shapefiles-MIT.txt) for the work of [James Faeldon](https://github.com/faeldon/philippines-psgc-shapefiles) | Credit NAMRIA and PSA, through OCHA. Link the license, state changes, and keep James Faeldon's notice |
| Well-known areas such as BGC | [`tools/areas/`](tools/areas), `data/ph/areas.json` | [ODbL 1.0](https://www.openstreetmap.org/copyright), OpenStreetMap | Credit OpenStreetMap contributors, and keep the license for databases made from it |
| 5G locations published by networks | [`networks/5g/`](networks/5g), `sources` in `data/ph/5g/facts.json` | Not licensed by this project | Ask the network. Each entry has a link |
| Basemap | Loaded from OpenFreeMap, not included | [ODbL](https://www.openstreetmap.org/copyright) | Credit OpenFreeMap, OpenMapTiles and OpenStreetMap |

## Notes

- Outside the Philippines, a tower is only used if Ookla has a speed test in the same square of about 40 km. There are no Ookla figures in the estimate.
- Don't merge the Ookla or OpenStreetMap data into files under another license. Their licenses also apply to data made from them. `tools/release-check.js` checks this for the downloads.
- The Philippine borders are simplified. Four barangays have no published border. Their shapes, and those of the four around them, are estimates by James Faeldon.
- Philippine government works have no copyright, but commercial use requires prior approval by the agency ([Republic Act 8293](https://lawphil.net/statutes/repacts/ra1997/ra_8293_1997.html), section 176.1). This applies to the place names and codes of the Philippine Statistics Authority, and this project can't give that approval.
- The scripts in [`proof/`](proof) download measurements from Arcep (Licence Ouverte 2.0), RTR-Netztest (CC BY 4.0) and the State of Vermont (open data, no sale of copies). These aren't included in the repo.
- Using the data doesn't imply endorsement by this project.

Contributions are accepted under the same terms: MIT for code and texts, CC0 for facts about networks, brands and providers.

## Third-party software and fonts

| Component | Where | License | License text |
| --- | --- | --- | --- |
| [Public Sans](https://github.com/uswds/public-sans) | `site/fonts/`, `tools/pictures/fonts/`, `android/app/src/main/res/font/` | SIL Open Font License 1.1 | `OFL.txt` in the same folder. For the app, `android/app/src/main/assets/licences/public-sans.txt` |
| [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) (`maplibre-gl`) | `vendor/` on the website, installed by `npm ci` | BSD 3-Clause | In `vendor/` |
| [H3](https://github.com/uber/h3-js) (`h3-js`) | `vendor/` on the website, installed by `npm ci` | Apache 2.0 | In `vendor/` |
| [Gradle](https://gradle.org) wrapper | `android/gradlew`, `android/gradlew.bat`, `android/gradle/wrapper/` | Apache 2.0 | `META-INF/LICENSE` in `gradle-wrapper.jar` |
| Land in the README header | `brand/readme-header.webp` | [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/), NAMRIA and PSA, through OCHA | Linked. The rest of the image is MIT |
