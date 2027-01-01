# How we know what we say

A place on the website can have several kinds of facts, and [docs/design.md](design.md#kinds-of-facts) lists them. This
page says how we get from the sources to the words.

- **Part 1** is about the facts from open data: the estimate, the speeds and 5G.
- **Part 2** is about reports: the rules between what people and phones tell us and the answer on the website.

# Part 1: Facts from open data

The page "How this map is made" on the website explains in plain words how we get the estimate, "Mobile internet
works here", the speeds and the facts about 5G. This part is for people who want to check that: where each number comes from,
what we may use, and what we tried and left out. [data.md](data.md) says how to make everything yourself.

## The estimate

Three steps, each in one file:

1. [`tools/masts.js`](../tools/masts.js) finds the masts in Mozilla's records.
2. [`tools/lib/strength.js`](../tools/lib/strength.js) turns the distance to a mast into a word. All numbers of the method are
   there.
3. [`tools/estimate.js`](../tools/estimate.js) does this for each hexagon of 0.7 km2 and draws the smooth map. In 15 cases, out
   of more than a million, the map says something else at the middle of a hexagon than the estimate.

**The curve.** `proof/france.js` finds -99 dBm at 1 km and 17.0 dB less at ten times the distance. We use 17.6, from before we
left out the masts whose antennas lie far apart. It moves the farthest limit by less than 0.2 km, so we kept it.

**The test in the Philippines**, by [`proof/philippines.js`](../proof/philippines.js). "Strong" is -98 dBm or better, "good"
-108, "fair" -118: these are the limits at which a standard Android phone draws 4, 3 and 2 bars. In brackets is the 95% range
(Wilson).

| We say | Places held back | Strong | Strong or good | Fair or better | On 4G at all |
| --- | --- | --- | --- | --- | --- |
| Good signal likely | 157 | 33% (26 to 41) | **67%** (59 to 74) | 92% (86 to 95) | 96% (91 to 98) |
| 4G likely | 127 | 17% (12 to 25) | 45% (37 to 54) | 83% (76 to 89) | **91%** (84 to 95) |
| Not enough records | 130 | 23% (17 to 31) | 41% (33 to 49) | 81% (73 to 87) | 94% (88 to 97) |

In the first half, with 280 places, the numbers for "strong or good" were 70%, 44% and 52%. There, phones measured 7 dB less
than the curve in the middle place. That is why each of our words is one step lower than the curve.

- A place is a hexagon and a network, and a model of phone counts once in it. In 98% of the places it was one model, and in 62%
  a single test.
- The places are cut in two by the hexagon of about 250 km2 around them, so that neighbours are always on the same side.
- The second half was not a perfect secret. Somebody in this project had looked at all places before, and had noticed that
  our first words were too high.
- **The share is not the same for each network.** This often, "Good signal likely" was strong or good:

  | Network | Places held back | Strong or good | Places in the first half | Strong or good |
  | --- | --- | --- | --- | --- |
  | DITO | 7 | 43% (16 to 75) | 0 | |
  | Globe | 73 | 82% (72 to 89) | 55 | 71% (58 to 81) |
  | Smart | 77 | 55% (43 to 65) | 44 | 68% (53 to 80) |

  In the half held back, the words were too kind to Smart and too strict to Globe. In the first half they fitted both. So we do
  not know how large the difference really is, or why there is one, and we keep one rule for all. For DITO there are too few
  places, and the page never uses these words for it. **This is no comparison of the networks.** Nobody chose the places for
  that. The table does not say whose signal is better, only how often our estimate was right.

**The test in France**, by [`proof/france.js`](../proof/france.js), with places that did not help to find the curve. The
islands are Martinique, with French Guiana:

| We say | Where | Places | Strong or good | No 4G |
| --- | --- | --- | --- | --- |
| Good signal likely | mainland | 10,415 | 89% | 1% |
| Good signal likely | islands | 714 | 92% | 1% |
| 4G likely | mainland | 13,171 | 73% | 2% |
| 4G likely | islands | 1,346 | 76% | 8% |

This is kinder than the Philippines. The French teams stood outside or sat in cars, and phones there heard the masts more
often.

**What we tried and left out.** These scripts are not in the repository, because no number on the map comes from them.

- *Hills.* We worked out what is lost behind them from a height model. With masts placed as roughly as ours it did not help.
- *More about the masts and the place*: how many are near, how often and when phones heard them, town or country, speed tests
  around. Nothing helped enough to make the method harder to understand.
- *2G and 3G antennas.* A place near one of those often had no good 4G.
- *A word for weak signal.* A mast that we do not know can only make the real signal better. In France, 61% of the places that
  we would have called "fair" had more than that.

## The estimate in other countries

The same method, with the same limits and the same words. The tests below look only at what the map then says.

### Where a network is shown

[`tools/world/signal.js`](../tools/world/signal.js) decides which masts count. In the hexagon of about 250 km2 around a mast and the six
around that, phones must have recorded at least 3 masts of the network, and its answers must cover at least a fifth of the land that
those of the widest network there cover.

- **Why a fifth?** Phones did not record all networks equally often. A network with few records beside others with many would look as if
  it had no signal, although only the records are thin.
- **Why only 3 masts?** In the countryside all networks have few records. We first asked for 10, and then large parts of Texas, Canada,
  Brazil and Vermont had no word at all. Where fewer than 10 masts of a network count around the place, "Good signal likely" was right
  in 78% of 457 places, and in 81% of the other places of the same countries. For "4G likely" it was 65% of 2,012 places, and 67%. So
  the words are nearly as good there.
- **Why 10 where the network is not at home?** Few masts are no sign of a thin countryside there, but of a border near by, such as those
  of China Mobile in Hong Kong. Each would be one more name in the row that nobody there looks for.

### How often it was right

**The test**, by [`proof/world.js`](../proof/world.js), with speed tests of the same app as in the Philippines, from April 2022 to
September 2024. The app comes from Austria, and four in ten places are there. So the table does not give the share of all places,
but that of the middle country, and in brackets where 8 of 10 countries lie. For the shares, only countries with 100 independent
places or more count: places in another area of about 250 km2, on another network, or of another model of phone.

| We say | Places | Strong or good | On 4G at all |
| --- | --- | --- | --- |
| Good signal likely | 54,222 | **76%** (60 to 88) | 98% (91 to 99) |
| 4G likely | 62,204 | 57% (43 to 74) | **97%** (89 to 99) |
| Not enough records | 20,927 | 47% (38 to 57) | 95% (85 to 98) |

- **Each country has its own number.** "Good signal likely" was right in 94% of the places in Indonesia, 73% in Germany, and 56% in
  Mexico. A stricter limit would help little: in Mexico the nearest quarter of these places had 61%. But the number of a country is
  steady. One half of its areas is 3.2 points away from the other half on average, and one number for all countries would be 9.0 points
  away. So the limits stay the same, and the map says the number of the country, in tenths. All of them are in
  [`networks/world-tested.json`](../networks/world-tested.json).
- **Few tests.** Where fewer than 100 independent places were tested, the map says so, and how it was in most countries with enough tests:
  right in 6 to 9 of 10 places. It says the same in Bulgaria and Finland, because one model of phone made 66% and 94% of the places there.
- **Where we never say it.** In Angola, Argentina, Bolivia, the Dominican Republic, Mozambique and Nigeria few places were tested, 10
  to 32 in each country, and "Good signal likely" was right in only 32% to 50% of them. There the map says "4G likely" instead. We
  chose this rule when we had already seen the numbers.
- **It does not know much more than something simple.** If the map said "good" everywhere, it would be right 12.5 points less often. If
  it said so in as many places as now, but near a mast of any network, only 1.5 points less often. So the words mostly tell how near
  a mast is, and little about whose mast it is.
- **Does it get old?** In none of the 14 countries with enough tests was "Good signal likely" clearly less often right from October
  2025 to November 2026 than before. The official teams in mainland France go out every year. They found 91% in 2020, 75% in 2023 and
  83% in 2026, but all of their places went the same way, whatever we say about them: 78%, 60% and 68%. What surely grows is the
  part where we say nothing. [`proof/records.js`](../proof/records.js) looks up the masts that phones used: our records knew 96% of
  them in Germany from 2022 to March 2024, and 87% since October 2025. In Thailand it went from 53% to 11%. A mast that got a new
  number counts as unknown there, although it may still stand in the same place.
- **For nine countries it was not a blind test.** When we looked for the method, we had also seen tests from Cambodia, Indonesia, Laos,
  Malaysia, Myanmar, Singapore, Taiwan, Thailand and Vietnam. No other country had a part in it.

**Where somebody also wrote down that there was nothing.** A phone without a connection cannot send its test, so the table above
hardly sees places without signal. In Vermont, USA, teams of the state drove along the roads in 2024 and 2025 and noted every test
that failed. This is what [`proof/vermont.js`](../proof/vermont.js) finds:

| We say | Places | Some 4G | Internet worked |
| --- | --- | --- | --- |
| Good signal likely | 407 | 100% | 99% |
| 4G likely | 1,356 | 96% | 88% |
| Not enough records | 3,486 | 73% | 55% |

This is one small state with hills and forests. We found no open test of this kind for Africa, Asia or Latin America. So we cannot
say how often "4G likely" is wrong there.

## Two networks in one place

When our words for two networks differ, does the better word belong to the stronger signal? **Only a little more often than when you
toss a coin.** [`proof/pairs.js`](../proof/pairs.js) looks at places where phones tested both, and `proof/france.js` at those of the
official teams, who test all networks in the same places:

| Who tested | Cases | The better word was right |
| --- | --- | --- |
| People in Austria | 10,053 | 56% (55 to 57) |
| People in Finland, nearly all with one model of phone | 6,509 | 53% (52 to 55) |
| People in all other countries | 1,918 | 55% (52 to 58) |
| Official teams in mainland France | 12,286 | 59% (58 to 61) |
| Official teams in Martinique and French Guiana | 666 | 66% (61 to 70) |
| A coin | | 50% |

In brackets is the 95% range. Places in one area count as fewer there, because they are often right or wrong together.

- **It is not the time between the tests.** Outside of Austria and Finland it was 54% when both networks were tested on the same day,
  and 57% when more than half a year lay between them. With one model of phone for both it was 54%, with two models 56%.
- **It is not the way of counting.** We counted once more, but let other tests in the same place say which network is stronger,
  instead of our words. In Austria, tests of other days were right in 70% of the cases, and tests with other models of phones in 62%.
  So a difference shows when there is one. Even such tests do not come near 100%, because the signal is not the same everywhere in
  0.7 km2, inside and outside, and in every phone.
- **It is not that phones without a connection are missing.** In Vermont only one of two networks had internet in 196 cases. It was
  the one with the better word in 62% of them (48 to 75).
- **In the Philippines** phones tested Globe and Smart in one place, with different words, only 13 times. The better word was right 9
  times. That is too few to say anything.

So the map does not compare networks. A better word means that phones recorded a mast of this network nearer to the place, or more
often, and nothing more. That is why "This does not show which network is stronger here" stands under the list.

## Mobile internet works here

The rule is in [`tools/lib/squares.js`](../tools/lib/squares.js), and [`proof/works.js`](../proof/works.js) makes the table on
the page. We name no network, because the tests do not say it.

## Speeds

[`tools/speeds.js`](../tools/speeds.js) says how a barangay gets its average. Why no number from fewer than 5 phones?
[`proof/speeds.js`](../proof/speeds.js) looks at the same squares three months later:

| Phones in the square | 1 | 2 | 3 | 4 | 5 to 6 | 7 to 9 | 10 to 14 | 20 to 29 | 50 to 99 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Half of the squares changed by this many times or more | 2.26 | 1.91 | 1.72 | 1.65 | 1.55 | 1.45 | 1.34 | 1.24 | 1.14 |
| One in ten changed by this many times or more | 10.2 | 5.7 | 4.4 | 3.7 | 3.1 | 2.5 | 2.2 | 1.8 | 1.4 |

There is no clear step at 5. It is the number that we also ask of reports.

**When a few phones made most of the tests, we count them as few**, even if Ookla counted more. 300 tests of which two phones made 200 say less
than 300 tests on 300 phones. So the number of phones behind a speed on the map and in the tables is Kish's effective sample size. It can
be lower than the number of devices in Ookla's data.

## What is known about 5G

[`tools/fiveg.js`](../tools/fiveg.js) puts two kinds of facts together and never mixes them.

**A phone showed it.** RTR-Netztest has 103 tests with 5G in the Philippines, from May 2021 to August 2026. The network comes from its
number, then from its name, then from a Philippine SIM: an iPhone tells only that, or nothing. When nothing says it, we say that we do not know
the network. We publish the barangay, the network and the newest month, and nothing from a barangay with fewer than 50 people.

**The network says so.** All sources are in [`networks/5g/ph.json`](../networks/5g/ph.json), each with its link and the day.
All were opened on 30 or 31 December 2026.

| Source | May we use it? |
| --- | --- |
| [DITO's list of barangays](https://dito.ph/network-coverage/5g) | We take the fact that a barangay is on it. DITO's rules for programs (robots.txt) allow the page, and its terms do not forbid it |
| [TM's lists of streets](https://www.tmtambayan.ph/5g). TM is a brand of Globe | We take only the towns. Its rules for programs allow the pages, and we found no terms against it |
| News | Facts from articles, searched for all three networks in the same way. Only pages whose robots.txt lets us open them |
| Globe's own website | **No.** It refuses programs |
| [Smart's list](https://smart.com.ph/Pages/smart-5g-locations/) | **No.** Its [terms](https://smart.com.ph/Corporate/terms) forbid programs that read the website, and copying what is in it. We only link to it |

- **Names.** DITO's list has 660 names. 642 of them can mean only one barangay, 10 of these although they are spelled in
  another way. In the towns of the other 18 the page says "perhaps also this one".
- **Why facts, and not lists.** Philippine law gives no protection to "mere data as such" and "news of the day"
  ([Republic Act 8293](https://lawphil.net/statutes/repacts/ra1997/ra_8293_1997.html), section 175). A collection can be
  protected when its choice or order is original (section 173.1). So we take which places are named, put them under official
  codes, and leave the text, the streets and the order. This is how we read the law. It is not legal advice.
- **We do not guess 5G from fast internet.** Of two barangays of one town, the one on DITO's list is the faster one in 49% of
  the cases ([`proof/speeds.js`](../proof/speeds.js)). A coin does as well.

# Part 2: How reports become an answer

**Planned, not in use: nobody takes reports yet.**

This part explains every rule between a report and the words on the website. The rules live in
[`core/`](../core), the numbers in [`core/rules.js`](../core/rules.js), and a test compares the examples in this part
with the code. This is method 2. When a change can change an answer, the method number goes up. Method 1 called a signal
good only from -105 dBm on. It ended before anybody could send a report.

An answer always says what people and phones **reported**. It never says what a network can do.

## 1. What counts as a report

There are four levels.

| Level | A person says | The app measured |
| --- | --- | --- |
| none | "No signal" | The phone was on, the SIM was fine, and it was not registered on its network for 60 seconds |
| calls | "Only calls and texts" | Registered on 2G |
| weak | "Internet, but slow or it drops" | Registered on 3G, or on 4G or 5G below -108 dBm |
| good | "Internet works well" | 4G or 5G at -108 dBm or better |

- dBm says how strong a signal arrives. -90 is stronger than -108.
- A phone that is connected is never "none", however weak the signal.
- We do not use the bars on the screen, because phones and networks draw them differently. We do not count satellite
  service, because it says nothing about the signal from the ground.
- The app says "none" only if the same SIM worked somewhere in the 7 days before or after. A broken SIM has no signal
  anywhere.
- The app does not say "none" when the phone hears a good signal of the SIM's own network but is not let in. Then there is
  signal, and the network probably refuses that SIM.
- The app throws away positions that may be more than 50 metres off, and strengths that no phone can have: 4G outside -140
  to -43 dBm and 5G outside -156 to -31 dBm.

## 2. One phone, one voice

A phone that lies on a desk all night must not count more than one that passed by. So each phone has one vote for each
area and network, and a new vote replaces its old one. The app and the browser on one phone do not know of each other, so
somebody who reports with both has two votes.

1. The app makes one reading out of each minute in one place. It measures more often on the road than when the phone lies
   still, and that must not count more. With two SIMs of one network the better one counts.
2. All readings of one day become one level: the middle one. With an even number we take the worse of the two in the
   middle.
3. The days of the last 30, counted from the newest visit, become one level in the same way. One bad day does not change
   the vote of someone who is there often.
4. The vote is dated on the newest of those days that had its level. So one lost day does not look like many when the
   phone comes back later.
5. A vote counts fully for 26 weeks and half until week 52. Then it is deleted.

Example: Monday good, Tuesday none, Wednesday good. The levels in order are none, good, good, so the vote is **good**.

One visit votes in every area around it: the small hexagon, the big hexagon, the barangay and the town. That is why a
town can have an answer while its barangays do not have one yet. Somebody who picks a barangay from the list, without
sharing a location, votes only for the barangay and the town. We do not make up a hexagon for them.

## 3. From votes to an answer

The steps go in this order. The first one that fits decides. "Share" is the share of the votes, with old votes counted
half.

1. Fewer than 5 phones: **few**. We show no level and no counts.
2. At least 1 in 5 votes is "none", all of those fall within two weeks, and nobody says it is usual there: this looks
   like an outage. The app says "usual" by itself when the phone had days without signal there in weeks that are more than
   one apart.
   - At least 2 in 3 are "none": **once**. Most phones lost signal, but we know it from one short time only.
   - At least 2 in 3 are something else, and at least 5 such phones are left: we set the "none" votes aside, say so, and
     look at the rest.
   - Anything else goes on with step 3.
3. At least 2 in 3 are "none": **none**.
4. At least 1 in 5 are "none": **mixed**. Unless it looked like an outage, a place where one in five had nothing is never
   called good.
5. More than half are "calls" or "none": **calls**.
6. At least 2 in 3 are "good": **good**.
7. Everything else: **weak**.

### How sure

Ten phones that agree say more than five. We use three words: **hint**, **likely** and **strong**. To choose one, we
calculate how low the real share could be if the phones had been picked at random (the lower end of the 95% Wilson
interval).

- Still at least 70%: strong. If a person typed every one of the reports, likely.
- Still at least 50%: likely.
- Lower: hint.

For **weak** this is the share of all phones that did not say good.

The phones are **not** picked at random. So this only sorts answers into three words, and we never write "95% sure".
**mixed** and **once** have no such word. After an outage is set aside, the answer is always a hint.

### 5G

Next to the answer, a place can say "At least 5 phones showed 5G here". It says so for a network when at least 5 phones
with the app showed 5G of that network there. Like every report, that counts for 52 weeks. It does not change the answer.

When does a phone count?

- **5G that stands alone**: the phone is registered on 5G.
- **5G on top of 4G**: the phone is registered on 4G, and two more things are true at the same moment. Android shows 5G for
  that SIM, and the phone gives a 5G strength not older than 15 seconds. Android's sign alone is not enough: it is for
  display, and by default it also shows 5G where the 4G could add it but did not ([Android](https://developer.android.com/reference/android/telephony/TelephonyDisplayInfo),
  [its default](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/android17-release/telephony/java/android/telephony/CarrierConfigManager.java): `5g_icon_configuration_string`).
- One such moment in the 30 days of the vote is enough. With two SIMs we ask Android about each one by itself.

**For 5G on top of 4G this can sometimes be wrong.** Android can show 5G without a connection to it. And a strength only
says that the phone [measured](https://android.googlesource.com/platform/hardware/interfaces/+/refs/heads/android17-release/radio/aidl/android/hardware/radio/network/SignalStrength.aidl)
a 5G cell. So both can be there while the phone uses only 4G. That is why we write "showed 5G", and not "used 5G" or
"was connected to 5G". We do not know yet how often it is wrong: so far the app has run only on an emulator.

We never say "no 5G", and we never say how many of the phones showed it. A phone that says nothing about 5G may be a
phone without 5G, a phone in which 5G is switched off, one that had nothing to load at that moment, one with Android 11,
where the app cannot see 5G on top of 4G, or one that does not give apps the strength of the 5G cell. A person cannot
report 5G, because the sign on the screen is all they see.

### Inside and outside

With at least 5 reports made inside, the inside gets an answer of its own by the same steps. The same goes for outside.
We leave a part out when 1 to 4 phones could be worked out by subtracting it from the whole, or by subtracting both.
We set votes aside there only when we did so for the whole answer, or when that is **once**. But a part is never **none** when all reports of no signal from the place fall within two weeks and nobody says it is usual: then it is **once**. The answer is never more than "likely",
because the numbers do not say how many of those reports were typed. We never guess one from the other.

## 4. Examples

The four numbers are phones that reported none, calls, weak and good. Where the table does not say more, the reports are
new, some were measured by the app, and the reports of no signal are ten weeks apart.

| none, calls, weak, good | What happened | Answer |
| --- | --- | --- |
| 0, 0, 0, 0 | nobody has reported | `few` |
| 4, 0, 0, 0 | four phones that agree | `few` |
| 0, 0, 0, 5 | five good | `good`, `likely` |
| 0, 0, 0, 10 | ten good | `good`, `strong` |
| 0, 0, 0, 10 | ten good, all typed | `good`, `likely` |
| 5, 0, 0, 0 | five with no signal | `none`, `likely` |
| 5, 0, 0, 0 | five with no signal, all in one week | `once` |
| 5, 0, 0, 0 | the same in one week, but one says it is usual | `none`, `likely` |
| 2, 0, 0, 8 | eight good, two with none | `mixed` |
| 2, 0, 0, 8 | eight good, two with none in one week | `good`, `hint` |
| 9, 0, 0, 5 | five good, nine with none in one week | `mixed` |
| 10, 0, 0, 5 | five good, ten with none in one week | `once` |
| 1, 0, 0, 4 | four good, one with none in one week | `mixed` |
| 1, 0, 0, 9 | nine good, one with none | `good`, `likely` |
| 4, 0, 1, 5 | half good, but four with none | `mixed` |
| 0, 0, 3, 7 | seven good, three weak | `good`, `hint` |
| 0, 0, 4, 6 | six good is less than 2 in 3 | `weak`, `hint` |
| 1, 9, 0, 0 | calls and texts, no internet | `calls`, `strong` |
| 0, 5, 0, 5 | half calls only, half good | `weak`, `hint` |
| 0, 6, 4, 0 | six calls only, four weak | `calls`, `hint` |
| 0, 0, 0, 5 | five good, all old | `good`, `hint` |

One of them step by step, "nine good, one with none":

- Phones: 10, so there is an answer.
- Share of none: 1 in 10. That is less than 1 in 5, so steps 2 to 4 do not fit.
- Share of good: 9 in 10. That is more than 2 in 3, so the answer is **good**.
- If the phones had been picked at random, the real share could be as low as 60%. That is more than 50% and less than
  70%, so **likely**.

## 5. Where the numbers come from

| Number | Why | Source |
| --- | --- | --- |
| -108 dBm for 4G | From here on Android calls a 4G signal good, when the maker of the phone and the network have not set another number. Australia's rules for coverage maps are a little stricter: they call -105 to -95 "a stable and consistent user experience", and below it "some calls may fail or drop". Their numbers are for maps made by computer models, outdoors | [Android 17](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/android17-release/telephony/java/android/telephony/CarrierConfigManager.java), `lte_rsrp_thresholds_int_array`. [Australian standard F2026L00381](https://www.legislation.gov.au/F2026L00381/asmade/text) |
| -108 dBm for 5G | The same number as for 4G, on purpose. Some networks add 5G to 4G, and then the 4G decides. Others have 5G that stands alone. With two numbers they would be judged by two rules. The Australian rules use one set of numbers for both as well. Android does not: it calls 5G good only from -80 dBm on | The same two, `5g_nr_ssrsrp_thresholds_int_array` |
| Hexagons of 0.7 km2 | The size used in the United States when people challenge a network's map with their own speed tests | [47 CFR 1.7006](https://www.law.cornell.edu/cfr/text/47/1.7006), [H3 sizes](https://h3geo.org/docs/core-library/restable/) |
| 5 phones | Our choice, to keep single people out of sight and to have something to compare. The American rule also starts at five, but it counts failed tests, not phones. We found no Philippine rule that gives a number | [47 CFR 1.7006](https://www.law.cornell.edu/cfr/text/47/1.7006) |
| One voice per phone | Opensignal has the same rule: "one device, one vote" | [Opensignal](https://www.opensignal.com/our-approach) |
| 50 metres | nPerf uses the same limit for its coverage data | [nPerf](https://www.nperf.com/en/map/PH/-/-/signal) |
| 95% Wilson interval | A usual way to handle a share of a small number | [NIST handbook](https://www.itl.nist.gov/div898/handbook/prc/section2/prc241.htm) |
| 2 in 3, 1 in 5, half, two weeks, 26 and 52 weeks, 7 and 30 days, 60 seconds, 50% and 70% | **Our own choices.** They seem reasonable to us, but nobody has measured them. We will look at them again when there are enough real reports | |

The Philippine regulator has its own limits for the networks. We do not quote them, because we could not read the
document itself.

## 6. What the answers cannot say

- **How many people have signal.** The people who report are not a random sample. Someone who is angry about the signal
  may be more likely to report.
- **What your phone will do.** Phones differ. After 3G is switched off, an older phone may lose service in a place where
  a newer one works.
- **That there is no signal where nobody reported.** "Not enough reports yet" means just that.
- **How fast the internet is.** A strong signal can be slow when many people use it. We do not test speed. The speeds on
  the website are from other tests, for all networks together, and have no part in these answers.
- **What it is like right now.** The answers are made new once a week.
- **Who is honest.** Without accounts we cannot know who sends a report. Many new reports from one address are held back,
  but that only slows a cheat down. One person with one address can pretend to be five phones in a place within a day,
  which is enough for an answer. Somebody with many addresses can do it in many places.
- **Which network is the better one.** We list all of them by the same rules and in alphabetical order. You choose.

In an emergency, do not count on this map.
