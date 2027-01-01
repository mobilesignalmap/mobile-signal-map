# Data

The tables are CSV files on the [releases page](https://github.com/mobilesignalmap/mobile-signal-map/releases/tag/tables-2026-12), in zip files grouped by license. Each one has a `README.md` that describes the columns, a `LICENSE` and a `SHA256SUMS`.

![World map of average mobile speeds, darker is faster](../brand/ookla/world-with-key.webp)

<sub>Mobile speeds from the same source as `speeds-ookla/`. Speedtest® by Ookla®, July to September 2026, [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) ([credits](../brand/ookla/CREDIT.txt)). Land: Natural Earth.</sub>

## Files

The Philippines has tables by barangay. All other countries have tables by town, with values for the center of the town. A town is a place in [GeoNames](https://www.geonames.org) with at least 1,000 people, or a seat of government.

| File | One row per | Rows | License |
| --- | --- | --- | --- |
| `estimate/barangays.csv` | Barangay and network, with the 4G estimate | 126,030 | CC0 |
| `estimate/hexagons.csv` | Hexagon of about 0.7 km² and network, if there's an estimate | 87,125 | CC0 |
| `estimate-world/towns.csv` | Town and network, with the 4G estimate | about 420,000 | CC0, towns CC BY 4.0 |
| `estimate-world/networks.csv` | Network outside the Philippines, with its codes | about 500 | CC0 |
| `speeds-ookla/speeds.csv` | Barangay, city or town, for mobile or Wi-Fi | 38,721 | CC BY-NC-SA 4.0 |
| `speeds-ookla/world-towns.csv` | Town, for mobile or Wi-Fi | about 230,000 | CC BY-NC-SA 4.0 |
| `5g-tests/5g-tests.csv` | Barangay and network where a phone showed 5G | 70 | CC BY 4.0 |
| `5g-tests/world-towns.csv` | Town and network where a phone showed 5G since January 2025 | about 35,000 | CC BY 4.0 |
| `mozilla-2024/older-sightings.csv` | Hexagon of about 5 km² and network recorded by volunteers | about 2.7 million | Public domain |
| `boundaries/places.csv` | City, town or barangay | 43,652 | CC BY 3.0 IGO, MIT |
| `boundaries/barangays.geojson` | Barangay, with its simplified shape | 42,010 | CC BY 3.0 IGO, MIT |

The speeds are for non-commercial use only. Published 5G locations are on the website but not in the downloads, because that data belongs to the networks.

## Columns

Tables by barangay:

| Column | Description |
| --- | --- |
| `area` | `ph:` and the 10-digit PSGC code (third quarter of 2026), or `h8:` and an [H3](https://h3geo.org) cell. Codes that end in `000` are cities and towns |
| `network` | Network ID such as `globe`. `unknown` in `5g-tests.csv` if the phone didn't report it |
| `answer` | `good` is "Good signal likely", `4g` is "4G likely", `mast` is "Tower nearby", and `unknown` is "Not enough data" |
| `internet` | `mobile` or `wifi` |
| `download_mbps`, `upload_mbps`, `delay_ms` | Averages of all tests. Speeds have two significant digits |
| `tests` | Number of tests in all squares of about 600 m that touch the place |
| `effective_phones` | [Effective sample size](method.md#speeds), at least 5 |
| `newest_month` | Month of the newest test that showed 5G |

Tables by town:

| Column | Description |
| --- | --- |
| `country`, `region`, `town` | ISO 3166-1 code and names. Country and region are empty in [disputed areas](design.md#country-names-and-disputed-areas) |
| `geonames_id` | Key for joining the tables, since many towns share a name |
| `latitude`, `longitude`, `people` | Center and population from GeoNames. `0` if the population isn't known |
| `network`, `answer` | As above, with the network IDs of `networks.csv` |
| `internet`, `download_mbps`, `upload_mbps`, `tests`, `effective_phones` | As above, for the smallest square around the center with at least 10 devices, or else 5 |
| `wide_km` | Width of that square, about 1 to 11 km |
| `newest_month` | Month of the newest test that showed 5G in the town or within 5 km of its center |

Other tables:

| File | Columns |
| --- | --- |
| `networks.csv` | `network`, `countries`, `name`, `codes` (MCC-MNC without leading zeros), `source` for the name, and `checked`, the date it was read |
| `older-sightings.csv` | `cell` (H3, resolution 7), `network`, and the last year it was recorded with 4G (`newest_4g`) and 2G (`newest_2g`) |
| `places.csv` | `area`, `kind` (`town` or `barangay`), `name`, `town`, `province`, `population` (2024 census), `longitude`, `latitude`, and `approximate` if the shape is a guess |

`NA` in `country` is Namibia. Use `na.strings = ""` in R and `keep_default_na=False` in pandas to keep it from being read as missing.

## Example queries

[DuckDB](https://duckdb.org) can query the CSV files directly. Run it in the folder with the unzipped downloads.

### Largest towns in Kenya

```sql
select town, region, download_mbps, tests, effective_phones, wide_km
from 'speeds-ookla/world-towns.csv'
where country = 'KE' and internet = 'mobile' and effective_phones >= 20
order by people desc limit 5;
```

| town | region | download_mbps | tests | effective_phones | wide_km |
| --- | --- | --- | --- | --- | --- |
| Nairobi | Nairobi County | 67.0 | 197 | 120 | 1.2 |
| Mombasa | Mombasa County | 51.0 | 144 | 67 | 1.2 |
| Nakuru | Nakuru County | 120.0 | 87 | 39 | 2.4 |
| Eldoret | Uasin Gishu County | 75.0 | 99 | 40 | 1.2 |
| Naivasha | Nakuru County | 39.0 | 52 | 21 | 2.4 |

These are averages for one square in the center of each town, for all networks together. They don't rank whole cities. Only 178 of the 334 towns in Kenya have a mobile speed.

### Slowest barangays in Bohol

```sql
select t.name as town, p.name as barangay, s.download_mbps, s.tests, s.effective_phones
from 'speeds-ookla/speeds.csv' s
join 'boundaries/places.csv' p using (area)
join 'boundaries/places.csv' t on t.area = p.town
where p.province = 'Bohol' and s.internet = 'mobile' and s.effective_phones >= 20
order by s.download_mbps limit 5;
```

| town | barangay | download_mbps | tests | effective_phones |
| --- | --- | --- | --- | --- |
| Panglao | Poblacion | 30.0 | 53 | 20 |
| Tubigon | Pooc Oriental | 53.0 | 36 | 20 |
| Trinidad | Poblacion | 56.0 | 146 | 21 |
| City of Tagbilaran | Tiptip | 65.0 | 43 | 21 |
| Ubay | Bood | 80.0 | 190 | 26 |

Only 120 of the 1,109 barangays in Bohol have a mobile speed. At 20 to 29 devices, the median square changes by a factor of 1.24 from one quarter to the next, so 53 and 56 Mbps are effectively the same. The result contains Ookla data and is under CC BY-NC-SA 4.0 as a whole.

## Limitations

- Missing rows and `unknown` mean there isn't enough data. They don't mean there's no signal or no 5G.
- The estimate isn't a measurement. Its [accuracy](method.md#validation) varies by country and network, and [`networks/world-tested.json`](../networks/world-tested.json) has the rate for each country.
- The estimate can't be used to [compare networks](method.md#comparing-networks), and neither can row counts. They reflect which towers volunteers recorded until March 2024. The data has 815 DITO towers, while DITO had 7,347 in June 2026 according to [The Philippine Star](https://www.philstar.com/headlines/2026/06/15/2535195/dito-targets-p27-billion-revenue-users-breach-20-million-mark).
- Speeds are for all networks or providers together. They come from people who chose to run a test, so they aren't a random sample.
- Don't add up `tests`. A square on a border counts for both barangays, and nearby towns can share the same square.
- There are [no networks](design.md#countries-without-networks) in countries with an armed conflict or attacks on cell towers, or where Ookla doesn't publish speed data. There are no speeds from Russia, Belarus, Iran, Cuba, Syria, North Korea and some other regions.

[nPerf](https://www.nperf.com/en/map/PH/-/-/signal), [CellMapper](https://www.cellmapper.net) and [OpenCelliD](https://opencellid.org) have newer data from their own users. OpenCelliD can be downloaded under CC BY-SA 4.0. No newer worldwide tower dataset in the public domain was found.

## Attribution

| Data | Credit |
| --- | --- |
| `estimate/`, `mozilla-2024/` | Not required. "Mobile Signal Map, December 2026" is appreciated |
| `estimate-world/` | GeoNames, CC BY 4.0, for the towns |
| `speeds-ookla/` | The full text after "Credit:" in its `LICENSE`. Also the borders (see `boundaries/`) for the Philippines, and GeoNames, CC BY 4.0, for other towns |
| `5g-tests/` | RTR-Netztest, Austrian Regulatory Authority for Broadcasting and Telecommunications (RTR), CC BY 4.0. Also GeoNames, CC BY 4.0, for `world-towns.csv` |
| `boundaries/` | NAMRIA and PSA, through OCHA, CC BY 3.0 IGO. Matched to the PSGC by James Faeldon |

Except for CC0 and public domain data, also state what you changed. [LICENSE-DATA.md](../LICENSE-DATA.md) has the full list of licenses. To cite the project in a paper, use [`CITATION.cff`](../CITATION.cff).

## Website files

The website loads smaller files from `data/`, described in [design.md](design.md#file-formats). You can use them from your own programs. Please cache them, since most only change a few times a year.

## Building the data

You only need this to change how the data is made. For local development, `npm run get-data` downloads the finished files, about 96 MB. `npm run get-data -- ph` gets the Philippines only (21 MB), and `npm run get-data -- world` the rest. Interrupted downloads resume.

Building requires [DuckDB](https://duckdb.org/install) 2.0 or newer, `unzip` and 5 GB of disk space. The first run downloads 2.9 GB to `build/sources` and reads another 4 GB, most of which isn't kept. After that, it takes a few minutes.

```sh
npm ci
npm run data
npm run data:world
```

`npm run data` runs these in order. Each can also be run on its own.

| Tool | Output |
| --- | --- |
| `tools/places.js` | Barangays, towns, borders and well-known areas |
| `tools/masts.js` | Tower positions |
| `tools/estimate.js` | 4G estimate |
| `tools/works.js` | Mobile data works here |
| `tools/speeds.js` | Mobile and Wi-Fi speeds |
| `tools/fiveg.js` | 5G |
| `tools/sightings.js` | Older sightings, for the downloads |

`npm run data:world` runs the tools in [`tools/world/`](../tools/world). `node tools/release.js` then makes the downloads in `build/release`, which needs both parts.

Sources are listed in [`tools/sources.json`](../tools/sources.json) with their checksums. If you already have one of the files, put it in `build/sources`. The RTR-Netztest tables and the 5G pages of DITO and TM change over time and have no checksum. If the number of names on one of those pages changes, `tools/fiveg.js` stops, because the page has to be checked again.

## For maintainers

### Updating the data

After rebuilding, run `npm test`. It names every number in the docs and on the website that's out of date. Then pack the data, commit `tools/base-data.sha256` and replace the archives:

```sh
node tools/pack-data.js
gh release upload base-data data-ph.tar.gz data-world.tar.gz --clobber
```

Changes to `networks/ph.json` and `networks/home/` don't need a rebuild. [launch.md](launch.md) has the commands for a first release and for publishing the tables. Keep a copy of the tables in an archive such as [Zenodo](https://zenodo.org).

### New Ookla quarter

In `tools/sources.json`, move the five Ookla entries forward by one quarter, with new URLs and checksums. The `versionId` in the URL is the `x-amz-version-id` header from `curl -I`. Update the months in `tools/lib/ookla.js`, then run `tools/works.js`, `tools/speeds.js`, `npm run data:world`, `proof/speeds.js` and `tools/pictures/share.js`.

### New 5G tests

Set `last` for `netztest` in `tools/sources.json` to the last complete month, then run `tools/fiveg.js` and `npm run data:world`.

### Networks outside the Philippines

The list is [`networks/world.json`](../networks/world.json). After a change, run `node --test test/world/networks.test.js` and `npm run data:world`. To remove all networks of a country, move it to `leftOut` and delete its entries. Then update the data as above, publish new tables and delete the old release.

### Published 5G locations

The sources are in [`networks/5g/ph.json`](../networks/5g/ph.json). Only add news articles you've read. To withdraw a source, delete its entry, run `tools/fiveg.js` and update the tests that name it.

### Well-known areas

Areas such as BGC are in [`tools/areas/ph.json`](../tools/areas/ph.json). `osm` is the OpenStreetMap element and `box` is west, south, east, north. If OpenStreetMap only has a point, draw a box around the area people mean. Then run `tools/places.js`.

### New PSGC codes

Update `psgc` and `barangays` in `tools/sources.json`, and `EDITION` and `COUNT` in `tools/places.js`. Then rebuild everything.
