# Help with your country

The map has the whole world, but it comes from one country, the Philippines. You know yours better. The things that help most come
first here, and they are small.

| What you see | What to do | What it needs |
| --- | --- | --- |
| A network has an old or wrong name, has closed, or is missing | [Correct one line](#a-network-is-wrong) | A browser and a page that shows it |
| The map says something wrong at a place | [Tell us where](#the-map-is-wrong-at-a-place) | The name of the town |
| We know no 5G in your town, and your phone shows it | [Run one test](#5g-in-your-town) | A phone with 5G |
| Your country should have villages, 5G and companies, as the Philippines has | [Read what that takes](#a-country-as-complete-as-the-philippines) | Weeks. Open an issue first |

## A network is wrong

All networks outside of the Philippines are in one list, [`networks/world.json`](../networks/world.json), with one line for each network
and country:

```json
{"name": "Tigo", "countries": ["CO"], "codes": ["732-103", "732-111", "732-123"], "source": "https://...", "checked": "2026-12-31", "note": "732-123 was Movistar until October 2026."},
```

| Part | What stands there |
| --- | --- |
| `name` | The name that customers know today: the one on the phone, the SIM or the bill. Not that of the company behind it. At most 20 letters |
| `countries` | The [two letters](https://en.wikipedia.org/wiki/ISO_3166-1_alpha-2) of each country in which the network uses the codes |
| `codes` | How phones know the network: the number of the country, `-`, and the number of the network without zeros in front |
| `source` | A page where everybody can see that name. Best is the network's own page, else the regulator or a newspaper. Some lines say "seen on phones": there the name comes from speed tests. A link is better |
| `checked` | The day on which you read that page |
| `note` | Only when the next reader should know something. Always when two networks share a code |

You need no program for this:

1. Open [the list](../networks/world.json) on GitHub and press the pencil, *Edit this file*. GitHub makes a copy that is yours.
2. Find your country: press Ctrl+F and type its letters in quotes, such as `"CO"`.
3. Change the line:
   - **The name is old or wrong:** write the new one. The list goes by the alphabet, so move the line to its new place.
   - **The network has closed:** take the line out. If another network goes on with its masts, put the codes into the line of that one, with a note.
   - **A network is missing:** add a line. Its codes are in the [list of the ITU](https://www.itu.int/dms_pub/itu-t/opb/sp/T-SP-E.212B-2023-PDF-E.pdf),
     the United Nations agency for telecommunication, or in
     [the one inside Android](https://android.googlesource.com/platform/packages/providers/TelephonyProvider/+/refs/heads/android17-qpr2-release/assets/latest_carrier_id/).
     Take networks with masts of their own. A brand that uses the masts of another network is not in the list.
4. Press *Commit changes*, and then *Create pull request*. Say in one sentence what happened to the network.

A test then looks at the form of the line, and says which one is wrong and why. We open your source. **The map shows the change when we
make its data again**, and not at once.

Do you have the code on your computer? Then you can run the same test there, in less than a second. It needs no data:

```sh
npm ci
node --test test/world/networks.test.js
```

Would you rather not edit anything? [Tell us](../../../issues/new?template=wrong-network.yml) instead.

**Some countries have no line on purpose.** `leftOut` at the top of the list has those in which a war is fought or masts are targets,
and `untested` those from which Ookla gives out no speed tests. Both are our own rules. [design.md](design.md#the-rest-of-the-world) says
why, and what to do if you see it differently. A few networks are missing on purpose too: `notListed` has them, each with its reason.

## The map is wrong at a place

[Tell us](../../../issues/new?template=wrong-result.yml) the name of the town, what the map says, and what you know. We never need an address.

What happens then depends on what is wrong:

- **A network:** we can correct it, as above.
- **The estimate:** it comes from old records, so nobody can correct a single place. But when the same thing is wrong in many places, the
  method is wrong, and that we want to know.
- **A speed:** it is an average of other people's tests, and we give it out as it is.
- **The name of a town, or where it lies:** it comes from [GeoNames](https://www.geonames.org), where everybody can correct it. We take
  a new list from there when we make the data again.
- **A street:** it comes from [OpenStreetMap](https://www.openstreetmap.org), where everybody can correct it too.

## 5G in your town

What we know about 5G abroad comes from speed tests with [RTR-Netztest](https://www.netztest.at/en/), an app of the Austrian regulator.
People have used it in more than 100 countries, and its results are open data. When a phone shows 5G in such a test within 5 km of the middle of a town, the map
says so with the network and the month, once we have made the data again.

**The open data of RTR says where and when each test was made.** So run it in the middle of the town, and not at home.

## A country as complete as the Philippines

For every country there are measured speeds, an estimate for each network, the nearest town, and 5G where a phone showed it. The Philippines
also has villages with borders, every brand on a SIM, what the networks say about 5G, and companies for home internet. Nobody has done this for
a second country yet, so expect surprises, and open [an issue](../../../issues/new?template=new-country.yml) first.

| What | Where it comes from | What there is |
| --- | --- | --- |
| Towns and villages with codes and borders | An official file with a licence that lets anyone use it, also to make money | **Nothing ready.** [`tools/places.js`](../tools/places.js) reads the files of the Philippines only. Another country needs its own script that writes the [same files](design.md#places-cc-by-30-igo-namria-and-psa-through-ocha-and-mit-james-faeldon) |
| Brands, and the app and reports | Their own pages, and the regulator | [The recipe below](#networks-for-the-app-and-for-reports) |
| What networks say about 5G | Their own pages and newspapers | `tools/fiveg.js` reads `networks/5g/<code>.json`. [`tools/lib/lists.js`](../tools/lib/lists.js) knows only two Philippine lists |
| Home internet companies | Their own pages | `networks/home/<code>.json` |
| A page that knows the country closely | | [`site/js/country.js`](../site/js/country.js) has the one country, its box and a line around it. A second one beside it is more work |

### Networks for the app and for reports

The Android app and the server for reports know a country by a file of its own. Neither is in use yet, so this helps only somebody who wants to
run them. We use Nepal as the example, because it is short: two networks, and a regulator that counts their customers every month. Every command
here was run with these files on 31 December 2026. Nepal's file itself is not in the project.

You need [Node](https://nodejs.org) 22.13 or newer, a copy of this repository, and `npm ci` run once in its folder.

**1. Find the facts**, each with a link.

- *Which networks have their own masts?* The regulator is the best source. Nepal's publishes a
  [report every month](https://www.nta.gov.np/page/mis-pdf). The one for November 2026 lists two companies with mobile customers: Ncell and Nepal
  Doorsanchar, [which people know as Nepal Telecom](https://www.ntc.net.np/about-us).
- *Which brands run on them?* Some brands sell SIMs but use the masts of another network. In the Philippines, TNT is a brand on Smart. Put
  every brand under the network it uses.
- *Which codes do their SIMs have?* Compare the two lists from [above](#a-network-is-wrong). If they do not agree and you cannot find out why, write
  that in `notes`. Ncell, for example, is not in the list of the ITU.

**2. Write the file.** The name is the two-letter code of the country: `networks/np.json`.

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
    },
    {
      "id": "ntc",
      "name": "Nepal Telecom",
      "codes": ["429-01", "429-03"],
      "brands": [
        { "name": "Nepal Telecom", "kind": "sim", "also": ["Nepal Doorsanchar"], "source": "https://www.nta.gov.np/uploads/contents/MIS%20Mangsir_2083.pdf" }
      ],
      "generations": ["2g", "3g", "4g"],
      "source": "https://www.nta.gov.np/uploads/contents/MIS%20Mangsir_2083.pdf"
    }
  ],
  "satellite": [],
  "notes": [
    "The ITU list of 2023 has only 429-01. The other two codes are from Android's list."
  ]
}
```

- `id`: small letters, digits and `-`. No other country may have the same one. It goes into every report, so it can never change.
- `codes`: text in quotes, and here with the zero in front, as a SIM has it.
- `brands`: what stands on the SIM or the box. `kind` is `sim`, or `wifi` for a box at home with a SIM inside. `also` has other names that people
  type. A brand that has moved to this network gets `"was": true`.
- `generations`: which of 2G, 3G, 4G and 5G the network has. Older sightings of another kind are taken for mistakes and left out.
- `networks`: sorted by `id`.
- `satellite`: codes of networks that work through satellites. We never count them as signal from the ground.
- `notes`: what you are not sure of.

**3. Say where the country is.** The server takes a report only if its hexagon touches a country that is switched on. For that it needs the shape of
the country as a GeoJSON file. OCHA, a part of the United Nations, has one for many countries. Nepal's is on
[this page](https://data.humdata.org/dataset/cod-ab-npl): take `npl_admin_boundaries.geojson.zip` and unpack it.

```sh
node server/make-countries.js np npl_admin0.geojson
```

It prints `np: 117 hexagons` and adds them to `server/countries.json`. Open that file and write three lines above the hexagons of your country:

```json
 "np": {
  "source": "npl_admin0.geojson in npl_admin_boundaries.geojson.zip, https://data.humdata.org/dataset/cod-ab-npl. CC BY 3.0 IGO.",
  "place": "^$",
  "town": "^$",
```

`place` says what an official place code looks like, and `town` which of them are towns. `^$` fits nothing, so there are only hexagons. That is right
until the country has places. Then add the country to the list at the top of `server/app.js`, next to `ph`.

**4. Try it.** `npm test` looks at every country file, and says so when a code or an id is there twice, or when you forgot something in step 3. Then
start a server on your own computer that takes reports from Nepal and from nowhere else:

```sh
COUNTRIES=np OPEN=yes OPERATOR_NAME=me OPERATOR_EMAIL=me@example.org node server/node.js
```

This is a report from Pokhara. Send it from a second window:

```sh
curl http://127.0.0.1:8080/v1/votes -d '{"v": 1, "consent": 1, "votes": [{
  "token": "00000000000000000000000000000001", "area": "h8:883c33b5b3fffff", "network": "ncell",
  "kind": "person", "week": 2973, "level": 3}]}'
```

The answer is `{"saved":1}`. Try it with `"network": "globe"`, and the server refuses, because Globe is not in Nepal.

2973 is a week in December 2026. The server takes reports up to a year old. This prints the number of the week we are in:

```sh
node -e "import('./core/week.js').then((w) => console.log(w.weekOf(w.localDate())))"
```

**5. Send it.** Open a pull request with `networks/np.json`, `server/countries.json` and `server/app.js`. We look at every link.

**A country in this repository is not yet a country on a server.** Taking reports from people is something the law of their country has rules for. The
operator of a server switches a country on in `COUNTRIES` after checking them. [launch.md](launch.md) says what that means in the Philippines.
