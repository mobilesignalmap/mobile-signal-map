# How Mobile Signal Map works

Mobile Signal Map answers one question: **how good are mobile signal and mobile internet in this place?** It is a website with a map and an app for Android phones. The website puts together what is known from open data. The app measures signal, and people can report what they get. Reports are open only when somebody runs a server and is responsible for it. Without that, the website is complete and says nothing about reports.

The Philippines comes first. Nothing in the code needs it to be the only country: see [Countries](#countries).

This page is the contract between the parts. If code and this page disagree, one of them has a bug.

## The parts

| Part | Folder | Job |
| --- | --- | --- |
| Website | `site/` | The map, the search, what is known about a place, the report form. Plain files, no bundler. `tools/site.js` puts them together |
| Data tools | `tools/` | Make `data/` from the sources in `sources.json`, and the downloads. `areas/ph.json` has the well-known areas, and `more-codes.json` the network codes that Android's list misses |
| Data | `data/` | What the website reads. Not in git: made by the tools, or by `tools/get-data.js` from the two ready-made archives, one for the Philippines and one for the rest of the world |
| Our own lists | `networks/` | `ph.json` and `world.json`: networks, their codes and brands. `home/ph.json`: companies for home internet. `5g/ph.json`: what networks say about their 5G. A source for every line |
| Proof | `proof/` | How often the estimate is right: only what makes a number that we quote |
| Rules for reports | `core/` | The numbers and formulas that the website, the server, the tools and the app share. Plain JavaScript |
| Worked examples | `spec/vectors.json` | Test cases that the JavaScript and the app must both reproduce |
| Server | `server/` | Takes votes, groups them once a week, gives out only grouped numbers |
| Android app | `android/` | Measures signal, and remembers places with none |
| Brand | `brand/` | Logo, icons, the marks of the levels, and [how we speak](../brand/brand.md) |
| Tests | `test/` | `npm test` runs all of them. What needs Chrome, DuckDB or the finished data is skipped without it, and says so |

## Promises

1. **The exact position never leaves the phone.** The phone turns it into areas, and a report sends only those.
2. **One phone, one voice** per area and network, however often it reports.
3. **No answer from fewer than 5 phones.** Not on the website, not in the downloads, not in the server's public address. The same goes for a speed.
4. **"We do not know" is never shown as "no signal".** Different word, different look, different value in the files. It is never shown as "no 5G" either.
5. **The same rules for every network.** Networks are listed in alphabetical order. No ranking, no logos, no brand colours, no "best" or "worst".
6. **Kinds of facts are never mixed.** See the next part. An estimate, a speed test or an old record never changes an answer from reports.
7. **Every licence stays apart.** What comes from Ookla lies in `data/ookla/`, and no number of it ever gets into a file under another licence. There is one exception, and it is a yes or no: outside of the Philippines a mast counts only where Ookla has any test in the same square of about 40 km. The licence files say so.
8. **The website outlives the server.** Everything people read is a plain file.
9. **Off by default.** The app shares nothing until its owner turns sharing on. The server takes no reports until its operator has filled in who is responsible.

## Kinds of facts

| Kind | Where it comes from | How we say it |
| --- | --- | --- |
| Estimate | Antennas that phones recorded for Mozilla until March 2024 | "Good signal likely", "4G likely", "Not enough records", for one network. Never a number, never "weak" |
| Speed tests | Ookla's open data: mobile internet, and Wi-Fi | "130 Mbps", with the tests and the months. Always all networks or all companies together |
| Mobile internet works here | The same data: somebody had 1 Mbps or more | Never which network. Its own pattern on the map |
| 5G: what phones showed | RTR-Netztest | "A phone showed 5G here in May 2022". Not that it was connected |
| 5G: what a network says | Its own list, or an article with a date | "Its list names", "It says", with the month and a link. We did not check it |
| Home internet companies | Mostly their own pages | Names only, never a speed for a company |
| Reports | People and phones that reported to our server | "9 of 12 phones", with the month. Only for 5 phones or more |
| Older sightings | The same records of Mozilla, as they are | Only in the downloads: the last year a phone picked up a network |

Where one kind has nothing to say, the page says that we do not know. It does not fill the gap from another kind. We tried to guess 5G from fast internet, and it was wrong as often as a coin.

## Areas

An area is a short text (`core/area.js`):

- `h8:<cell>`: H3 hexagon, resolution 8, about 0.7 km2.
- `h6:<cell>`: the resolution 6 hexagon around it, about 36 km2.
- `<country>:<code>`: an official place. In the Philippines the 10-digit PSGC code, **always as text with its leading zero**: `ph:0500506012` is a barangay, and a code that ends in `000` is a city or town. Manila is the exception: the codes of its 14 districts end in `000` too, but they are not towns, and its barangays belong to `1380600000`.

One visit gives a separate vote for each area it lies in: `h8`, `h6`, and in the Philippines the barangay and the town. The votes have different tokens and are stored as separate rows with nothing that joins them. That is why a town can have an answer while its barangays still say "not enough reports yet". But a big area minus the small ones in it can show what a hidden small one holds. It is exact when every phone reported from one small area. Phones that were in several blur it, because they have a vote in each and only one in the big area.

The phone works out the barangay from the real position and the town's shapes, before it throws the position away. Going from hexagon to barangay later would be wrong for the many barangays smaller than a hexagon.

A typed report without a position (someone picked a barangay from the list) votes for the barangay and the town only. We never invent a point for it.

## Levels

| Level | Word | A person says | A phone measured |
| --- | --- | --- | --- |
| 0 | none | "No signal" | On, SIM fine, and not registered on its network for 60 seconds |
| 1 | calls | "Only calls and texts" | Registered on 2G |
| 2 | weak | "Internet, but slow or it drops" | Registered on 3G, or 4G/5G below -108 dBm |
| 3 | good | "Internet works well" | 4G or 5G at -108 dBm or better |

Satellite service is never counted. Bars are never used: phones and networks draw them differently.

Each level has a mark, the same on the website and in the app: `brand/levels/`. `tools/pictures/brand.js` writes them for both.

## Votes

On the phone a visit is one minute in one place, so a phone that measures faster does not weigh more. With two SIMs of one network the better one counts in each minute. `core/vote.js` makes one vote from the visits: the lower middle of each day, then the lower middle of those days in the last 30. The vote is dated on the newest day that had its level, so one outage stays one outage when the phone comes back later. The vote carries `level`, `inside` and `outside` when known (each `null` or 0 to 3), and `showed5g`, which is `true` when the phone showed 5G in at least one of the visits and `null` otherwise.

`core/token.js` makes the token: HMAC-SHA256 with the phone's secret over `mobile-signal-map/1|<area>|<network>`, first 16 bytes as hex.

## Server

JavaScript, one `fetch` handler in `server/app.js` that knows nothing about its host. Two thin hosts: `server/worker.js` (Cloudflare Workers with D1) and `server/node.js` (Node with its built-in SQLite, also in a container). Same tests against both.

### `POST /v1/votes`

```json
{ "v": 1, "consent": 1, "votes": [
  { "token": "374f...", "area": "ph:0500506012", "network": "globe", "kind": "person", "week": 2974,
    "level": 0, "inside": 0, "outside": null, "usual": true, "powercut": null } ] }
```

- 1 to 16 votes, all from one place: at most 4 areas and 4 networks. All or nothing.
- `kind`: `person` (typed) or `phone` (measured). `consent`: version of the text the person agreed to.
- `week` (`core/week.js`): not in the future (one week of slack for time zones) and at most 52 weeks old.
- `usual`: for level 0, is it usually like this? A person says so. The app says `true` when it had whole days without signal there in weeks that are more than one apart, and `null` otherwise.
- `powercut`: "Does the signal stay when the power is out?" `true` (stays), `false` (goes) or `null`.
- `showed5g`: `true` when the phone showed 5G there and measured a 5G signal, also when the 5G came on top of 4G. That does not prove that the phone was connected to 5G (see "Android app"), so every text says "showed 5G". Only a `phone` can say it: the 5G sign on the screen is not enough. `false` is refused, because a phone without 5G says nothing about 5G in that place.
- Unknown fields are refused. `inside`, `outside`, `usual`, `powercut` and `showed5g` may be left out, which means `null`. Each vote needs its own token.
- The network must be one of that country's, and the area must lie in a country in the `COUNTRIES` setting. A hexagon is checked against `server/countries.json` (resolution 4 cells that touch the country).
- An existing token replaces its vote, if area and network are the same as before.
- Answers: `200 {"saved": 4}`. `400 {"error": "...", "where": "votes[0].week"}`. `413` over 16 KB. `429` with `Retry-After`, after 60 requests in a minute from one address. `503 {"error": "closed"}` when the operator has not opened reports. A client keeps the vote and tries again after 429 and 5xx, and drops it after 400.

### `POST /v1/forget`

`{ "tokens": ["..."] }`, up to 500. Deletes those votes. `200 {"removed": 3}`. `413` over 32 KB. Always works, also when reports are closed, and has no limit on the number of requests.

### `GET /v1/results?after=<cursor>`

The grouped numbers of the last weekly run, in pages. `week` is the last full week in Manila, and `null` before the first run. Never touches the votes table. No row for an area and network with fewer than 5 phones, and the row says nothing about hidden ones.

```json
{ "method": 2, "week": 2974, "rows": [
  { "area": "ph:0500506000", "network": "globe", "n": [1,0,2,9], "w": [0.5,0,2,8.5], "people": 7, "usual": 0,
    "short": true, "last": "2026-12",
    "inside": { "n": [0,1,3,2], "w": [0,1,3,2] }, "outside": null, "powercut": [4, 2], "showed5g": null } ],
  "next": "ph:0500506000|globe" }
```

`short` says if all votes for "none" fall within two weeks (`null` without such votes), and `last` is the month of the newest vote. The exact weeks stay on the server.

`showed5g` is `true` when at least 5 phones showed 5G there, and `null` otherwise. It is never `false`, and we give no count: next to 12 phones, a 5 would look as if 7 had no 5G, but they only did not say.

`inside`, `outside` and `powercut` (`[stays, goes]`) are `null` with fewer than 5 answers. `inside` and `outside` are also `null` when 1 to 4 phones are left over, because `n` minus `inside` would show what those had. `outside` is `null` too when 1 to 4 are left after taking away both. `tools/results.js` and `tools/release-check.js` refuse a row that breaks this.

What we cannot hide, because there are no accounts: somebody who sends four made-up votes for an area lifts a single real one over the limit of 5 and can subtract their own. Somebody who saves the results every week can compare two weeks. Somebody can also take the small areas away from the big one around them, which needs no made-up votes and only one week. All of them can see what one vote says. And when `showed5g` appears or goes away between two weeks, the count of phones with 5G can come out, also below 5: nine phones with `null`, then one more phone and `true`, means that four of the nine had it, if nothing else changed. With only 5 measured votes `true` means all 5. They cannot see whose a vote is.

### `GET /v1/health`

`{"ok": true, "open": false, "method": 2}`.

### Storage

- `votes`: token (key), area, network, kind, week, level, inside, outside, usual, powercut, showed5g, held. No address, no time, no app version, no phone model, no request number.
- **Crowding.** For each new token the server counts one for `HMAC(today's salt, address | area | network)`, where the address is an IPv4 address or an IPv6 /56. More than 3 a day for a small area, 10 for a town or `h6`, or 2,000 for everything one address sends, and the vote is stored as `held`: kept out of the results until the operator releases it. The person is not told off, because many phones share one address on mobile networks. This slows a cheat down and does not stop one: a single address can still make up five phones for a place within a day. The server deletes salts and counts within 48 hours; until then, whoever runs it could work out which address sent a vote. The address itself is never stored. On Cloudflare the company's own restore points keep deleted rows for 7 more days (30 on the paid plan), and this cannot be turned off.
- **Weekly run**, Monday 00:00 Manila time (Sunday 16:00 UTC): delete votes 52 weeks after the week they are about, group with SQL into `results`. A job runs only when it is due, so a missed one is made up for at the next daily call. After a change of the method the next call makes the results again, without waiting for Monday. The Worker's free plan allows 10 ms of CPU, so the database does the work.
- Settings: `OPEN` (default no), `COUNTRIES` (default `ph`), `ORIGINS` (the websites whose pages may send; others get `403`). The server refuses to open unless `OPERATOR_NAME` and `OPERATOR_EMAIL` are set.

## Website

Plain HTML, CSS and JavaScript modules. `tools/site.js` builds it into `build/site`: `site/`, `core/`, the lists from `networks/`, the libraries from npm (MapLibre for the map, H3 for the report form), pictures from `brand/`, and `data/`. It cuts the words into a small file for each page and writes the list of all files, with a hash of each, into `sw.js`. No copy of a library is in git. The result works in any folder of any host, also under an address like `/mobile-signal-map/`.

| Page | What it is |
| --- | --- |
| `index.html` | The map, with everything known about a place. The front page, with a title and a picture of the world |
| `ph.html` | The same page with a title and a picture of the Philippines. Its files are those of the front page. A test checks that nothing else differs |
| `report.html` | The report form, and "My reports" with a button that deletes them |
| `privacy.html` | What we know about a visitor and about somebody who reports |
| `method.html` | How the map is made, how often the estimate is right, and what it cannot tell |

All pages have the look of `brand/brand.md`, with colours and sizes from `css/tokens.css`. `manifest.webmanifest` lets people put the website on a home screen.

- **The map has two faces.** In the Philippines it knows every barangay, and only that country is on it. In the world it knows towns. The middle of what one can see of the map decides, with `isOurs()` in `js/country.js`, and from far away it is always the world. The word under the name, the title, the key, the buttons, the search, "About this map" and the address go along: `follow()` in `js/app.js` does it after every move.
- **The first screen** is the Philippines for browsers with the time zone Asia/Manila, and else the box around most people of that time zone (`world/zones.json`). The time zone stays in the browser. A link to a place comes before all of this. Somebody abroad who asks for the Philippines begins there from then on. When the window changes, for example because somebody turns the phone, the page fits the same thing into it again, until somebody moves the map. While the introduction is open, the address has no position of the map.
- **The map** has a choice of the networks and Speed, a key, a search, and "My location". It shows the introduction on the first visit. It asks for the location only when somebody presses the button.
- **The buttons** abroad are the networks that phones recorded around the middle of the map, by the alphabet. In a country that we leave out there are none and a line says so, because the nearest ones would be those of its neighbours. A choice stays when the map moves to a place without this network: there the map shows the speed and says so, and the choice counts again where the network is.
- **The steps of the speed colours** are 5, 20, 50 and 100 Mbps for mobile internet in the Philippines, and 20, 50, 100 and 200 in the world, because two in three towns with enough tests would have the darkest colour there. Wi-Fi has 25, 50, 100 and 200 everywhere. The key always says them.
- **The search** finds barangays, towns, well-known areas, the names on SIM cards and Wi-Fi boxes, home internet companies, and in the world every country, regions, and towns with 15,000 people or more. In the Philippines our own places come first. In the world a name typed in full comes first: a network on the buttons, a country, and then towns and regions by the people who live there, Manila among them. A town stands above the region around it (New York), and a region that is mostly one town (Berlin) is not on the list. Then come names that only begin like that. When there are none, it looks among our barangays, and then for a later word of a name ("Havre") and for a mistake in one letter, and says that these are only similar. Names in many languages and in other writing count like the English ones. A country or a region moves the map and has no panel. A network of another place, a post code and a name that nobody knows get a sentence each. It works on lists that the phone has: nothing typed is sent anywhere. A town also stands above the region around it when it is no part of that region (Buenos Aires). A network of another place comes before towns whose names only begin like it. In the Philippines the whole name of a country comes before barangays with another name.
- **A place** has its parts always in this order: reported, estimated 4G signal, measured mobile speed, 5G, speed at home and on other Wi-Fi, home internet companies. "Reported" is there only when a network has an answer from at least 5 phones. It has a row for each network: the mark and the words of the answer, the counts, the month, inside and outside, power cuts, and "At least 5 phones showed 5G here" where that is so. Networks without an answer say "Not enough reports yet".
- **A place abroad** has the same order with less in it, and the name of the nearest town. The speed is that of the smallest square around it that is about 1 to 11 km wide and has 10 phones, or else 5, and the map marks this square. Below the networks stands how often the estimate was right in that country. What we do not know has different words for different reasons: too few records or tests, a country that we leave out, or no tests that Ookla gives out.
- **"About this map"** says what the map shows and what it does not know, who may use it, and names every source. It has a part about reports when they are open, and links to the code and the downloads when `config.json` has them.
- **The report form**: place, SIM (the brands of the kind `sim`, not the Wi-Fi boxes), what works, inside or outside, usual or not, power cut. Then the consent line, 18 or over. A report stays in the browser until the server says that it is saved, so somebody can fill in the form where there is no signal.
- **Without internet** every page opens again that somebody has opened before, with the data they saw. `sw.js` keeps for that all files of the page. They are always of one version: it checks each file by its hash, and a new version takes over as a whole at the next visit. When the old version needs a file that only the new one has, the page loads itself again, once. On a line that brings nothing for 4 seconds, all copies come at once for the next half minute.
- **Without a server or an operator** in `config.json`, no page leads to `report.html`, nobody is told to report, and the page itself says that reports are not open.

**Addresses.** The part behind the `#` says what is shown, and the host does not see it:

- `index.html#network=smart&map=12/10.301/123.892&place=10.30086,123.89176`. `network` is the id of a network, `speed` or `home`. `map` is zoom, latitude and longitude. In place of `place` there can be `town=<code>` or `barangay=<code>`. The reader's own position never gets into the address: there it is the middle of the barangay, or abroad that of the nearest town, and `map` is only as exact as about a kilometre near the reader.
- The page changes its own address between `./` and `ph.html`, so whoever copies it also gives on the right title and picture.
- `report.html#place=<code>` opens the form for a barangay or town, and `report.html#mine` opens "My reports".

**Words.** All words of all pages are in `site/i18n/en.json`: `common` for all pages, and then `map`, `world` for the map outside of the Philippines, `answers`, `about`, `report`, `privacy` and `method`. `tools/site.js` cuts them into `i18n/<part>.json`, so nobody loads words of another page. They are English, and so are the numbers, the dates and the names of countries, whatever the browser speaks.

**What the browser keeps**, all under names that begin with `mobile-signal-map-`: `network` (the last choice), `welcome` (the introduction was closed), `start` (`ph` when somebody abroad asked for the Philippines) and `reports` (the reports, their secret, and what still has to be deleted). Copies of pages and of data are in caches whose names begin in the same way. No cookies.

**Settings** are in `site/config.json`. An empty value hides its line on the website.

- `website`: its own address. `tools/site.js` puts it into the picture that Facebook and Messenger show, and the build of the Android app takes it from here.
- `code`: the address of the source code. `tools/get-data.js` finds the ready-made data there.
- `downloads`: where the downloads are.
- `server`, and `operator` with `name` and `email`: who takes the reports. The Android app reads both from the website.
- `hosts`: the companies that run the computers, in words.

**Other servers.** The streets and names of the map come from OpenFreeMap, and "About this map" and `privacy.html` say so. Nothing else is loaded from anywhere: no fonts, no scripts, no counters. Each page with a script says in its Content-Security-Policy what it may load.

**Browsers.** Safari 16.4, Chrome 105 or Firefox 121. One that cannot draw the map still has the search and all words about a place.

## Files the website reads

Text is UTF-8, positions are `[longitude, latitude]`, codes are text. A file ending in `.gz` is packed. Paths are under `data/`. `ph` is the code of the country.

### Our own lists, CC0

`tools/site.js` takes them from `networks/`, so a change there counts at once.

- `ph/networks.json`: `{ country, name, checked, networks, ended, satellite, notes }`. A network is `{ id, name, codes, brands, generations, source }`, a brand `{ name, kind, also, was, source }`: `kind` is `sim` or `wifi`, `also` has other names that people type, and `was` is true for a brand that has moved to this network. `ended` has brands that stopped: `{ name, also, until, source }`. `satellite` has codes that never count.
- `ph/home.json`: `{ country, checked, providers, notes }`. A company is `{ name, also, how, uses, wide, area, parts, towns, closed, site, source }`. Its `notes` explain the fields.

### Places, CC BY 3.0 IGO (NAMRIA and PSA through OCHA) and MIT (James Faeldon)

- `ph/towns.json`: `{ edition, provinces: [names], towns: [[code, name, province index, [west, south, east, north], [other names]]] }`
- `ph/names.json`: `{ "<town code>": [[barangay code, name, old name], ...] }`. The old name is there only when the PSA lists one.
- `ph/town/<town code>.json`: `{ code, name, province, barangays: [{ code, name, center }], shapes: <GeoJSON FeatureCollection, feature id = barangay code> }`

The app reads `towns.json` (`edition`, `provinces`, and of each town the first four values) and `town/` (the codes, names and shapes of the barangays) too.

### Well-known areas, ODbL (OpenStreetMap)

- `ph/areas.json`: `{ about, areas: [{ name, also, town or province, box, osm }] }`, for names such as BGC and Cubao that are no town and no barangay.

### Estimate, CC0

The records are in the public domain. Only the edge of the land comes from the borders above and needs their credit.

- `ph/grid.json`: `{ about, until, world, left, top, width, height, networks: [{ id, name, cells, before2020 }] }`. A grid has one byte for each dot of about 600 m, in the projection of web maps, where the world is `world` dots wide. `cells` counts the hexagons with an answer, and `before2020` is the share of masts last heard before 2020.
- `ph/grid/<network id>.bin.gz` and `ph/grid/land.bin.gz`: read as a smooth curve, from 147.5 on "Good signal likely", from 50 on "4G likely", below that "Not enough records". `js/strength.js` and the shader in `js/layer.js` read them in the same way, so a colour and its word agree. A network with answers in less than a fifth of the land of the one that has the most gets only "mast recorded near here", because a gap in its records says nothing.

### 5G

- `ph/5g/facts.json`: `{ about, tests, sources, lists, closed }`.
  - `tests`, CC BY 4.0 (RTR-Netztest): `{ credit, url, licence, licenceUrl, until, towns: { "<town code>": { "<barangay code>": { "<network id or unknown>": "<newest month>" } } } }`
  - `sources`, what networks say, **theirs and not ours to license**: `[{ id, network, kind, who, publisher, url, month, barangays, unsure, only, towns, provinces }]`. `kind` is `list`, `streets`, `news` or `share`. `unsure` has towns in which a name on the list fits no barangay for certain. `only` says that a list names one island of a town. To withdraw a source, remove its entry.
  - `lists` has the address of each network's own list, and `closed` says why we do not use one: `list` or `website`.

### Speeds, CC BY-NC-SA 4.0 (Ookla)

`mobile` and `home` have the same files. A speed is `[download, upload, delay, tests, phones]` in Mbps and milliseconds. Never from fewer than 5 phones. The name of a square says where it is: each figure cuts a square into four.

- `ookla/<set>/about.json`: `{ months, credit, licence, licenceUrl, url, squares: [names of the files with squares] }`. `months` is written as the page shows it: "July to September 2026".
- `ookla/<set>/ph/town/<town code>.json`: `{ licence, town: speed or null, barangays: { "<code>": speed }, near: { "<code>": { km, speed } } }`. No file: nobody tested in this town.
- `ookla/<set>/far/ph.json` and `ookla/<set>/squares/<9 figures>.json`: `{ licence, squares: { "<key>": speed }, few: [keys with fewer than 5 phones] }`
- `ookla/works/works.json`: `{ about, from, to, credit, licence, licenceUrl, url, world, left, top, width, height }`, and `ookla/works/works.bin.gz`, in the frame of `ph/grid.json`: 2 is "here", 1 is "up to 2 km away".

### Reports, CC0

- `ph/results/<town code>.json`: `{ week, areas: { "<area>": { "<network id>": { label, sure, outage, n, people, last, inside, outside, powercut, showed5g } } } }`. `label` comes from `core/label.js`, `last` is a month, `inside` and `outside` are `{ label, sure, n }`, with `sure` never above `likely`, because the server does not say how many of those were typed. With `outage` the "none" votes were set aside, so the words count only the others. `showed5g` is `true` or `null`, as the server says it.
- `results/<resolution 3 cell>.json`: the same for hexagons. Only the downloads use it so far.

The page asks for results only when `config.json` names a server and an operator. A missing file means no answers there, not an error. `"pretend": true` in a results file means that `tools/pretend.js` made it: the page says so above the answers, and no release can be made from it.

### For the tools

- `index.json`: `{ made, method, countries: { ph: { name, bbox, reports, edition } }, results: { week, files }, sources: [{ id, name, licence, licenceUrl, url, date }] }`. The website does not read it.

What only the downloads need, such as the census, the marks for guessed borders and the older sightings, stays in `build/` and does not get into `data/`.

Each folder with its own licence has a `LICENSE.txt` that says what is under it, and the pages link to it: `ph/`, `ookla/` and `ookla/works/`.

## The rest of the world

The same page shows the rest of the world, with less: measured speeds, the estimate for each network, the nearest town, and 5G as a fact. There are no barangays, no borders and no names of regions on the map there. The Philippines keeps its own files, its own list and its own rules.

**Which networks.** [`networks/world.json`](../networks/world.json) is the gate: a code that is not on it is never shown. Lines with the same name are one network, also across a border. It has one line for each network, with a page that shows the name and the day on which that page was read. Anybody can correct a line.

**Where a network is shown.** Phones did not record every network in every place. A network with few records beside others with many would look weak, although only the records are thin. "Around here" is the hexagon of about 250 km2 in which a mast lies, and the six around it. A mast counts only

- when phones recorded at least 3 masts of the network around there, or at least 10 where the network is not at home. It is at home where a town in the hexagon lies in a country that uses its code, or, in a hexagon without a town, the nearest town does,
- when its answers cover at least a fifth of the area of the widest network there,
- when a country that uses its code is near: its outline or one of its towns touches one of these hexagons. Some records lie in a wrong part of the world,
- when Ookla has a speed test of the newest quarter in the same square of about 40 km. This is our own rule: we show no networks where Ookla gives out no tests.

The map is drawn with those masts only, and the buttons and the panel are read from the map. So the three always agree. `tools/world/signal.js` does it. Why 3 masts are enough in the countryside, and why not across a border, stands in [method.md](method.md#where-a-network-is-shown).

**In which country a place is.** In that of the nearest town, on the map as in the panel (`tools/world/countries.js`). An outline of a country misses parts of the coast, and there the map would say something else than the words. This decides where "Good signal likely" is never said, and where we show no networks because of a war.

**Countries that we leave out.** `leftOut` in `networks/world.json` has countries in which a war is fought or masts are targets. There we show no network, and no small square in which fewer than 5 phones ran a speed test. The records are open to everybody, so this protects little. But a map that says "here are the masts of this one network" makes it easier to look for them, and we do not want to be that map. **This is our own judgement and no measurement.** If you think that a country should be on this list or should not, open an issue and say what has changed there, with a source.

`untested` has the other countries whose networks we do not list: Russia, Belarus, Iran, Cuba and North Korea. From there Ookla gives out no speed tests any more, or never did, and we chose to show networks only where it does. **This is our own rule too.** It does not mean that there is no signal, and not that the estimate cannot be tested there: people in Russia, Belarus, Iran and Cuba do run RTR-Netztest.

**Where Ookla gives out nothing.** Whole countries and regions are no longer in Ookla's open data. No list says where: `tools/world/withheld.js` compares the newest quarter with the end of 2025, and the map says it in words of its own, not "too few tests". When exactly the tests stopped is not the same everywhere, so the page gives no date.

**Disputed places.** A town stands with its region and its country, also in a country at war. At a place that Natural Earth has on its list of disputed areas it stands with its name alone: Crimea, the West Bank, Gaza, Kashmir, Western Sahara, Abkhazia and so on. We take the whole list, with these exceptions, which keep their country: Belize, Ceuta, Gibraltar, Guyana, Israel, Kosovo, Mayotte, Melilla and Taiwan. Except in Ceuta and Melilla they stand without a region. `tools/world/geonames.js` has these exceptions and three small ones more: two islands in the Danube, and Baikonur, which is only leased.

**No such rule is neutral.** With ours, a town in Kosovo or Taiwan has its country beside it, and a town in Gaza or the West Bank does not. If you know a better rule, open an issue.

**The map of the Philippines** has the Philippine names: West Philippine Sea and Kalayaan. The background map also has the names that other countries give to the sea and the islands there, and lines for what each of them claims. `site/js/basemap.js` takes those out.

### Files of the world

Made by `npm run data:world`. The map is cut like every web map: a square of "size 16" is one of 2^16 x 2^16 around the world, and its name has 16 figures, as `squareKey` in `site/js/speeds.js` gives it. The first figures of the name are the name of the file.

A `.json.gz` is packed JSON. A `.bin.gz` is packed too and begins with four bytes (low ones first) that say how long the text behind them is. The text is JSON, the "head". Then come plain bytes, for squares row by row from the north west. In a list of bits the lowest one comes first.

**Public domain and CC0.** In `world/signal/`:

- `index.bin.gz`: `{ about, until, networks: [{ id, name, old }], tested, leftOut: [countries], untested: [countries], here: [names], fiveg: [names] }`. `old` is there when more than a quarter of the masts were last heard before 2020. A network that is only in `5g/`, because it is younger than the records, is there too, so that the page knows its name. `tested` says how often the estimate was right, in tenths, from `networks/world-tested.json`: `{ others: [from, to], number: { "<country>": 7 }, range: [countries], never: [countries] }`. In the countries of `never` the files do not have "Good signal likely" at all. Then lists of bits say which files there are: 8,192 bytes for `16/` (row x 256 + column), 2,048 for `towns/near/` (row x 128 + column), and for each network 128 for `14/` (row x 32 + column). `here` and `fiveg` name the files in `here/` and `5g/`.
- `here/<4 figures>.bin.gz`: which networks are shown around each square of size 12, `{ networks: [ids], sets: [[places in networks]] }`, and a number for each of the 256 x 256 squares, first all low bytes, then all high ones. From 1 on it is a place in `sets`, counted from 1. 0: phones recorded no 4G antenna there. 65534: they did, but we show no network. 65535: a country that we leave out. "Around" is the square and the eight that touch it, so a network can be on the list and have no answer at the place itself.
- `16/<8 figures>.bin.gz`: `{ networks: [ids] }`, and for each network a grid of 260 x 260 dots of size 16: those of the square, and 2 more on each side. It is read like `ph/grid/`.
- `14/<5 figures>/<network id>.bin.gz`: one network from farther away, 516 x 516 dots of size 14.
- `world/land.bin.gz`: 2048 x 2048 bits, 1 where there is land, and a little more.

**CC BY 4.0, GeoNames.**

- `world/zones.json`: `{ "<time zone>": [west, south, east, north] }`, a box around most people of the zone. East can be more than 180.
- `world/towns/near/<7 figures>.json.gz`: `{ regions: [[country, region]], towns: [[name, place in regions, latitude, longitude, people, number at GeoNames, 1 for a part of a town]] }`, with every town that is the nearest one for some place in the square, up to 100 km. A region `["", "", "<country>"]` stands at a disputed place: only the name of the town may be shown, and the third one is only for the tools.
- `world/towns/search.json.gz`: `{ of, writing: [names], unit, countries: [[country, "name;name", box]], regions: [[country, "name;name", number of towns, box]], towns: "name;name|name", lats, lons, people }`, for every country and all towns with 15,000 people or more. The first name is that of GeoNames, and the others are in the language of the country and in about 20 more. The towns stand in the order of the regions. `lats` and `lons` are whole numbers of 1/`unit` degree: the first one, then the step from the town before. `people` has one sign for each town: 15,000 x 1.07 to the power of its code less 48. A box is west, south, width and height in tenths of a degree, around most of the people. It is missing where most of them live in the town with this name.
- `world/towns/writing/<writing>.json.gz`: `{ of, names: [[place of the town in search.json.gz, names...]], countries: [[country, names...]] }`, for names in other writing. `of` has to be the same in both files. Chinese names that GeoNames has only with the older signs are there with the simple ones too.

**CC BY 4.0, RTR-Netztest.**

- `world/5g/<6 figures>.json.gz`: `{ "<number at GeoNames>": [[network id, newest month]] }`, for towns with a test on 5G within 5 km since January 2025. The file is that of the town. The id is `unknown` when none of the phones there told its network: iPhones never do.

**CC BY-NC-SA 4.0, Ookla.** `ookla/world/mobile/` and `ookla/world/home/`:

- `far.bin.gz` (1024 x 1024 squares of size 10), `12/<4 figures>.bin.gz` and `16/<8 figures>.bin.gz` (256 x 256 each) have a byte for each square. 0: too few tests. 1 to 5: the colour, from 5 phones or more. 6 to 10: fewer phones, and the colour of the smallest square around with 5 or more. 11: fewer, and none around. 12: Ookla gives out no tests here any more. 13: a wide area where many people live, and Ookla never had a test. The head of `far.bin.gz` has the `steps` of the colours. A file in `12/` or `16/` is there when `far.bin.gz` has 1 to 11 in it.
- After the map, a file in `16/` has numbers: for sizes 15 to 10 a byte for each square, 1 where it has some, and then for all of these squares download and upload (1/100 Mbps, two figures), tests and phones, three bytes each: first all low bytes, then the middle ones, then the high ones. Only squares from 0.9 to 11 km wide with 5 phones or more. The speed of a place is that of the smallest one around it with 10 phones, or else 5.

`world/LICENSE.txt` and `ookla/world/LICENSE.txt` have the credits.

## Countries

A country is `networks/<code>.json`, `data/<code>/`, its shape in `server/countries.json`, and, if somebody made the lists, `networks/home/<code>.json` and `networks/5g/<code>.json`. One website knows one country closely: `site/js/country.js` has its code, the box that the map shows first, and a line around it. The rest of the world is above. One server can take reports from several.

## Downloads

`tools/release.js` makes one folder for each licence, each with its own `LICENSE`, a `README.md` with a data dictionary, and `SHA256SUMS`:

| Folder | One row for | Licence |
| --- | --- | --- |
| `reports/` | each area and network with 5 phones or more. Not there until there are any | CC0 1.0 |
| `estimate/` | each hexagon and network with an answer, and each barangay and network, by code | CC0 1.0 |
| `estimate-world/` | each town of the world and network, and each network on our list, with its codes and source | CC0 1.0, the towns CC BY 4.0, GeoNames |
| `mozilla-2024/` | each hexagon and network that phones picked up, with the last year, without the countries that we leave out because of a war | Public domain |
| `5g-tests/` | each barangay, or town of the world, and network where a phone showed 5G, with the newest month | CC BY 4.0, RTR and GeoNames |
| `speeds-ookla/` | each barangay and each town, and each town of the world, on mobile internet and on Wi-Fi, with the number of tests and phones | CC BY-NC-SA 4.0, Ookla |
| `boundaries/` | each city, town and barangay, and the shapes of the barangays | CC BY 3.0 IGO and MIT |

In `estimate/`, a network with few records gets the answer `mast` and not `good` or `4g`, as on the page. A hexagon that is missing means "we do not know". That also keeps the outline of the land, which has another licence, out of this folder. In `speeds-ookla/`, the last column is `effective_phones`: how steady the average is, and no count of phones.

The tables of the world are read from the finished files in `data/`, at the middle of each town and with the functions of the page (`tools/world/tables.js`), so they cannot say anything else than the page. The Philippines is not in them. Two things differ: a town without a speed of its own has no row, although the page names the nearest place that has one, and a country at war never has a network, although near its border the page names those of the other side. `unknown` is "Not enough records". It is not called `none`, because in `reports/` that means no signal.

What networks say about 5G is not in the downloads, and neither are the well-known areas.

`tools/release-check.js` fails the release if a row breaks a promise above, if a row or a column stands in the wrong folder, or if there is a date finer than a month, an unknown area, a position that is not the middle of a town, a network in a country that we leave out, a token, an antenna number, or a made-up report.

## Android app

Kotlin, Android 11 (API 30) and up, no Google services. It measures while its owner has the survey running, with a notification, and never by itself in the background.

Every sample, for each active SIM, goes through one pure function that returns `service`, `none`, `emergency`, `roaming`, `satellite` or `skip`. `skip` covers everything we cannot be sure of: airplane mode, no SIM, location off, permission missing, a stale reading, a fake position, less than 60 seconds without its network, a network chosen by hand, or a SIM that is not on its network although the phone hears a good cell of it (-108 dBm or better). The rows of `ServiceState.getNetworkRegistrationInfoList()` on the cellular side decide, not `getState()`, which can say "in service" over Wi-Fi calling. An empty cell list is never "no signal".

**5G.** The same function says `showed5g` when the SIM is registered on 5G (SA), or when it is registered on 4G, Android shows 5G for it, and there is a fresh SS-RSRP of a 5G cell (NSA). The level stays the one of the network that carries the SIM: with NSA that is the 4G.

- Android tells what it shows only to a `TelephonyCallback.DisplayInfoListener` (Android 12 and up). The app has one for each SIM while a survey runs, each on its own `createForSubscriptionId()`. [Since Android 12](https://developer.android.com/reference/android/telephony/PhoneStateListener#LISTEN_DISPLAY_INFO_CHANGED) this needs no permission. Android 11 has only an older kind of listener. We could not try that one and left it out, so there only SA is noticed.
- `OVERRIDE_NETWORK_TYPE_NR_NSA` and `OVERRIDE_NETWORK_TYPE_NR_ADVANCED` mean 5G. The first one also comes when 5G is only possible: ["has E-UTRA-NR Dual Connectivity(EN-DC) capability or is currently connected"](https://developer.android.com/reference/android/telephony/TelephonyDisplayInfo#OVERRIDE_NETWORK_TYPE_NR_NSA). That is why the SS-RSRP must be there too. What would settle it, `NetworkRegistrationInfo.getNrState()`, is hidden from apps.
- The two together are still no proof of a connection. An SS-RSRP from `SignalStrength`, or from a cell without a connection status, only says that the phone measured a 5G cell. So the texts say "showed 5G", and that it can sometimes be wrong. The stricter rule would be to count only a 5G cell with `CONNECTION_SECONDARY_SERVING` (["UE is connected to cell for data"](https://developer.android.com/reference/android/telephony/CellInfo#CONNECTION_SECONDARY_SERVING)). We do not know which phones report that, and those that do not would never count. The test on real phones in `android/README.md` decides.
- `OVERRIDE_NETWORK_TYPE_LTE_CA` and `OVERRIDE_NETWORK_TYPE_LTE_ADVANCED_PRO` are 4G, whatever the phone calls them on the screen.
- When it does not say `showed5g`, the app says nothing about 5G, not "no 5G".

`emergency` counts as `none` for the SIM's own network. `roaming` and `satellite` stay on the phone, where the owner can see them, and never vote. `none` counts only if the same SIM was registered on its network within 7 days before or after. For this the app notes in which hours each SIM was on its own network, during a survey and when the app is opened.

Positions stay in the app's own storage, where the owner can see, export and delete them. With sharing on, votes go out through WorkManager after the survey, when there is a connection, one place per request, in random order. Turning sharing on also sends, at once, votes from what was measured in the 52 weeks before; the consent text says so. During a survey nothing is sent except deletions, because a request would show where the phone is now. Before the app sends to another server, everything on the old one has to be deleted. The owner can mark places never to measure, such as home, and can delete everything that was sent.

## What we do not do yet

- Draw reports on the map. They stand in words at the place. The downloads have them by hexagon.
- Show barangays or villages of a second country. Reports from hexagons there already work.
- An iPhone app: iPhones do not tell apps the signal strength.
- Speed tests of our own, comments, photos.

And what we do not want: a speed for one company, 5G as a layer of the map, or a ranking. The first is in no open data. The second would show who publishes a list, not who has 5G.
