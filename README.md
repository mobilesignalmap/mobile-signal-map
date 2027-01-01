# ![Mobile Signal Map](brand/readme-header.webp)

A free, open source map of 4G signal, mobile internet speeds and 5G around the world, with barangay-level detail for the Philippines.

**[Open the map](https://mobilesignalmap.github.io/mobile-signal-map/)** &nbsp;·&nbsp; [Philippines](https://mobilesignalmap.github.io/mobile-signal-map/ph.html) &nbsp;·&nbsp; [Download the data](https://github.com/mobilesignalmap/mobile-signal-map/releases/tag/tables-2026-12)

[![Tests](https://github.com/mobilesignalmap/mobile-signal-map/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/mobilesignalmap/mobile-signal-map/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-17212a)](LICENSE)

<a href="https://mobilesignalmap.github.io/mobile-signal-map/"><picture>
  <source media="(prefers-reduced-motion: reduce) and (max-width: 600px)" srcset="brand/ookla/readme-tour-phone-still.webp">
  <source media="(prefers-reduced-motion: reduce)" srcset="brand/ookla/readme-tour-still.webp">
  <source media="(max-width: 600px)" srcset="brand/ookla/readme-tour-phone.webp">
  <img src="brand/ookla/readme-tour.webp" width="100%" alt="Demo: searching for Berlin, switching to the Telekom signal layer, then opening a barangay in Cebu City">
</picture></a>

<sub>Speedtest® by Ookla®, July to September 2026, [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) ([credits](brand/ookla/CREDIT.txt)). Basemap: OpenFreeMap, © OpenMapTiles, data from [OpenStreetMap](https://www.openstreetmap.org/copyright).</sub>

## Features

- Estimated 4G signal per network, based on crowdsourced cell tower data
- Average mobile and Wi-Fi speeds from Ookla's open data
- Places where 5G was detected in speed tests, with the network and date
- Search by city, region, country or barangay, including local-language names
- Works offline for places you've already opened
- No account, cookies, ads or tracking

The Philippine map also includes the borders of all 42,010 barangays, home internet providers by area, published 5G locations, and sub-brands such as TNT, TM and GOMO.

## Coverage

| | Philippines | Other countries |
| --- | --- | --- |
| Places | 42,010 barangays | 168,028 towns |
| With a 4G estimate | 16,526 (39%) | 111,376 (66%) |
| With local mobile speeds | 11,514 (27%) | 104,885 (62%) |
| With 5G detected | 64 | 21,048 (13%) |

The barangays with a 4G estimate are home to 62% of the population.

## Accuracy

The 4G layer is estimated from the distance to the nearest known cell tower. Compared with real phone measurements from [RTR-Netztest](https://www.netztest.at/en/interface), "Good signal likely" was correct:

- **Philippines:** 67% of the time (157 locations)
- **Other countries:** 56% to 94% of the time, with a median of 76% (34 countries)

That's 12.5 points better than assuming good signal everywhere. The full results are in [docs/method.md](docs/method.md), and the scripts are in [`proof/`](proof).

### Limitations

- The tower data ends in March 2024, and a lot of it is older. 46% of Globe and Smart towers and 37% of towers elsewhere were last seen before 2020.
- Terrain, buildings and network congestion aren't taken into account.
- It can't tell you which network is better. Where two networks were measured in the same place, the one rated higher had the stronger signal only 55% of the time.
- 5G data is limited outside Europe.
- Networks aren't shown in conflict zones, Russia, Belarus, Iran, Cuba or North Korea. [Why](docs/design.md#the-rest-of-the-world)

## Data

Everything is available as CSV files on the [releases page](https://github.com/mobilesignalmap/mobile-signal-map/releases/tag/tables-2026-12). See [docs/data.md](docs/data.md) for the columns and some example queries.

The signal estimates and network lists are CC0. The speed data comes from Ookla and is for non-commercial use only.

## Running locally

You'll need [Node.js](https://nodejs.org) 22.13 or newer.

```sh
git clone https://github.com/mobilesignalmap/mobile-signal-map.git
cd mobile-signal-map
npm ci
npm run get-data
npm start
```

Then open http://127.0.0.1:8137. The data is about 96 MB. To get the Philippines only (21 MB), use `npm run get-data -- ph`.

The site is static and written in plain JavaScript with [MapLibre GL JS](https://maplibre.org), with no framework or bundler. [docs/design.md](docs/design.md) covers the architecture, and [docs/launch.md](docs/launch.md) explains how to host your own copy.

## Contributing

Issues and pull requests are welcome. Some easy ways to help:

- Pick up a [good first issue](../../labels/good%20first%20issue). Several don't need any code.
- Fix a network that's missing or has the wrong name. It's [one line in a JSON file](docs/add-a-country.md#a-network-is-wrong).
- [Report a place](../../issues/new?template=wrong-result.yml) where the map is wrong.

See [CONTRIBUTING.md](CONTRIBUTING.md) for details, or ask in [Discussions](../../discussions).

The repo also contains an [Android app](android/README.md) and a [server](server/README.md) for collecting signal reports. Both are experimental and not in use yet.

## Credits

| Data | Source | License |
| --- | --- | --- |
| Cell towers | [Mozilla Location Service](https://archive.org/details/MLS_Full_Cell_Export_Final) | Public domain |
| Speeds | [Speedtest by Ookla](https://github.com/teamookla/ookla-open-data) | CC BY-NC-SA 4.0 |
| 5G and phone measurements | [RTR-Netztest](https://www.netztest.at/en/interface) | CC BY 4.0 |
| Towns | [GeoNames](https://www.geonames.org) | CC BY 4.0 |
| Basemap | [OpenStreetMap](https://www.openstreetmap.org/copyright) via [OpenFreeMap](https://openfreemap.org) | ODbL |
| Barangay borders | [NAMRIA and PSA via OCHA](https://data.humdata.org/dataset/cod-ab-phl) | CC BY 3.0 IGO |
| Barangay codes | [James Faeldon](https://github.com/faeldon/philippines-psgc-shapefiles) | MIT |

## License

The code is released under the [MIT License](LICENSE). Data licenses are listed in [LICENSE-DATA.md](LICENSE-DATA.md).

This project isn't affiliated with any mobile network, Ookla, RTR or Mozilla.
