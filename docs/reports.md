# Signal reports

**Not in use.** The website, the [server](../server/README.md) and the [Android app](../android/README.md) can collect and publish signal reports, but no server is running. This document specifies how they work together.

The rules are implemented in [`core/`](../core), with all limits in [`core/rules.js`](../core/rules.js). [`spec/vectors.json`](../spec/vectors.json) has test cases for the JavaScript and Kotlin versions. This is method 2. The number goes up with every change that can change a result.

## Areas

Exact positions never leave the phone. A report only contains area IDs:

| ID | Area |
| --- | --- |
| `h8:<cell>` | H3 hexagon, resolution 8, about 0.7 km² |
| `h6:<cell>` | H3 hexagon, resolution 6, about 36 km² |
| `<country>:<code>` | Official place. In the Philippines it's the 10-digit PSGC code as text, such as `ph:0500506012`. A code that ends in `000` is a city or town, except for the 14 districts of Manila, whose barangays belong to `1380600000` |

A report with a location counts for both hexagons, the barangay and the town. If someone picks a barangay from the list, it only counts for the barangay and the town. The phone finds the barangay from the exact position, because many barangays are smaller than a hexagon.

## Levels

| Level | Form | App |
| --- | --- | --- |
| 0, `none` | "No signal" | SIM fine, but not registered on its network for 60 seconds |
| 1, `calls` | "Only calls and texts" | Registered on 2G |
| 2, `weak` | "Internet, but slow or it drops" | Registered on 3G, or on 4G or 5G below -108 dBm |
| 3, `good` | "Internet works well" | 4G or 5G at -108 dBm or better |

The app doesn't count satellite service, signal bars, positions with an error above 50 meters, or strengths outside -140 to -43 dBm (4G) and -156 to -31 dBm (5G).

`none` only counts if the same SIM was on its network within 7 days before or after, and if the phone doesn't hear a good cell of that network at the time. Otherwise the SIM may be the problem.

## Votes

Each phone has one vote per area and network, and a new vote replaces the old one. The app and the browser on the same phone count separately.

1. The app makes one reading per minute and place. With two SIMs on one network, the better one counts.
2. The readings of a day become their median, and the days of the last 30 are combined the same way. With an even number, the lower middle value counts.
3. The vote is dated to the newest day that had this level.
4. It counts fully for 26 weeks, then half, and is deleted after 52.

`core/token.js` identifies a vote with an HMAC-SHA256 of `mobile-signal-map/1|<area>|<network>`, keyed with a secret that stays on the phone. The first 16 bytes are sent as hex. Votes for different areas can't be linked through their tokens.

## Results

The first rule that matches decides. Shares are weighted by age.

1. Fewer than 5 phones: `few`. Nothing is published.
2. At least 1 in 5 votes are `none`, all from within two weeks, and nobody said it's usual: possible outage.
   - At least 2 in 3 are `none`: `once`.
   - At least 2 in 3 are something else, and that's at least 5 phones: the `none` votes are set aside, and the rest decide.
   - Otherwise, continue with rule 3.
3. At least 2 in 3 are `none`: `none`.
4. At least 1 in 5 are `none`: `mixed`.
5. More than half are `calls` or `none`: `calls`.
6. At least 2 in 3 are `good`: `good`.
7. Anything else: `weak`.

The confidence is `strong` if the lower end of the 95% Wilson interval is at least 70%, `likely` at 50%, and otherwise `hint`. For `weak`, it's based on the share of phones that didn't report `good`. Results from typed reports alone are at most `likely`, and results with an outage set aside are always `hint`. `mixed` and `once` have no confidence.

