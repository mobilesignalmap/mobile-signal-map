# ![Mobile Signal Map](brand/readme-header.webp)

**How good are mobile signal and mobile internet where you live?** Search a town or tap the map: the estimated 4G signal of each network,
the speed that people measured, and where phones showed 5G. Around the world, and in every barangay of the Philippines.

### [Open the map](https://mobilesignalmap.github.io/mobile-signal-map/)

Free, no account, no cookies. Or go straight [to the Philippines](https://mobilesignalmap.github.io/mobile-signal-map/ph.html),
[to the tables](https://github.com/mobilesignalmap/mobile-signal-map/releases/tag/tables-2026-12) or [to how often it is wrong](#what-you-can-trust-and-what-not).

[![Tests](https://github.com/mobilesignalmap/mobile-signal-map/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/mobilesignalmap/mobile-signal-map/actions/workflows/test.yml)
[![Code: MIT](https://img.shields.io/badge/code-MIT-17212a)](LICENSE)
[![Speeds: July to September 2026](https://img.shields.io/badge/speeds-July_to_September_2026-1b63ae)](#where-it-comes-from)
[![Masts: until March 2024](https://img.shields.io/badge/masts-until_March_2024-1d7f5c)](#what-it-cannot-do)

<a href="https://mobilesignalmap.github.io/mobile-signal-map/"><picture>
  <source media="(prefers-reduced-motion: reduce) and (max-width: 600px)" srcset="brand/ookla/readme-tour-phone-still.webp">
  <source media="(prefers-reduced-motion: reduce)" srcset="brand/ookla/readme-tour-still.webp">
  <source media="(max-width: 600px)" srcset="brand/ookla/readme-tour-phone.webp">
  <img src="brand/ookla/readme-tour.webp" width="100%" alt="The map at work. Somebody types Berlin: the map goes there, and the panel says good signal likely for O2, Telekom and Vodafone, and a measured mobile speed. Telekom alone then shows its estimated 4G signal around the city in two greens. Then Sambag I, a barangay in Cebu City: a mast of DITO was recorded near here, Globe and Smart have good signal likely, and mobile internet had 110 Mbps, in 974 tests">
</picture></a>

<sub>Speeds: Speedtest® by Ookla®, July to September 2026. This picture: [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/),
[full credit](brand/ookla/CREDIT.txt). Streets: OpenFreeMap © OpenMapTiles, data from [OpenStreetMap](https://www.openstreetmap.org/copyright). Towns: GeoNames.
Shape of the Philippines, here and at the top: NAMRIA and PSA, through OCHA, [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/).</sub>

## What you see for a place

- **4G signal, estimated** for each network, from the masts that volunteers' phones recorded until March 2024.
- **Mobile speed, measured** in the area that the map marks, all networks together. The Wi-Fi speed is below it.
- **5G**, where a phone showed it in a speed test, with the network and the month.

The project comes from the Philippines, so it knows more there: the borders of all 42,010 barangays, the smallest parts of a town, what the
networks themselves say about 5G, the companies for home internet, and the name on your SIM (TNT leads to Smart).

## What the map knows today

| | Philippines: 42,010 barangays | Other countries: 168,028 towns |
| --- | --- | --- |
| Estimated 4G signal of at least one network | 16,526 (39%) | 111,376 (66%) |
| A measured mobile speed of its own | 11,514 (27%) | 104,885 (62%) |
| A phone showed 5G there | 64 | 21,048 (13%) |

Those 39% of the barangays have 62% of the people. **The records of the masts are old:** they end in March 2024, and 46% of the masts of Globe and
Smart, and 37% of those in other countries, were last heard before 2020.

## What you can trust, and what not

- **We tested the estimate and say how often it is wrong.** In 157 places in the Philippines phones had measured the signal where the
  map says "Good signal likely". It was strong or good in 67% of them: 2 out of 3.
- **It was tested around the world too.** In the 34 countries with enough tests, "Good signal likely" was right in 56% to 94% of the
  places, and in half of these countries in 76% or more. The map says the number of your country, or that too few phones tested it there.
- **What does 76% have to beat?** If the map said "good" everywhere, it would be right 12.5 points less often. Most of that comes from
  being near any mast. Knowing which network it belongs to adds only 1.5 points.
- **It does not compare networks.** Where two networks were tested in one place and our words for them differed, the better word belonged
  to the stronger signal in only 55% of the cases. A coin has 50%.
- **Grey means that we do not know.** It never means that there is no signal. And we never fill a gap in one kind of data with another.
- **It does not follow you.** Your exact position stays on your phone. [What we and others can see](docs/privacy.md) is written down.

[How we know what we say](docs/method.md) has every number, and [`proof/`](proof) has the tests behind them.

## What it cannot do

- **Say what your phone gets at your table.** The estimate knows only how near a recorded mast is. It knows no hills and no walls.
- **Show networks everywhere.** We leave them out where a war is fought or masts are targets, and in Russia, Belarus, Iran, Cuba and North
  Korea, from where Ookla gives out no speed tests. Both are [our own rules](docs/design.md#the-rest-of-the-world), and open to argument.
- **Know all 5G.** Abroad we know it only from the users of one app, and outside of Europe there are few. A big city can have 5G without our knowing.

Other maps know other things: [how this one compares with nPerf, CellMapper and OpenCelliD](docs/data.md#other-maps-and-newer-records).

## Use the data

**[Download the tables](https://github.com/mobilesignalmap/mobile-signal-map/releases/tag/tables-2026-12)**: estimated signal, measured speeds
and 5G, for every barangay and for the towns of the world. [docs/data.md](docs/data.md) says what is in each, with examples, and what it cannot tell you.
The estimate and our own lists are free for everything. **The speeds come from Ookla and may not be used to make money.**

## Run it

You need [Node](https://nodejs.org) 22.13 or newer. In a copy of this repository:

```sh
npm ci
npm run get-data
npm start
```

`get-data` downloads about 96 MB and checks it (`npm run get-data -- ph` gets the Philippines alone, 21 MB). Then open http://127.0.0.1:8137.
You can also put [a map of your own](docs/launch.md) online, for nothing. The parts are plain JavaScript without a bundler, and
[docs/design.md](docs/design.md) says how they fit together.

## Help

Most of it needs no code. [CONTRIBUTING.md](CONTRIBUTING.md) has the rest, and [good first issues](../../labels/good%20first%20issue) are small and explained.

- **A network in your country has a new name, is missing, or has closed?** That is [one line in a list](docs/add-a-country.md#a-network-is-wrong).
- **Is the map wrong about a place you know?** [Tell us where](../../issues/new?template=wrong-result.yml). The name of the town is enough.
- **A question or an idea?** [Discussions](../../discussions).

There is also [an Android app](android/README.md) that measures signal where you go, and [a server](server/README.md) for reports. Neither is in
use: the app has run only on an emulator and is in no store, and nobody takes reports.

## Where it comes from

Masts: [Mozilla Location Service](https://archive.org/details/MLS_Full_Cell_Export_Final), public domain. Speeds:
[Speedtest by Ookla](https://github.com/teamookla/ookla-open-data), CC BY-NC-SA 4.0. 5G, and the tests of our estimate:
[RTR-Netztest](https://www.netztest.at/en/interface), CC BY 4.0. Towns: [GeoNames](https://www.geonames.org), CC BY 4.0. Streets:
[OpenStreetMap](https://www.openstreetmap.org/copyright), ODbL, through [OpenFreeMap](https://openfreemap.org). Barangays:
[NAMRIA and PSA, through OCHA](https://data.humdata.org/dataset/cod-ab-phl), CC BY 3.0 IGO, matched to their codes by
[James Faeldon](https://github.com/faeldon/philippines-psgc-shapefiles), MIT.

Our code, our words and the logo are under the [MIT licence](LICENSE), and [LICENSE-DATA.md](LICENSE-DATA.md) has every part of the data.
Mobile Signal Map is independent. It is not connected with any network, nor with Ookla, RTR or Mozilla, and none of them has approved it.
