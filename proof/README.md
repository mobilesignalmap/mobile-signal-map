# How often are we right?

These scripts make the numbers that we quote about our own mistakes, on the map, on its page "How this map is made" and in
[docs/method.md](../docs/method.md). They test the finished data against measurements that other people made.

| Script | Question | Compares with |
| --- | --- | --- |
| `node proof/philippines.js` | Did phones have the 4G signal that we say? | RTR-Netztest, tests that people ran in the Philippines |
| `node proof/world.js` | The same in every other country. It also writes [`networks/world-tested.json`](../networks/world-tested.json), from which the map says how often it was right in a country | RTR-Netztest, tests that people ran all over the world |
| `node proof/pairs.js` | Two networks were tested in one place, and our words differ. Did the better word belong to the stronger signal? | The same tests |
| `node proof/france.js` | All of this where official teams measured, and in each year since 2020. It also finds the curve from distance to strength | Arcep, the French regulator |
| `node proof/vermont.js` | Is there any 4G where we say "4G likely"? | The state of Vermont, USA, which also wrote down where there was nothing |
| `node proof/records.js` | How many of the masts that phones use do our records know, and does that number fall? | RTR-Netztest, where the phone told the number of its antenna |
| `node proof/works.js` | Is there mobile internet where we say "Mobile internet works here"? | Arcep, on the mainland, on islands and in French Guiana |
| `node proof/speeds.js` | How steady is a measured speed? Does fast internet tell where 5G is? | Ookla's speeds of the quarter before, and DITO's list |

The tools print the other numbers when they run: `tools/masts.js` how many masts there are and how many we leave out, and
`tools/fiveg.js` how many tests showed 5G and how many names of a list we could match.

Each script prints its tables and takes about a minute or less, once its sources are there. Make the data first, as
[docs/data.md](../docs/data.md#make-the-files-yourself) says. The scripts download what they need the first time: 1.4 GB of
French measurements, and 4 GB of tests from all over the world, of which 100 MB stay in `build/`.

The other files here are parts of the scripts: `tests.js` says which tests of people count, `abroad.js` what the map says at a
place, `measured.js` reads the French files, and `shares.js` has the sums.

**When a number changes.** The first six scripts write the numbers that we quote into [`numbers.json`](numbers.json), and
`test/proof.test.js` compares that file with [docs/method.md](../docs/method.md) and with the pages. So after a run,
`node --test test/proof.test.js` names each sentence that still has an old number. When `world.js` changes the countries where the map
never says "Good signal likely", make the files of the world again with `npm run data:world`, else only their list, with
`node tools/world/index.js`. The numbers of `works.js` and `speeds.js` are not in that file, because Ookla's data has another licence.

Four rules keep the tests honest:

- **Places that helped to choose a rule are never used to test it.** Each script says how it cuts the places in two.
- **A gap in a test is not left out when it means something.** Where the French teams had no 4G, that counts as weaker than
  any signal. A phone without any connection cannot send a test to RTR, so the numbers from there cannot see that, and we say so.
- **Many tests of one phone, or in one area, are not many proofs.** `tests.js` and `world.js` say how we count them as fewer.
- **Nobody can find a person in the results.** The tests say where a phone was, and when. They stay in `build/`, which is not in
  git, and only sums for whole countries come out.
