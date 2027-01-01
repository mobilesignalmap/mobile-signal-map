# Validation scripts

These scripts compare the finished data with measurements from other sources. The results are in [docs/method.md](../docs/method.md).

| Script | Checks | Compared with |
| --- | --- | --- |
| `node proof/philippines.js` | 4G estimate in the Philippines | RTR-Netztest |
| `node proof/world.js` | 4G estimate in other countries. Also writes [`networks/world-tested.json`](../networks/world-tested.json), the accuracy per country shown on the map | RTR-Netztest |
| `node proof/pairs.js` | Whether the network with the better label has the stronger signal | RTR-Netztest |
| `node proof/france.js` | 4G estimate in France since 2020. Also fits the signal model | Arcep |
| `node proof/vermont.js` | 4G estimate, including places without service | State of Vermont |
| `node proof/records.js` | Share of the towers used by phones that are in the tower data | RTR-Netztest |
| `node proof/works.js` | "Mobile data works here" | Arcep |
| `node proof/speeds.js` | Change in speeds between quarters, and whether speeds predict 5G | Ookla's previous quarter, DITO's list |

[Build the data](../docs/data.md#building-the-data) first. Each script then takes about a minute or less. On the first run, they download 1.4 GB from Arcep and read 4 GB from RTR-Netztest, of which 100 MB stays in `build/`.

`tests.js`, `abroad.js`, `measured.js` and `shares.js` are shared modules.

## Updating the numbers

The first six scripts write their results to [`numbers.json`](numbers.json). `node --test test/proof.test.js` then lists every number in the docs and on the website that's out of date. If `world.js` changes which countries never get "Good signal likely", run `npm run data:world`. For other changes to `world-tested.json`, `node tools/world/index.js` is enough.

The results of `works.js` and `speeds.js` aren't in `numbers.json`, because Ookla's data has a different license.

## Rules

- Places used to choose a method or threshold aren't used to test it.
- In Arcep's data, a test without 4G counts as weaker than any signal. RTR-Netztest has no tests from phones without a connection.
- Repeated tests by one phone model or in one area count as fewer places, as described in `tests.js` and `world.js`.
- The raw tests contain times and positions. They stay in `build/`, and only totals by country are published.
