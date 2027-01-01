# Methodology

How the 4G estimate, the speeds and the 5G data are made, and how the estimate compares with measurements on real phones. To rebuild everything, see [data.md](data.md#building-the-data).

## Data sources

| Source | Used for | Period |
| --- | --- | --- |
| [Mozilla Location Service](https://archive.org/details/MLS_Full_Cell_Export_Final) | Tower positions | Until March 2024 |
| [Speedtest by Ookla](https://github.com/teamookla/ookla-open-data) | Speeds | July to September 2026 |
| | Mobile data works here | October 2025 to September 2026 |
| [RTR-Netztest](https://www.netztest.at/en/interface), Austrian regulator | Validation, 5G detections | 2018 to 2026 |
| [Arcep](https://data.arcep.fr/mobile/), French regulator | Fitting, validation | 2019 to 2026 |
| [State of Vermont](https://geodata.vermont.gov/) | Validation | 2024 and 2025 |

Versions and checksums are in [`tools/sources.json`](../tools/sources.json), licenses in [LICENSE-DATA.md](../LICENSE-DATA.md).

## Signal model

Mozilla's export has the average position at which phones heard each cell. [`tools/masts.js`](../tools/masts.js) groups the 4G cells of a tower by eNodeB number and averages their positions without the outliers. Towers are skipped if half of their cells are more than 3 km from that point.

The distance to a tower, in km, includes the uncertainty of its position. `samples` is how often phones heard the tower, and `spread` is the median distance to its cells. Signal strength follows the log-distance path loss model:

```
d    = sqrt(km² + 0.35² + 4² / samples + (0.2 × spread)²)
RSRP = -99 - 17.6 × log10(d) dBm
```

The coefficients were fitted to Arcep's measurements. The current fit in `proof/france.js` is -99 dBm at 1 km and 17.0 dB less at ten times the distance. The model still uses 17.6, from before towers with widely spread cells were excluded. The difference moves the outer limit by less than 0.2 km.

-98, -108 and -118 dBm are the limits for 4, 3 and 2 bars on a standard Android phone, called strong, good and fair below. Phones in the Philippines measured a median of 7 dB less than the model, so the labels are one step lower:

| Label | Model | Distance `d` |
| --- | --- | --- |
| Good signal likely | Strong | Up to about 0.9 km |
| 4G likely | Good | Up to about 3.2 km |
| Not enough data | Fair or worse, or no tower | Farther |

The constants are in [`tools/lib/strength.js`](../tools/lib/strength.js) and are the same for every network and country. [`tools/estimate.js`](../tools/estimate.js) applies them to hexagons of about 0.7 km² and smooths the result for the map. In 15 of more than a million cases, the two differ at the center of a hexagon.

A Philippine network with estimates for less than a fifth of the land of the widest one only gets "Tower nearby". Currently that's DITO.

### Tower selection outside the Philippines

Volunteers recorded some networks far less than others, and those would look like they had poor coverage. [`tools/world/signal.js`](../tools/world/signal.js) checks the area around each tower (its hexagon of about 250 km² and the six neighbors) and uses the tower if:

- at least 3 towers of the network were recorded there, or 10 outside its home countries (judged by the towns in the hexagon, or the nearest one)
- the network's estimates cover at least a fifth of the land that the widest network covers there
- a country that uses the code is nearby, since some records are in the wrong part of the world
- Ookla has a speed test from the newest quarter in the same square of about 40 km

Requiring 10 towers everywhere left large parts of Texas, Canada, Brazil and Vermont empty. With fewer than 10 towers around, "Good signal likely" was right in 78% of 457 places, compared with 81% elsewhere in the same countries. For "4G likely" it was 65% of 2,012 places, compared with 67%.

## Validation

A place is one network in one hexagon of about 0.7 km². Each phone model counts once per place.

### Philippines

[`proof/philippines.js`](../proof/philippines.js) uses 1,766 RTR-Netztest results from 694 places. The method was developed on 280 of them. The other 414 were held back, split by areas of about 250 km². The table shows the held-back places, with 95% Wilson intervals in parentheses.

| Label | Places | Strong | Strong or good | Fair or better | On 4G |
| --- | --- | --- | --- | --- | --- |
| Good signal likely | 157 | 33% (26 to 41) | **67%** (59 to 74) | 92% (86 to 95) | 96% (91 to 98) |
| 4G likely | 127 | 17% (12 to 25) | 45% (37 to 54) | 83% (76 to 89) | **91%** (84 to 95) |
| Not enough data | 130 | 23% (17 to 31) | 41% (33 to 49) | 81% (73 to 87) | 94% (88 to 97) |

- In the first 280 places, strong or good was 70%, 44% and 52%.
- 98% of the places were tested with one phone model, and 62% with a single test.
- The held-back half wasn't fully blind. Someone on the project had seen all the places and noticed that the first labels were too optimistic.
- "Good signal likely" was right in 82% of 73 places for Globe, 55% of 77 for Smart and 43% of 7 for DITO, which only gets "Tower nearby" on the map. In the first half it was 71% of 55 for Globe and 68% of 44 for Smart. The size and cause of the difference are unknown, and the places weren't sampled to compare networks.

### Other countries

[`proof/world.js`](../proof/world.js) uses RTR-Netztest results from April 2022 to September 2024. Since 40% of the places are in Austria, the table shows the median country, with the range of the middle 80% in parentheses. It only includes countries with at least 100 independent places, which differ in network, phone model or area.

| Label | Places | Strong or good | On 4G |
| --- | --- | --- | --- |
| Good signal likely | 54,222 | **76%** (60 to 88) | 98% (91 to 99) |
| 4G likely | 62,204 | 57% (43 to 74) | **97%** (89 to 99) |
| Not enough data | 20,927 | 47% (38 to 57) | 95% (85 to 98) |

- "Good signal likely" was right in 94% of the places in Indonesia, 73% in Germany and 56% in Mexico. The map shows each country's own rate, rounded to tenths, from [`networks/world-tested.json`](../networks/world-tested.json). One half of a country predicts the other to within 3.2 points on average. A single rate for all countries would be off by 9.0 points.
- Countries with fewer than 100 independent places get the range of the others, 6 to 9 out of 10. So do Bulgaria and Finland, where one phone model made up 66% and 94% of the places.
- In Angola, Argentina, Bolivia, the Dominican Republic, Mozambique and Nigeria, the label was right in only 32% to 50% of 10 to 32 places. The map shows "4G likely" there instead. This rule was added after seeing the results.
- Labeling every place "good" would be right 12.5 points less often. Labeling the same number of places by distance to the nearest tower of any network would be right 1.5 points less often.
- Tests from Cambodia, Indonesia, Laos, Malaysia, Myanmar, Singapore, Taiwan, Thailand and Vietnam had been looked at during development.

### France

[`proof/france.js`](../proof/france.js) uses Arcep's measurements, in areas that weren't used for fitting. The islands are Martinique, with French Guiana.

| Label | Where | Places | Strong or good | No 4G |
| --- | --- | --- | --- | --- |
| Good signal likely | Mainland | 10,415 | 89% | 1% |
| Good signal likely | Islands | 714 | 92% | 1% |
| 4G likely | Mainland | 13,171 | 73% | 2% |
| 4G likely | Islands | 1,346 | 76% | 8% |

Arcep measures outdoors and in cars, and phones in France recorded the towers more often than in the Philippines.

### Vermont

Phones without a connection can't submit an RTR-Netztest result. The state of Vermont drove its roads in 2024 and 2025 and also logged failed tests, which [`proof/vermont.js`](../proof/vermont.js) compares with the estimate:

| Label | Places | Some 4G | Internet worked |
| --- | --- | --- | --- |
| Good signal likely | 407 | 100% | 99% |
| 4G likely | 1,356 | 96% | 88% |
| Not enough data | 3,486 | 73% | 55% |

No open dataset like this was found for Africa, Asia or Latin America, so it's unknown how often "4G likely" is wrong there.

### Accuracy over time

"Good signal likely" wasn't clearly less accurate from October 2025 to November 2026 than before in any of the 14 countries with enough tests. In mainland France it was right in 91% of the places in 2020, 75% in 2023 and 83% in 2026, but all places moved the same way, whatever their label (78%, 60% and 68%).

The share of missing towers does grow. [`proof/records.js`](../proof/records.js) looks up the towers that phones used. In Germany, the export had 96% of them from 2022 to March 2024, and 87% since October 2025. In Thailand it went from 53% to 11%. Renumbered towers count as missing.

## Comparing networks

The labels can't be used to compare networks. Where two networks were measured in the same place and have different labels, the better label belonged to the stronger signal only slightly more often than chance (50%):

| Measured by | Cases | Better label was right |
| --- | --- | --- |
| RTR-Netztest, Austria | 10,053 | 56% (55 to 57) |
| RTR-Netztest, Finland, mostly one phone model | 6,509 | 53% (52 to 55) |
| RTR-Netztest, all other countries | 1,918 | 55% (52 to 58) |
| Arcep, mainland France | 12,286 | 59% (58 to 61) |
| Arcep, Martinique and French Guiana | 666 | 66% (61 to 70) |

[`proof/pairs.js`](../proof/pairs.js) looks at possible causes:

- Outside Austria and Finland, it was 54% for tests on the same day and 57% for tests more than half a year apart. With one phone model it was 54%, with two 56%.
- Real tests predict each other better. In Austria, tests from other days picked the stronger network in 70% of the cases, and tests with other phone models in 62%.
- Missing failures don't explain it. In Vermont, only one of two networks had internet in 196 cases, and it had the better label in 62% (48 to 75).
- The Philippines has only 13 such cases, and the better label was right in 9.

## Mobile data works here

Ookla publishes the squares of about 600 m in which people ran Speedtest on mobile data, without the network. A square is marked if it or one of the eight around it averaged 1 Mbps or more, and as nearby up to 2 km away. The rule is in [`tools/lib/squares.js`](../tools/lib/squares.js). [`proof/works.js`](../proof/works.js) tests it against Arcep's measurements.

## Speeds

[`tools/speeds.js`](../tools/speeds.js) averages Ookla's squares for each barangay and town, weighted by tests and overlap. Averages from fewer than 5 devices aren't published. [`proof/speeds.js`](../proof/speeds.js) shows how much the same square changes from one quarter to the next, as a factor:

| Devices in the square | 1 | 2 | 3 | 4 | 5 to 6 | 7 to 9 | 10 to 14 | 20 to 29 | 50 to 99 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Median | 2.26 | 1.91 | 1.72 | 1.65 | 1.55 | 1.45 | 1.34 | 1.24 | 1.14 |
| One in ten, at least | 10.2 | 5.7 | 4.4 | 3.7 | 3.1 | 2.5 | 2.2 | 1.8 | 1.4 |

There's no clear step at 5. It's the same minimum as for [signal reports](reports.md).

If a few devices ran most of the tests, the average is less reliable than the device count suggests. The map and the tables use Kish's effective sample size, which can be lower than Ookla's count.

## 5G

[`tools/fiveg.js`](../tools/fiveg.js) collects two kinds of data and keeps them apart.

**Detected by phones:** RTR-Netztest has 103 tests with 5G in the Philippines, from May 2021 to August 2026. The network comes from its code, its name or a Philippine SIM, in that order, and is otherwise unknown. Only the barangay, network and newest month are published, and nothing for barangays with fewer than 50 people.

**Published by networks:** [`networks/5g/ph.json`](../networks/5g/ph.json) has the sources, read on December 30 and 31, 2026.

- [DITO's list](https://dito.ph/network-coverage/5g) has 660 barangay names. 642 match exactly one barangay, and the other 18 are marked as uncertain.
- [TM's street lists](https://www.tmtambayan.ph/5g) (a Globe brand) are only used for the towns.
- News articles are searched the same way for all three networks.
- Globe's website blocks automated access, and [Smart's terms](https://smart.com.ph/Corporate/terms) prohibit it. Neither is used.

Pages are only read if robots.txt allows it. No terms against it were found for DITO or TM. Only facts are taken from the pages. Philippine law doesn't protect "mere data as such" ([Republic Act 8293](https://lawphil.net/statutes/repacts/ra1997/ra_8293_1997.html), section 175), but it can protect an original selection or arrangement (section 173.1), so the text, streets and order are left out. That's the project's reading, not legal advice.

5G isn't inferred from speeds. Between two barangays of one town, the one on DITO's list was faster in 49% of the cases.

## Rejected approaches

- Terrain losses from a height model didn't improve the results with tower positions this rough.
- Tower density, the number and age of records, urban or rural, and nearby speed tests didn't help enough to justify the complexity.
- Places near a 2G or 3G cell often had no good 4G.
- A label for weak signal would be wrong too often, because unrecorded towers can only make the signal better. In France, 61% of the places that would have been "fair" were strong or good.

## Limitations

- The tower data ends in March 2024. Newer towers are missing, and some old ones may be gone.
- Terrain, buildings, antenna direction and network congestion aren't modeled.
- RTR-Netztest users aren't a random sample. The results don't say if a phone was indoors, and phones without a connection can't submit one.
- Many countries have few or no tests, so the accuracy there is unknown.
