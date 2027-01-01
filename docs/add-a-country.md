# Country data

All countries use the same worldwide data: average speeds, estimated 4G signal per network, towns, and 5G detected in speed tests. The Philippines also has barangay borders, SIM brands, published 5G locations and home internet providers.

## A network is wrong

Networks outside the Philippines are listed in [`networks/world.json`](../networks/world.json), with one line per network and country:

```json
{"name": "Tigo", "countries": ["CO"], "codes": ["732-103", "732-111", "732-123"], "source": "https://...", "checked": "2026-12-31", "note": "732-123 was Movistar until October 2026."},
```

| Field | Value |
| --- | --- |
| `name` | The name customers see today on the phone, SIM or bill, up to 20 characters. Don't use the parent company's name |
| `countries` | [ISO codes](https://en.wikipedia.org/wiki/ISO_3166-1_alpha-2) of the countries where the network uses these codes |
| `codes` | MCC and MNC, separated by a hyphen, without leading zeros in the MNC |
| `source` | A public page that shows the name, preferably the network's own. The regulator or a news article also works. "seen on phones" means the name came from speed tests and still needs a link |
| `checked` | The date you read the source |
| `note` | Optional, but required if two networks share a code |

To change it on GitHub:

1. Open [the file](../networks/world.json) and click the pencil icon. GitHub creates a fork for you.
2. Search for the country code in quotes, such as `"CO"`.
3. Edit the line:
   - Renamed network: change `name`, then move the line so the list stays in alphabetical order.
   - Closed network: delete the line. If another network took over the towers, add the codes to its line, with a note.
   - Missing network: add a line. Look up the codes in the [ITU list](https://www.itu.int/dms_pub/itu-t/opb/sp/T-SP-E.212B-2023-PDF-E.pdf) or [Android's carrier list](https://android.googlesource.com/platform/packages/providers/TelephonyProvider/+/refs/heads/android17-qpr2-release/assets/latest_carrier_id/). Virtual operators (MVNOs) aren't included, because they use another network's towers.
4. Commit the change, open a pull request and describe what happened to the network.

The tests check the format, and a maintainer checks the source. Changes show up on the map after the next data build.

You can run the format check locally in under a second. It doesn't need the data:

```sh
npm ci
node --test test/world/networks.test.js
```

If you'd rather not edit the file, [open an issue](../../../issues/new?template=wrong-network.yml).

### Excluded networks

Some entries are left out. They're listed at the top of `world.json`:

- `leftOut`: countries with an armed conflict or attacks on cell towers
- `untested`: countries where Ookla doesn't publish speed data
- `notListed`: individual networks, each with a reason

[design.md](design.md#the-rest-of-the-world) explains the rules for countries and how to propose a change.

## Other errors

[Open an issue](../../../issues/new?template=wrong-result.yml) with the name of the town, what the map shows and what you know about the place. Don't include an address.

| Data | How it gets fixed |
| --- | --- |
| Networks | Edit the list, as described above |
| Estimated 4G signal | It's calculated from old tower records, so single places can't be corrected. If the same error shows up in many places, the method needs fixing. Please report it |
| Speeds | Averages published by Ookla, shown unchanged |
| Town names and locations | Edit them on [GeoNames](https://www.geonames.org). The next data build picks up the change |
| Streets | Edit them on [OpenStreetMap](https://www.openstreetmap.org) |

## 5G in your town

5G data outside the Philippines comes from [RTR-Netztest](https://www.netztest.at/en/), a speed test app by the Austrian regulator. It has been used in more than 100 countries, and the results are open data. If a phone shows 5G during a test within 5 km of a town's center, the map lists the network and month after the next data build.

RTR publishes the time and location of every test, so don't run it at home.

## Add full data for a country

So far only the Philippines has this level of detail, and parts of the code assume it. Adding another country takes weeks. Please [open an issue](../../../issues/new?template=new-country.yml) before you start.

| Data | Source | Status |
| --- | --- | --- |
| Towns and villages with codes and borders | An official file whose license allows any use, including commercial | [`tools/places.js`](../tools/places.js) only reads the Philippine files. Another country needs its own script that writes the files described in [design.md](design.md#file-formats) |
| SIM brands, and support in the app and server | The networks' websites and the regulator | See [Networks for the app and server](#networks-for-the-app-and-server) |
| Published 5G locations | The networks' websites and news articles | `tools/fiveg.js` reads `networks/5g/<code>.json`. [`tools/lib/lists.js`](../tools/lib/lists.js) only supports two Philippine lists |
| Home internet providers | The providers' websites | `networks/home/<code>.json` |
| A page for the country | | [`site/js/country.js`](../site/js/country.js) supports one country, with its bounding box and outline |

### Networks for the app and server

The Android app and the report server read one file per country. Neither is in use yet, so you only need this if you plan to run them. The steps use Nepal as an example, whose files aren't in the repository. They need a local clone with `npm ci` already run.

#### 1. Collect the facts

Each one needs a link to its source.

- Networks with their own towers. The regulator is the best source. Nepal's publishes a [monthly report](https://www.nta.gov.np/page/mis-pdf), which lists two mobile operators for November 2026: Ncell and Nepal Doorsanchar, [known as Nepal Telecom](https://www.ntc.net.np/about-us).
- Brands that run on each network. List a brand under the network it uses, as with TNT on Smart in the Philippines.
- SIM codes. Compare the two lists linked [above](#a-network-is-wrong). If they disagree and you can't find out why, mention it in `notes`. Ncell isn't in the ITU list.

#### 2. Write the country file

The file name is the two-letter country code, here `networks/np.json`. This example only has the first network:

```json
{
  "country": "np",
  "name": "Nepal",
  "checked": "2026-12-29",
  "networks": [
    {
      "id": "ncell",
      "name": "Ncell",
      "codes": ["429-02"],
      "brands": [
        { "name": "Ncell", "kind": "sim", "also": [], "source": "https://www.nta.gov.np/uploads/contents/MIS%20Mangsir_2083.pdf" }
      ],
      "generations": ["2g", "3g", "4g"],
      "source": "https://www.nta.gov.np/uploads/contents/MIS%20Mangsir_2083.pdf"
    }
  ],
  "satellite": [],
  "notes": ["The ITU list of 2023 doesn't include 429-02. The code is from Android's list."]
}
```

| Field | Value |
| --- | --- |
| `networks` | Sorted by `id` |
| `id` | Lowercase letters, digits and `-`, unique across all countries. It's part of every report, so it can't change later |
| `codes` | Strings. Unlike in `world.json`, keep the leading zero, as on the SIM |
| `brands` | The name on the SIM or box. `kind` is `sim`, or `wifi` for a home router with a SIM. `also` lists other names people search for. Add `"was": true` for a brand that has been merged into the network |
| `generations` | Which of 2G, 3G, 4G and 5G the network runs. Older tower records of any other type are discarded as errors |
| `satellite` | Codes of satellite networks. They never count as ground signal |
| `notes` | Anything you aren't sure about |

#### 3. Add the country's area

The server only accepts reports from hexagons that touch an enabled country, so it needs the country's outline as GeoJSON. OCHA has files for many countries. For Nepal, download `npl_admin_boundaries.geojson.zip` from [this page](https://data.humdata.org/dataset/cod-ab-npl), unzip it and run:

```sh
node server/make-countries.js np npl_admin0.geojson
```

It prints `np: 117 hexagons` and adds them to `server/countries.json`. Open that file and insert these lines above the country's hexagons:

```json
 "np": {
  "source": "npl_admin0.geojson in npl_admin_boundaries.geojson.zip, https://data.humdata.org/dataset/cod-ab-npl. CC BY 3.0 IGO.",
  "place": "^$",
  "town": "^$",
```

`place` and `town` are regular expressions for official place codes. `^$` matches nothing, which is correct until the country has place data. Then add the country to the list at the top of `server/app.js`, next to `ph`.

#### 4. Test it

`npm test` checks all country files for duplicate codes and IDs, and for missing parts of step 3. Then start a server that only accepts reports from Nepal:

```sh
COUNTRIES=np OPEN=yes OPERATOR_NAME=me OPERATOR_EMAIL=me@example.org node server/node.js
```

In a second terminal, send a report from Pokhara:

```sh
curl http://127.0.0.1:8080/v1/votes -d '{"v": 1, "consent": 1, "votes": [{
  "token": "00000000000000000000000000000001", "area": "h8:883c33b5b3fffff", "network": "ncell",
  "kind": "person", "week": 2973, "level": 3}]}'
```

The response is `{"saved":1}`. With `"network": "globe"` the server rejects it, because Globe isn't in Nepal.

Week 2973 is in December 2026, and reports can be up to a year old. To get the current week number:

```sh
node -e "import('./core/week.js').then((w) => console.log(w.weekOf(w.localDate())))"
```

#### 5. Open a pull request

Include `networks/np.json`, `server/countries.json` and `server/app.js`. Every link gets checked.

Merging the files doesn't enable the country on any server. Collecting reports is subject to local law, so each operator checks the rules before adding a country to `COUNTRIES`. [launch.md](launch.md) covers the Philippines.
