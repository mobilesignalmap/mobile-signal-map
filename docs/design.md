# Architecture

Mobile Signal Map is a static website. Data tools turn open datasets into small files, and the browser loads the ones it needs for the current view. The map has no backend.

The repo also contains a server and an Android app for signal reports. Neither is in use, and both are specified in [reports.md](reports.md).

```
tools/sources.json ─> tools/ ─> data/ ─┬─> tools/site.js ────> build/site
                                       └─> tools/release.js ─> build/release
```

| Folder | Contents |
| --- | --- |
| `site/` | The website |
| `tools/` | Data tools, website build, downloads |
| `networks/` | Lists of networks, SIM brands, home internet providers and published 5G, with a source for each entry |
| `proof/` | Validation of the 4G estimate |
| `data/` | Output of the data tools. Not in git |
| `build/` | Sources, intermediate files and builds. Not in git |
| `brand/` | Logo, icons, images and the style guide |
| `core/`, `spec/` | Rules for signal reports, and test cases for them |
| `server/`, `android/` | Server and app for signal reports |
| `test/` | Tests |

## Rules

These apply to all parts of the project.

1. Missing data is never shown as "no signal" or "no 5G". It has its own label, color and value.
2. No speed and no report result comes from fewer than 5 devices, on the website, in the downloads or in the API.
3. All networks are treated the same and listed alphabetically. There are no rankings, logos or brand colors.
4. Data types aren't mixed. An estimate, a speed test and a report never change each other, and a gap in one isn't filled from another.
5. Data with different licenses stays in different folders. Ookla's numbers are only in `data/ookla/`. The one exception is a yes or no: outside the Philippines, a tower is only used if Ookla has a speed test nearby.
6. Exact positions never leave the phone.
7. The website works without the server.

## Data types

| Type | Source | Shown as |
| --- | --- | --- |
| Estimated 4G signal | Mozilla Location Service, until March 2024 | "Good signal likely", "4G likely", "Not enough data" or "Tower nearby", per network |
| Mobile and Wi-Fi speed | Ookla | Mbps, number of tests and period, for all networks or providers together |
| Mobile data works here | Ookla | Pattern on the map, without a network |
| 5G detected | RTR-Netztest | Network and month. A phone that shows 5G isn't necessarily connected to it |
| 5G published by a network | The network's list, or news | Month and link. Not verified |
| Home internet providers | Mostly their own websites | Names |
| Older sightings | Mozilla Location Service | Only in the downloads |

[method.md](method.md) covers how they're made.

## Data pipeline