| none, calls, weak, good | Votes | Result |
| --- | --- | --- |
| 4, 0, 0, 0 | four phones | `few` |
| 0, 0, 0, 5 | five good | `good`, `likely` |
| 0, 0, 0, 10 | ten good | `good`, `strong` |
| 0, 0, 0, 10 | ten good, all typed | `good`, `likely` |
| 0, 0, 0, 5 | five good, all old | `good`, `hint` |
| 5, 0, 0, 0 | no signal, ten weeks apart | `none`, `likely` |
| 5, 0, 0, 0 | no signal, all in one week | `once` |
| 5, 0, 0, 0 | no signal in one week, one says it's usual | `none`, `likely` |
| 2, 0, 0, 8 | two with no signal, ten weeks apart | `mixed` |
| 2, 0, 0, 8 | two with no signal in one week | `good`, `hint` |
| 0, 0, 4, 6 | six good, less than 2 in 3 | `weak`, `hint` |
| 1, 9, 0, 0 | mostly calls and texts | `calls`, `strong` |

### Indoors and outdoors

With at least 5 reports from indoors, they get a result of their own, and the same goes for outdoors. A part is left out if it would reveal the answers of 1 to 4 phones by subtraction. Its confidence is at most `likely`.

Votes are only set aside in a part if they were for the whole area, or if the area's result is `once`. If all `none` votes in the area look like one outage, a part is `once` and never `none`.

### 5G

At least 5 phones with the app must have shown 5G before an area says so. That doesn't change the result for the signal. A phone counts if, at least once in the 30 days of its vote, it was

- registered on 5G (standalone), or
- registered on 4G while Android showed 5G for that SIM and the phone reported a 5G SS-RSRP no older than 15 seconds (non-standalone).

