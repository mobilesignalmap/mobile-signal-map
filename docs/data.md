# The data

There are two ways to get it. The **downloads** are tables for people who want to work with the numbers. The **files of
the website** are small pieces, made for a phone. Both are made from the same numbers.

The Philippines has tables for each barangay: [what they cannot tell you](#what-the-data-cannot-tell-you), and [what is in
them](#the-downloads). All other countries have tables for each town, and the next part says everything about those.

## The towns of the world

A town is a place with 1,000 people or more, or a seat of government, in the list of [GeoNames](https://www.geonames.org).
Each table says something about **one point, the middle of the town**: the same as the website when you tap there.

![A map of the world in blues: the darker, the faster mobile internet was in tests](../brand/ookla/world-with-key.webp)

<sub>The measured mobile speeds of the world, from the same source as `speeds-ookla/`. Speedtest® by Ookla®, July to September 2026,
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) ([full credit](../brand/ookla/CREDIT.txt)). Land: Natural Earth.</sub>

| File | One row is | Rows | Zip of the folder |
| --- | --- | --- | --- |
| `estimate-world/towns.csv` | a town and a network that phones recorded around it, with our estimate for 4G: `good`, `4g` or `unknown` | about 420,000 | 4 MB |
| `estimate-world/networks.csv` | a network on our list, with its countries, its codes, a page that shows the name, and the day on which it was read | about 500 | the same |
| `speeds-ookla/world-towns.csv` | the average speed around the middle of a town, on mobile internet or on Wi-Fi, from July to September 2026, with the number of tests and the width of the area | about 230,000 | 5 MB |
| `5g-tests/world-towns.csv` | a town and a network where a phone showed 5G in a speed test, with the newest month since January 2025. `unknown` where no phone told its network | about 35,000 | 1 MB |

Three rows about Nairobi, and how to read them:

- `airtel`, `good`: volunteers' phones recorded a mast of Airtel so near that its 4G should be good there. It is an estimate from
  records that end in March 2024, and nobody measured it for this table.
- `mobile`, `67` Mbps, `197` tests, `1.2` km: people ran 197 speed tests in the square of 1.2 km in which the middle of
  Nairobi lies. On average they had 67 Mbps, on all networks together.
- No row in `5g-tests/` for Nairobi: since January 2025 no phone has shown 5G there in a test that we can use. Three other towns of
  Kenya have a row. That says nothing about 5G in Nairobi.

What these tables do **not** say:

- **A row that is missing is not a missing signal**, and `unknown` is none either. Both mean that we do not know: few volunteers
  came by, few people tested, or the network is younger than the records.
- **They cannot compare networks.** Do not count rows, and do not call the network with `good` the better one. The table shows whose
  masts the volunteers recorded. Where phones tested two networks in one place, our better word belonged to the stronger one only
  [a little more often than when you toss a coin](method.md#two-networks-in-one-place).
- **A speed belongs to no network and no company**, and not to the whole town. `wide_km` says how wide the area is: about 1 km in a
  city, and up to 11 km where few people test. Towns near each other can have the same area, and then all their numbers are the same.
- **The estimate is wrong in many places, and not equally often in each country.**
  [`networks/world-tested.json`](../networks/world-tested.json) has the number of each country where phones tested enough places. In
  Kenya they tested only a few, so we do not know how often it is right there.
- **No networks in some countries.** We leave them out where a war is fought or masts are targets, such as in Sudan, Somalia and Ukraine.
  And we leave them out in Russia, Belarus, Iran, Cuba and North Korea, because Ookla gives out no speed tests from there. Both are
  [our own rules](design.md#the-rest-of-the-world), and say nothing about the signal. [`networks/world.json`](../networks/world.json) has
  both lists, `leftOut` and `untested`. A town at the border can still have a network from the other side.
- **No speeds from some places.** Ookla gives out no tests any more from Russia, Belarus, Iran, Cuba, Syria and some other regions, and it
  never had any from North Korea.
- **No country and no region** stands at most disputed places, such as Kashmir or the West Bank. Some others keep their country, such as
  Kosovo and Taiwan. No rule for this is neutral: [design.md](design.md#the-rest-of-the-world) has ours.
- `people` is the number of GeoNames, and sometimes that of the whole district.

### An example from Kenya

How fast was mobile internet in the middle of Kenya's large towns? [DuckDB](https://duckdb.org) reads the tables as they are. Start it
in the folder with the downloads:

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

- **Right:** "In 144 speed tests from July to September 2026, mobile internet in the middle of Mombasa had an average of 51 Mbps, all
  networks together." **Wrong:** "Mombasa has slower internet than Nairobi." It is one square of 1.2 km in each city, and only 178 of the 334
  towns of Kenya in the list have a number for mobile internet at all.
- `effective_phones` says how steady the average is, and is not a count of phones. Below 10 the website shows only a rough range.
- **Join the tables by `geonames_id`** and not by the name: there are two towns called Karuri. What has a speed in it is under Ookla's
  licence as a whole.
- `NA` in the column `country` is Namibia. R and pandas take it for a missing value if you do not tell them: `na.strings = ""` in R,
  `keep_default_na=False` in pandas.

## What the data cannot tell you

Read this before you use the tables of the Philippines. Each point is a mistake that is easy to make, and most of them count for
the whole world.

- **Not in the table does not mean no signal.** It means that we do not know: too few records, too few tests, or fewer than
  5 phones. Only `none` in `reports/` means that phones had no signal.
- **The estimate is not a measurement.** Where it says "Good signal likely", about 2 in 3 of the places where phones
  measured had strong or good signal, and not equally often for each network. [method.md](method.md#the-estimate) has the test.
- **Do not count rows to compare networks.** The estimate knows the masts that volunteers happened to record until March
  2024. It has 815 masts of DITO, and in June 2026 [a newspaper](https://www.philstar.com/headlines/2026/06/15/2535195/dito-targets-p27-billion-revenue-users-breach-20-million-mark)
  wrote of 7,347 towers. So the table shows who was recorded, not who has more signal.
- **A speed belongs to no company.** The tests of all networks, and on Wi-Fi of all companies, are added up before we get
  them.
- **Nothing about 5G does not mean no 5G.** We know of about a hundred tests with 5G since 2021. And a phone that shows 5G
  need not be connected to it: [method.md](method.md#5g) says why.
- **The people who test and report are not a random sample.** Do not write "60% of Legazpi has signal". Write "6 of 10
  phones in Legazpi reported good signal, latest in December 2026".
- **Never add up places.** A phone that reports in a barangay also counts in its town and in two hexagons. A speed test near
  a border counts in the barangays on both sides.

## The downloads

One folder for each licence. In each one a `README.md` explains every column, `LICENSE` says what you may do, and
`SHA256SUMS` shows if your copy is complete. This table has the files about the Philippines, and the one about older sightings.
[The towns of the world](#the-towns-of-the-world) are above.

| Folder | File | One row is | Rows | Licence |
| --- | --- | --- | --- | --- |
| `estimate/` | `barangays.csv` | what the website says about the 4G of one network in the middle of a barangay | 126,030 | CC0 |
| `estimate/` | `hexagons.csv` | the same for a hexagon of about 0.7 km2 with an answer | 87,125 | CC0 |
| `speeds-ookla/` | `speeds.csv` | the average speed in a barangay, city or town, on mobile internet or on Wi-Fi, from July to September 2026 | 38,721 | CC BY-NC-SA 4.0, **not for making money** |
| `5g-tests/` | `5g-tests.csv` | a barangay and network where a phone showed 5G in a speed test, with the newest month | 70 | CC BY 4.0 |
| `mozilla-2024/` | `older-sightings.csv` | a hexagon of about 5 km2 in which a volunteer's phone picked up a network, with the last year. For the whole world but the countries that we leave out because of a war | about 2.7 million | Public domain |
| `boundaries/` | `places.csv` | a city, town or barangay, with its code, the census of 2024 and a point in it | 43,652 | CC BY 3.0 IGO and MIT |
| `boundaries/` | `barangays.geojson` | the shape of a barangay, simplified | 42,010 | the same |
| `reports/` | `reports.csv` | what 5 phones or more reported about a network in one area | none yet | CC0 |

Reports are not open yet, so `reports/` is not there. What networks say about their own 5G is on the website with links, and
not in the downloads: it is not ours to give away.

**[Download them](https://github.com/mobilesignalmap/mobile-signal-map/releases/tag/tables-2026-12)**, or [make them yourself](#make-the-files-yourself).

**How the tables fit together.** By the column `area`: `ph:0701242000` is a city or town, because its code ends in `000`,
`ph:0701242015` is a barangay, and `h8:` stands before a hexagon. The codes are those of the Philippine Statistics Authority
(PSGC, third quarter of 2026). They start with `ph:` for a reason: without it, a spreadsheet takes `0500506012` for a number
and drops the zero in front. Older sightings are in larger hexagons, in the column `cell`. All hexagons are those of
[H3](https://h3geo.org).

A spreadsheet opens all tables but `older-sightings.csv`, which is too long for one.

### An example

Where in Bohol was mobile internet slowest? [DuckDB](https://duckdb.org) reads the tables as they are. Start it in the folder
with the downloads:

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

What you may write, and what not:

- **Right:** "In speed tests from July to September 2026, mobile internet in Poblacion, Panglao, had an average of 30 Mbps,
  all networks together." **Wrong:** "Panglao has the slowest internet in Bohol." Only 120 of the 1,109 barangays of Bohol
  have a number at all, and the query above leaves out those with a shaky one.
- `effective_phones >= 20` keeps only averages that are fairly steady. Even so, half of the squares with 20 to 29 phones
  were 1.24 times faster or slower three months later, or more. So 53 and 56 are the same.
- The result has Ookla's numbers in it. So it is under CC BY-NC-SA 4.0 as a whole, and needs the credit of `speeds-ookla/` and
  of `boundaries/`.

### How to credit

| If you use | Write |
| --- | --- |
| `estimate/`, `mozilla-2024/`, `reports/` | Nothing is needed. We are glad about "Mobile Signal Map, December 2026" |
| `estimate-world/` | "Towns: GeoNames, CC BY 4.0", and what you changed. Nothing for the words about the networks and for our list of them |
| `speeds-ookla/` | The words after "Credit:" in its `LICENSE`, as they are, and what you changed. For the Philippines also the three lines about the borders, for the towns of the world "GeoNames, CC BY 4.0" |
| `5g-tests/` | "RTR-Netztest, Austrian Regulatory Authority for Broadcasting and Telecommunications (RTR), CC BY 4.0", for the towns of the world also "GeoNames, CC BY 4.0", and what you changed |
| `boundaries/` | "NAMRIA and PSA, through OCHA, CC BY 3.0 IGO. Matched to the official codes by James Faeldon", and what you changed |

[LICENSE-DATA.md](../LICENSE-DATA.md) has every part of the data in one table. To name the project itself in a paper, take
[`CITATION.cff`](../CITATION.cff): GitHub turns it into a reference under *Cite this repository*.

**Can I calculate the answers from reports again?** From `reports.csv` only nearly. Reports older than 26 weeks count half,
and the table does not say how many are that old. The server does: it gives out the weighted counts at `/v1/results`, and
[`core/label.js`](../core/label.js) turns those into the same answers.

## Other maps, and newer records

The records of masts that we use end in March 2024. We found no newer ones that are in the public domain and have the whole world. If you want to
know what is new near you, look at these too:

| Map | What it has that ours does not | What it is made from |
| --- | --- | --- |
| [nPerf](https://www.nperf.com/en/map/PH/-/-/signal) | Signal and speed for each network | Its users' tests of the last two years |
| [CellMapper](https://www.cellmapper.net) | Single masts, and new ones | What its users send in with an app |
| [OpenCelliD](https://opencellid.org) | Newer antennas than ours, to download | Its contributors, under a share-alike licence (CC BY-SA 4.0) |

Ours has the measured speeds and the estimate in one place, every barangay of the Philippines, tables to download, and
[tests that say how often the estimate is wrong](method.md#the-estimate).

## The files of the website

They are under `data/`, next to the website. [design.md](design.md#files-the-website-reads) lists every file and field. For
example, `data/ookla/mobile/ph/town/0701242000.json` has the speeds of mobile internet in Tagbilaran and its barangays.

You may load them from your own program. Most of them change a few times a year, and reports once a week. So please do not
ask more often than that.

## Make the files yourself

You only need this to change how they are made, or to check us. To try the website, take the ready-made files: `npm run get-data`
downloads them, checks them and puts them into `data/`. That is about 96 MB in two archives. To get the
Philippines only (21 MB), use `npm run get-data -- ph`, and `npm run get-data -- world` the rest later. When a download breaks off, run it again: it goes on
where it stopped.

You need Node, [DuckDB](https://duckdb.org/install) 2.0 or newer, `unzip`, 5 GB of free disk, and patience for the first run.
It downloads 2.9 GB that stay in `build/sources`, and reads another 4 GB of which only a small part stays. After that,
everything takes a few minutes.

```sh
npm ci
npm run data
```

`npm run data` runs these tools one after the other. After a change you can run a single one, such as `node tools/speeds.js`:

| Tool | What it makes |
| --- | --- |
| `tools/places.js` | Cities, towns and barangays with their borders, and the well-known areas |
| `tools/masts.js` | Masts, from the antennas that phones recorded |
| `tools/estimate.js` | The estimated 4G signal |
| `tools/works.js` | Where mobile internet works |
| `tools/speeds.js` | Speeds on mobile internet and on Wi-Fi |
| `tools/fiveg.js` | What is known about 5G |
| `tools/sightings.js` | The older sightings, only for the downloads |

`npm run data:world` makes the files for the rest of the world, with the tools in
[`tools/world/`](../tools/world), side by side in about two minutes when the sources are there. The first lines of each tool say
what it leaves out and why. What the website needs goes to `data/`. What only the downloads need goes to `build/`.

**Every source** is in [`tools/sources.json`](../tools/sources.json): where it comes from, its licence, which version we use,
and its checksum. A file with another checksum is refused. Do you have one of the big files already? Put it into
`build/sources`, or a link to it. Two kinds have no checksum, because their owners change them: the monthly tables of
RTR-Netztest, and the pages on which DITO and TM list their places with 5G. The files of GeoNames are new every day: with another
one than ours the tools say so and go on. For those pages we keep the number of names that
we saw. When it changes, the tool stops, because the page has to be read again.

**How often is it right?** The scripts in [`proof/`](../proof) test the estimate and print every number that we quote.

This makes the downloads, in `build/release`. It needs both parts of the data:

```sh
node tools/release.js
```

With a server that takes reports, `node tools/results.js https://the.server.example` first puts the answers from its grouped numbers
into `data/`. `tools/release.js` runs `tools/release-check.js` at the end. The check looks for broken promises: a number from fewer
than 5 phones, a date finer than a month, a place or network that does not exist, a position that is not the middle of a town, a
network in a country that we leave out because of a war, a token, an antenna number, made-up reports, or a row or column that stands in
the folder of another licence. If it finds one, there is no release.

## For maintainers

**The ready-made files.** `data/` almost never changes, so it is attached to a release of this repository with the tag
`base-data`, in two archives: `data-ph.tar.gz` for the Philippines and `data-world.tar.gz` for the rest of the world. `tools/get-data.js`
takes them from there, for new contributors and for the build of the website. After a change, make the data again with the steps above,
look at it with `npm test`, which also names every number in the documents that has changed, and pack it before any answers are in it:

```sh
node tools/pack-data.js
```

It writes both archives and their checksums in `tools/base-data.sha256`. The same files always give the same bytes with the same version
of Node, so a part that did not change keeps its checksum. `tools/get-data.js` takes only files with these checksums. So commit the new
ones, and replace the archives right after that:

```sh
gh release upload base-data data-ph.tar.gz data-world.tar.gz --clobber
```

In a copy without a release, make one first: [launch.md](launch.md#with-data-of-your-own) has the command.

A change in `networks/ph.json` or `networks/home/` needs none of this: the website uses the new file at once.

**The downloads.** A public file cannot be called back, so look at them before you publish them. Make them on the
computer that made the data, because they need files in `build/`. Four times a year is enough.
[launch.md](launch.md#with-data-of-your-own) has the commands, and says where the address of the new release has to stand.
Store the same files in a public archive such as [Zenodo](https://zenodo.org), so that they outlive this project. The weekly build makes only `reports/`, with `node tools/release.js reports`, to see that no number breaks a promise.

**New speeds.** Ookla publishes a new quarter every three months. In `tools/sources.json`, move the five entries on by one
quarter, with their new addresses and checksums: `ookla-mobile-1` is the quarter before `ookla-mobile`, and so on. The address
has a `versionId`, because Ookla sometimes replaces a file: you find it in the answer to `curl -I`, as `x-amz-version-id`.
Change the months in `tools/lib/ookla.js`, and run `tools/works.js`, `tools/speeds.js`, `npm run data:world`, `proof/speeds.js`
and `tools/pictures/share.js`. The tests then name the words that still have the old numbers, also in the README.

**New tests on 5G.** Change `last` for `netztest` in `tools/sources.json` to the last month that is over, and run
`tools/fiveg.js` and `npm run data:world`.

**The names of the networks in other countries** are in [`networks/world.json`](../networks/world.json), one line for each.
Networks close and change their names, so go through the list before a release. Change `name`, `source` and `checked`, and run
`npm run data:world`. `node --test test/world/networks.test.js` says if something about the line is wrong.

**To take out the networks of a country**, for example because a war begins there, move it to `leftOut` in the same file and delete its
lines. Then run `npm run data:world`, `node tools/pack-data.js` and `npm test`, and replace the archives as above. The tables need a new
release too, and the old one has to go. What somebody has downloaded, nobody can take back.

**What networks say about 5G** is in [`networks/5g/ph.json`](../networks/5g/ph.json). News goes in there only from
articles that you have read. To withdraw a source, for example because a network asks for it, remove its entry and run
`tools/fiveg.js`. The page then says "We do not know yet", and the tests that name the source have to change with it.

**A well-known area** that the search should find, such as BGC, is one line in
[`tools/areas/ph.json`](../tools/areas/ph.json). `osm` is its element in [OpenStreetMap](https://www.openstreetmap.org), and
`box` is west, south, east and north of it. If OpenStreetMap has only a point, draw a box around the part that people mean. Then
run `tools/places.js`. A test checks that the middle of the box lies in the town you wrote.

**New place codes.** The Philippine Statistics Authority changes the codes from time to time. Change `psgc` and
`barangays` in `tools/sources.json` together, and `EDITION` and `COUNT` in `tools/places.js`. Then make everything again. Votes
under an old code stay under it until they are 52 weeks old, and `tools/results.js` prints what it left out.