`npm run data` makes the data for the Philippines, and `npm run data:world` the rest. Both are chains of Node scripts that use DuckDB for the large files. [data.md](data.md#building-the-data) lists them.

[`tools/sources.json`](../tools/sources.json) has the URL, version, license and checksum of every source. A file with a different checksum is rejected, apart from sources that change all the time. Files that only the downloads need stay in `build/`.

`data/` is published as two archives, one for the Philippines and one for the rest of the world. `tools/get-data.js` downloads them for local development and for the website build on GitHub, and checks them against `tools/base-data.sha256`.

`tools/release.js` makes the downloads, in folders grouped by license. The world tables are read from the finished files with the website's own functions, so they match what the map shows. `tools/release-check.js` then checks every row against its own list of allowed columns and values. If anything is wrong, the release is deleted.

## Website

The website is plain HTML, CSS and JavaScript modules without a framework or bundler. `tools/site.js` copies `site/`, `core/`, `networks/`, `data/` and the two libraries (MapLibre GL JS and H3) into `build/site`. It also splits the texts by page and writes a list of all files with their hashes into the service worker. The result works in any folder on any host.

| Page | Contents |
| --- | --- |
| `index.html` | The map |
| `ph.html` | The same page with a title and preview image for the Philippines |
| `method.html` | How the map is made |
| `privacy.html` | Privacy |
| `report.html` | Report form. Not linked unless `config.json` has a server and an operator |

### Map

There are two modes. The Philippine map has barangays, SIM brands, published 5G and home internet providers. The world map has towns. The center of the view decides which one is shown (`isOurs()` in `js/country.js`), and zoomed out it's always the world. After each move, `follow()` in `js/app.js` updates the title, legend, buttons, search and URL.

Browsers in the time zone Asia/Manila start with the Philippines, others with the area where most people in their time zone live (`world/zones.json`). A link to a place takes priority.

The buttons on the world map are the networks recorded around the center of the view. If the selected network isn't available there, the map shows speeds until it is.

Speed colors change at 5, 20, 50 and 100 Mbps for mobile in the Philippines, at 20, 50, 100 and 200 for mobile elsewhere, and at 25, 50, 100 and 200 for Wi-Fi.

### Search

Search runs in the browser on local lists, and nothing typed is sent. It covers all places in the Philippines, towns with 15,000 people or more elsewhere, regions, countries, networks, SIM brands and home internet providers, with names in many languages and scripts. Exact names come first, then names that start with the text, then later words and names with one typo.

### Place panel

The order is always reports (if there are any), estimated 4G signal, mobile speed, 5G, Wi-Fi speed and home internet providers. Outside the Philippines, the speed is from the smallest square around the place, about 1 to 11 km wide, with at least 10 devices, or else 5. The map outlines that square.

### Offline use

`sw.js` keeps the pages and the data that were opened. All files of a page are from the same version, checked by hash, and a new version takes over completely on the next visit. If the network doesn't respond for 4 seconds, cached copies are used for the next 30.

### URLs

The state is in the fragment, which isn't sent to the host:

```
index.html#network=smart&map=12/10.301/123.892&place=10.30086,123.89176
```

`network` is a network ID, `speed` or `home`. `map` is zoom, latitude and longitude. `place` can be replaced by `town=<code>` or `barangay=<code>`. The visitor's own location is never in the URL. It has the center of the barangay or the nearest town instead, and `map` is rounded to about a kilometer there. `report.html#place=<code>` opens the form for a place, and `report.html#mine` the visitor's own reports.

### Configuration and storage

- `site/config.json` has the address of the website (`website`), the repo (`code`) and the downloads (`downloads`). `server`, `operator` and `hosts` are for reports. Empty values hide the matching parts of the page.
- `site/i18n/en.json` has all texts. They're in English only.
- Local storage has the keys `network`, `welcome`, `start` and `reports`, prefixed with `mobile-signal-map-`. There are no cookies.
- The basemap is loaded from OpenFreeMap, and nothing else comes from another server. Each page's Content-Security-Policy enforces this.
- Supported browsers are Safari 16.4, Chrome 105, Firefox 121 and newer. Without WebGL, the search and the place panel still work.

## The rest of the world

### Networks

Only networks in [`networks/world.json`](../networks/world.json) are shown. Each has a source for its name and the date it was checked. Entries with the same name count as one network, also across borders. [add-a-country.md](add-a-country.md#a-network-is-wrong) explains how to correct one. Where a listed network appears depends on the [recorded towers](method.md#tower-selection-outside-the-philippines).

### Countries without networks

The lists are in `networks/world.json`.

- `leftOut`: Networks aren't shown in these countries because of an armed conflict or attacks on cell towers. Small squares with fewer than 5 devices are left out too. The tower data is public, but a map of a single network would make its towers easier to find.
- `untested`: Networks aren't shown where Ookla doesn't publish speed data. That's Russia, Belarus, Iran, Cuba and North Korea.

Both are decisions of this project and say nothing about the signal there. To suggest a change, open an issue with a source that shows what's different now.

Ookla has also stopped publishing data for some other regions. `tools/world/withheld.js` finds them by comparing the newest quarter with the end of 2025, and the map labels them separately from areas with few tests.

### Country names and disputed areas

A place belongs to the country of the nearest town (`tools/world/countries.js`). In areas on Natural Earth's list of disputed areas, such as Crimea, the West Bank, Gaza, Kashmir, Western Sahara and Abkhazia, a town is shown without a country or region.

Belize, Ceuta, Gibraltar, Guyana, Israel, Kosovo, Mayotte, Melilla and Taiwan are on that list but keep their country. All except Ceuta and Melilla are shown without a region. `tools/world/geonames.js` has these exceptions and three smaller ones. Any such rule takes a position, and suggestions for a better one are welcome.

The world map has no borders or country names. The Philippine map uses Philippine names such as West Philippine Sea and Kalayaan, and `site/js/basemap.js` removes the basemap's other names and claim lines there.

## Adding a country

A country with its own map needs `networks/<code>.json`, `data/<code>/` and a shape in `server/countries.json`. `networks/home/<code>.json` and `networks/5g/<code>.json` are optional. `site/js/country.js` sets which country the website covers in detail. [add-a-country.md](add-a-country.md) has the details.

## File formats

Paths are relative to `data/`. Text is UTF-8, positions are `[longitude, latitude]`, codes are strings, and `.gz` files are gzipped. Every folder with its own license has a `LICENSE.txt`.

### Philippines

Networks and providers (CC0) are copied from `networks/` by `tools/site.js`:

- `ph/networks.json`: `{ country, name, checked, networks, ended, satellite, notes }`. A network is `{ id, name, codes, brands, generations, source }`. A brand is `{ name, kind, also, was, source }`, where `kind` is `sim` or `wifi`, `also` has other spellings, and `was` marks a brand that moved here from another network. `ended` has discontinued brands as `{ name, also, until, source }`. `satellite` has codes that are ignored.
- `ph/home.json`: `{ country, checked, providers, notes }`. A provider is `{ name, also, how, uses, wide, area, parts, towns, closed, site, source }`, explained in `notes`.

Places (CC BY 3.0 IGO and MIT):

- `ph/towns.json`: `{ edition, provinces: [names], towns: [[code, name, province index, [west, south, east, north], [other names]]] }`
- `ph/names.json`: `{ "<town code>": [[barangay code, name, old name], ...] }`
- `ph/town/<town code>.json`: `{ code, name, province, barangays: [{ code, name, center }], shapes }`. `shapes` is a GeoJSON FeatureCollection with the barangay codes as feature IDs.
- `ph/areas.json` (ODbL): `{ about, areas: [{ name, also, town or province, box, osm }] }`, for well-known areas such as BGC

4G estimate (CC0, land outline CC BY 3.0 IGO):

- `ph/grid.json`: `{ about, until, world, left, top, width, height, networks: [{ id, name, cells, before2020 }] }`. The grid is in Web Mercator, where the world is `world` cells wide, which makes a cell about 600 m. `cells` is the number of hexagons with an estimate, and `before2020` the share of towers last seen before 2020.
- `ph/grid/<network id>.bin.gz`, `ph/grid/land.bin.gz`: one byte per cell, interpolated with a cubic B-spline in `js/strength.js` and the shader in `js/layer.js`. 147.5 and up is "Good signal likely", 50 and up "4G likely", and below that "Not enough data".

5G:

- `ph/5g/facts.json`: `{ about, tests, sources, lists, closed }`
  - `tests` (CC BY 4.0): `{ credit, url, licence, licenceUrl, until, towns: { "<town code>": { "<barangay code>": { "<network id or unknown>": "<newest month>" } } } }`
  - `sources` (facts published by the networks, not licensed by this project): `[{ id, network, kind, who, publisher, url, month, barangays, unsure, only, towns, provinces }]`. `kind` is `list`, `streets`, `news` or `share`. `unsure` has towns where a listed name doesn't match a barangay with certainty. `only` means that the list names a single island of a town.
  - `lists` has the URL of each network's list. `closed` is `list` or `website`, for networks whose list isn't used.

Speeds (CC BY-NC-SA 4.0). `<set>` is `mobile` or `home` (Wi-Fi). A speed is `[download, upload, latency, tests, devices]` in Mbps and milliseconds. Squares are named by quadkey.

- `ookla/<set>/about.json`: `{ months, credit, licence, licenceUrl, url, squares: [file names] }`
- `ookla/<set>/ph/town/<town code>.json`: `{ licence, town: speed or null, barangays: { "<code>": speed }, near: { "<code>": { km, speed } } }`. There's no file for towns without tests.
- `ookla/<set>/far/ph.json`, `ookla/<set>/squares/<9 digits>.json`: `{ licence, squares: { "<quadkey>": speed }, few: [quadkeys with fewer than 5 devices] }`
- `ookla/works/works.json`: `{ about, from, to, credit, licence, licenceUrl, url, world, left, top, width, height }`
- `ookla/works/works.bin.gz`: one byte per cell, on the same grid as `ph/grid.json`. 2 is "works here", 1 is up to 2 km away.

Reports (CC0):

- `ph/results/<town code>.json`: `{ week, areas: { "<area>": { "<network id>": { label, sure, outage, n, people, last, inside, outside, powercut, showed5g } } } }`. `inside` and `outside` are `{ label, sure, n }`. `"pretend": true` marks test data from `tools/pretend.js`, which can't be released.
- `results/<resolution 3 cell>.json`: the same for hexagons, used by the downloads

`index.json` is for the tools: `{ made, method, countries, results: { week, files }, sources }`.

### Files of the world

Tiles follow the web map scheme. A name has one quadkey digit per zoom level, and a file is named after the first digits. A `.bin.gz` file starts with a 4-byte little-endian length and a JSON header of that length, followed by raw bytes, row by row from the northwest. In bit lists, the lowest bit comes first.

`world/signal/` (CC0):

- `index.bin.gz`: `{ about, until, networks: [{ id, name, old }], tested, leftOut: [countries], untested: [countries], here: [names], fiveg: [names] }`. `old` is set if more than a quarter of the towers were last seen before 2020. `tested` has the accuracy in tenths: `{ others: [from, to], number: { "<country>": 7 }, range: [countries], never: [countries] }`. In `never` countries the files don't contain "Good signal likely". The header is followed by bit lists of the files that exist: 8,192 bytes for `16/` (row × 256 + column), 2,048 for `towns/near/` (row × 128 + column), and 128 per network for `14/` (row × 32 + column).
- `here/<4 digits>.bin.gz`: the networks around each zoom 12 tile. `{ networks: [ids], sets: [[indexes into networks]] }`, then a 16-bit number for each of the 256 × 256 tiles, all low bytes first. Values from 1 are an index into `sets`, starting at 1. 0 means that no 4G towers were recorded, 65534 that no network has enough data, and 65535 is a `leftOut` country. The list covers the tile and its eight neighbors, so a network can be listed without an estimate at the place itself.
- `16/<8 digits>.bin.gz`: `{ networks: [ids] }`, then a grid of 260 × 260 cells of zoom 16 per network, with a margin of 2 on each side. Values are as in `ph/grid/`.
- `14/<5 digits>/<network id>.bin.gz`: one network, 516 × 516 cells of zoom 14

`world/land.bin.gz` (public domain): 2048 × 2048 bits, 1 for land.

Towns (CC BY 4.0, GeoNames):

- `world/zones.json`: `{ "<time zone>": [west, south, east, north] }`. East can be over 180.
- `world/towns/near/<7 digits>.json.gz`: `{ regions: [[country, region]], towns: [[name, region index, latitude, longitude, people, GeoNames ID, 1 for part of a town]] }`, with every town that's the nearest one for some point in the tile, up to 100 km away. A region `["", "", "<country>"]` is a disputed area. Its third value is only for the tools and isn't displayed.
- `world/towns/search.json.gz`: `{ of, writing: [names], unit, countries: [[country, "name;name", box]], regions: [[country, "name;name", number of towns, box]], towns: "name;name|name", lats, lons, people }`, for towns with 15,000 people or more, in the order of the regions. `lats` and `lons` are delta-encoded integers of 1/`unit` degree. `people` has one character per town: 15,000 × 1.07^(character code - 48). A box is west, south, width and height in tenths of a degree. It's missing if most people of the region live in the town of the same name.
- `world/towns/writing/<script>.json.gz`: `{ of, names: [[town index, names...]], countries: [[country, names...]] }`, for names in other scripts. `of` has to match `search.json.gz`.

5G (CC BY 4.0, RTR-Netztest):

- `world/5g/<6 digits>.json.gz`: `{ "<GeoNames ID>": [[network id or unknown, newest month]] }`, for towns with a 5G test within 5 km since January 2025

`ookla/world/<set>/` (CC BY-NC-SA 4.0):

- `far.bin.gz` (1024 × 1024 tiles of zoom 10), `12/<4 digits>.bin.gz` and `16/<8 digits>.bin.gz` (256 × 256 each) have one byte per tile. `12/` and `16/` files exist where `far.bin.gz` is 1 to 11, and the header of `far.bin.gz` has the color `steps`.

  | Value | Meaning |
  | --- | --- |
  | 0 | Too few tests |
  | 1 to 5 | Color, from 5 devices or more |
  | 6 to 10 | Fewer devices, with the color of the smallest tile around it that has 5 |
  | 11 | Fewer devices, and no such tile |
  | 12 | Ookla no longer publishes data for this area |
  | 13 | Populated area where Ookla never had a test |

- After the map, `16/` files contain the numbers. For each of the zoom levels 15 to 10, there's one byte per tile, 1 if it has values. Then follow download and upload (1/100 Mbps), tests and devices for all of these tiles, 3 bytes each, low bytes first. Only tiles 0.9 to 11 km wide with at least 5 devices are included.

## Tests

`npm test` runs everything with Node's test runner. The website is tested in Chrome through Puppeteer, the tools with small made-up datasets, and the finished data against the rules above. Tests that need Chrome, DuckDB or the data are skipped if it's missing. Numbers in the docs and on the pages are compared with the data and with `proof/numbers.json`, and a test fails when a text is out of date.

## Not planned

- Speeds per network or provider. No open dataset has them.
- A 5G map layer. It would mostly show where people run tests and which networks publish a list.
- Network rankings
- An iPhone app. iOS doesn't give apps access to signal strength.