The second case doesn't prove a connection. Android also [shows 5G](https://developer.android.com/reference/android/telephony/TelephonyDisplayInfo) where it's only available, and a strength only means the phone [measured](https://android.googlesource.com/platform/hardware/interfaces/+/refs/heads/android17-release/radio/aidl/android/hardware/radio/network/SignalStrength.aidl) a 5G cell. Texts therefore only say "showed 5G". How often a phone shows 5G without a connection is unknown, since the app has only run on an emulator.

"No 5G" is never reported. The phone might not support it, might have it turned off, or might run Android 11, where the app can only detect standalone 5G.

## Limits and their sources

| Limit | Source |
| --- | --- |
| -108 dBm for 4G | Android's [default](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/android17-release/telephony/java/android/telephony/CarrierConfigManager.java) for "good" (`lte_rsrp_thresholds_int_array`). Australia's [standard for coverage maps](https://www.legislation.gov.au/F2026L00381/asmade/text) is slightly stricter, at -105 dBm |
| -108 dBm for 5G | Same as 4G, so both kinds of 5G network are measured alike. The Australian standard also uses one scale. Android's default for good 5G is -80 dBm |
| 0.7 km² hexagons, 5 phones | US rules for [challenging coverage maps](https://www.law.cornell.edu/cfr/text/47/1.7006) use the same hexagons, and start at five failed tests |
| One vote per phone | [Opensignal](https://www.opensignal.com/our-approach) does the same |
| 50 meters | [nPerf](https://www.nperf.com/en/map/PH/-/-/signal) does the same |
| All shares, weeks, days and seconds | Chosen for this project and not validated. To be reviewed when there are real reports |

## Server API

One `fetch` handler in `server/app.js` runs on Cloudflare Workers with D1 (`server/worker.js`) and on Node with SQLite (`server/node.js`).

### `POST /v1/votes`

```json
{ "v": 1, "consent": 1, "votes": [
  { "token": "374f...", "area": "ph:0500506012", "network": "globe", "kind": "person", "week": 2974,
    "level": 0, "inside": 0, "outside": null, "usual": true, "powercut": null } ] }
```

- 1 to 16 votes from one place, with up to 4 areas and 4 networks. Either all are saved or none.
- `kind` is `person` (typed) or `phone` (measured). `consent` is the version of the consent text.
- `week` (`core/week.js`) can be one week ahead, for time zones, and at most 52 weeks old.
- `usual`: for level 0, whether it's usually like this. The app sets `true` if it had whole days without signal there more than a week apart.
- `powercut`: whether the signal stays on during a power outage.
- `showed5g`: `true` or `null`, and only for `phone`. `false` is rejected.
- `inside`, `outside`, `usual`, `powercut` and `showed5g` are optional. Unknown fields are rejected.
- The network and the area must belong to a country in `COUNTRIES`. Hexagons are checked against `server/countries.json`.
- A known token replaces its vote if the area and network match.

Responses: `200 {"saved": 4}`, `400 {"error": "...", "where": "votes[0].week"}`, `413` over 16 KB, `429` with `Retry-After` after 60 requests per minute from one address, and `503 {"error": "closed"}`. Clients retry after 429 and 5xx, and drop the vote after 400.

### `POST /v1/forget`

`{ "tokens": ["..."] }` with up to 500 tokens, 32 KB at most. Returns `200 {"removed": 3}`. It has no rate limit and also works while the server is closed.

### `GET /v1/results?after=<cursor>`

Totals of the last weekly run, in pages:

```json
{ "method": 2, "week": 2974, "rows": [
  { "area": "ph:0500506000", "network": "globe", "n": [1,0,2,9], "w": [0.5,0,2,8.5], "people": 7, "usual": 0,
    "short": true, "last": "2026-12",
    "inside": { "n": [0,1,3,2], "w": [0,1,3,2] }, "outside": null, "powercut": [4, 2], "showed5g": null } ],
  "next": "ph:0500506000|globe" }
```

- `n` counts phones by level, `w` is the same with old votes at half weight, and `people` is the number of typed votes.
- `short` is `true` if all `none` votes fall within two weeks. `last` is the month of the newest vote.
- Rows with fewer than 5 phones are omitted. `inside`, `outside` and `powercut` (`[stays, goes]`) are `null` with fewer than 5 answers. `inside` and `outside` are also `null` if they would reveal the answers of 1 to 4 phones by subtraction.
- `showed5g` is `true` or `null`, without a count.

`node tools/results.js <server address>` turns these rows into the result files in `data/`.

`GET /v1/health` returns `{"ok": true, "open": false, "method": 2}`.

### Storage

- A vote is stored with its token, area, network, kind, week, answers and a `held` flag. The address, time, app version, phone model and a request ID aren't stored.
- For each new token the server counts one for `HMAC(daily salt, address | area | network)`. Above 3 a day for a small area, 10 for a town or `h6`, or 2,000 in total, the vote is held until the operator releases it. Salts and counts are deleted within 48 hours. Until then, the operator could work out which address sent a vote.
- The weekly run is on Monday at 00:00 Manila time. It deletes expired votes and groups the rest into `results`. Missed runs are made up at the next daily call.
- On Cloudflare, D1's restore points keep deleted rows for 7 more days, or 30 on the paid plan.
- The server doesn't open unless `OPERATOR_NAME` and `OPERATOR_EMAIL` are set.

## Android app

The app is written in Kotlin for Android 11 (API 30) and newer, without Google services. It measures while its owner has a survey running, never in the background.

For each SIM, a pure function in `Signal.kt` returns `service`, `none`, `emergency`, `roaming`, `satellite` or `skip`. `emergency` counts as `none`. `roaming` and `satellite` stay on the phone. Uncertain cases are skipped, including airplane mode, missing permissions, old readings, mock locations and manually selected networks. The cellular rows of `ServiceState.getNetworkRegistrationInfoList()` decide, since `getState()` can report service over Wi-Fi calling.

Android only shares its 5G display state through `TelephonyCallback.DisplayInfoListener`, from Android 12. The app counts `OVERRIDE_NETWORK_TYPE_NR_NSA` and `OVERRIDE_NETWORK_TYPE_NR_ADVANCED`, and treats the LTE overrides as 4G. Requiring a cell with `CONNECTION_SECONDARY_SERVING` would be stricter, but it isn't known which phones report it.

Measurements stay in the app's storage. With sharing on, votes are sent after a survey, one place per request and in random order. Turning it on also sends votes for the past 52 weeks. During a survey only deletions are sent, because a request would show where the phone is. Owners can exclude places such as their home, and delete everything that was sent.

## Limitations

- People who report aren't a random sample, and phones differ.
- Nobody reporting doesn't mean there's no signal.
- There are no accounts, so the server can't detect fake reports. One person with one address can pose as five phones within a day, and several addresses get around the daily limits.
- Published totals can reveal what a single report said, but not whose it is. [privacy.md](privacy.md) has the details.
