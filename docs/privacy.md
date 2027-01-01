# Privacy

This page says what Mobile Signal Map knows about you, why, for how long, and how to delete it. The website has a shorter
version. If the two do not say the same, please [tell us](../SECURITY.md).

**Reports are not open yet**, so only the first three parts count today. Before that changes, the name and the email address of somebody
who is responsible will stand on the website next to the report form.

## If you only look

- You need no account. There are no cookies, no advertisements and no visitor counters.
- What you type in the search box stays on your phone.
- To show your part of the world first, the website reads the time zone of your browser. It stays in the browser. But the
  first files that the website then asks for belong to that part of the world.
- The computer that hands out the website sees your internet address and which files you open. Some of them are for the
  town or the part of the map that you look at. If the website is on GitHub Pages, GitHub
  [stores the address of visitors for security](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection).
- **The map** gets its streets and names from OpenFreeMap. When you open the map, OpenFreeMap receives your internet
  address and which part of the map you look at.
  [Their privacy page](https://openfreemap.org/privacy/) says what they keep.
- **The address of the page** says which place and which part of the map you look at, so that you can send it to
  somebody. That part of it stays in your browser. If you used your location, it names only the middle of the barangay, or
  in other countries that of the nearest town.

## Your location

Your phone works out in which barangay and in which map hexagons you are. Only those can be in a report. Your exact
position is never sent, not by the website and not by the app.

**The website** asks for it only when you press the button, and keeps it only until you close the page. The map shows the
point and loads the streets and the speeds around it, as it does for every place you look at.

**The app** keeps what it measured on your phone, where you can see it and delete it. It sends nothing until you turn
sharing on. Then it also sends reports about what it measured in the 52 weeks before.

To find your barangay, the phone loads the borders of the towns around you. So the computer that hands out the website
can see which towns those are. In other countries it loads files for a larger area, about 40 kilometres wide or more, and
that computer can see which area it is.

## What your phone keeps

- **The browser** keeps the network you chose last, that you have closed the introduction, and whether you want to begin
  with the Philippines. It also keeps copies of the pages you opened and of what you saw on them, so that they open again
  without internet. Those copies include the towns you looked at, and the towns around you if you used your location. If
  you report, the browser also keeps your reports and the secret number.
- **The app** keeps every measurement with its exact position and time, in which hours each SIM worked, the borders and
  names of the towns you were in, the secret number, what it sent, what you chose, and the places you never want to
  measure. None of this goes into Android's backups.

## Reports

**Planned, not in use: nobody takes reports yet.** From here on this page says what will count when somebody does.

### What a report holds

| We get | Example | Why |
| --- | --- | --- |
| The area: the barangay and the town. If you shared your location, also two hexagons, of about 0.7 km2 and 36 km2 | `ph:0500506012` | To say where |
| The network | `globe` | To say whose signal |
| What worked, also inside and outside | no signal | The answer itself |
| Is it usually like this? Does the signal stay when the power is out? | yes | To tell an outage from a place without signal. The app answers the first question by itself, when the phone had no signal there on days that are weeks apart |
| Only from the app: did the phone show 5G there? We get a yes, or nothing at all | yes | To say where phones showed 5G. A yes also shows that your phone can use 5G |
| Did a person type it, or did the app measure it? | typed | So that everybody can see how many of each there are |
| The week. Not the day, not the time | the week of 28 December | Old reports count less |
| A code for each area and network | `374f1d2a...` | To count one phone once, and to let you delete your report |
| Which version of the consent text you agreed to | 2 | We check it and do not store it |

We use reports only to show everyone which network works where. We do **not** get your name, your phone number, your
exact position or the brand of your SIM. Some browsers tell every website the model of the phone. We do not store it.

**The code.** Your phone makes a secret number that never leaves it. From the secret, the area and the network it
calculates the code. The same phone gives the same code for the same area, so all your reports for one area and network
make one vote. The codes themselves do not show that they belong to one phone.

**What your phone sends or deletes in one go arrives together**, from one address: the areas of one visit, everything the
app has waiting, or all the reports you delete. So at that moment our server could see that it belongs together. It does
not write that down: it stores separate rows, without a number that joins them.

### Your internet address

Our server sees it when a report arrives, as every server does. We do not store it. Only to stop somebody who sends more
than 60 requests with reports in a minute, the server, or Cloudflare for it, counts the requests of each address for a
short time, and does not write that into our database.

To notice when very many reports come from one address, the server counts them under a scrambled form of the address. The
scrambling needs a key, and every day has a new key. Keys and counts are deleted within 48 hours. Until then, whoever
runs the server could still work out which address sent a report, and which areas came with it. Many phones can share one
address, so a crowded one is not blocked: its extra reports wait until somebody has looked at them.

### How long

- A report counts for 52 weeks after the week it is about. The next weekly clean-up deletes it. If you delete it
  yourself, it is gone from the server at once.
- If the server runs at Cloudflare, Cloudflare
  [keeps copies of the whole database](https://developers.cloudflare.com/d1/reference/time-travel/) for 7 days, or for 30
  days on its paid plan. This cannot be turned off. For that long, deleted reports, and the keys and counts from above,
  are still in those copies. The copies also show in which minute a report came.

### What becomes public

Once a week the reports are added up. We publish numbers only for an area and network where at least 5 phones reported:

- how many gave each answer, and how many of the reports were typed;
- how many of the reports of no signal said that it is usual there;
- how many gave each answer inside, outside, and about the signal when the power is out, each only with at least 5 of them;
- how many are older than 26 weeks, and whether all reports of no signal came within two weeks;
- the month of the newest report;
- that phones showed 5G there, only if at least 5 did. We do not say how many, and we never say that others did not.
  [method.md](method.md#5g) says when a phone counts, and why that can sometimes be wrong.

One of these numbers can be small, such as 1 of 10 without signal. Anyone may use them for anything (CC0), and they
cannot be called back.

The numbers never say whose a report is. But they can show what a single report said:

- Somebody who sends four made-up reports for an area lifts one real report over the limit of 5, and can then subtract
  their own.
- Somebody who compares the numbers of two weeks can see what a new report said.
- When the line about 5G appears or goes away between two weeks, somebody can sometimes work out how many phones showed
  5G there, also when they were fewer than 5. And if only 5 phones measured there, the line means that all 5 did.
- Somebody who takes the numbers of the small areas away from those of the bigger area around them can see what the few
  reports from an area without numbers said.

In a place where few people live, others may guess whose it is.

### Delete your reports

- **On the website:** open *My reports* and choose *Delete*, or *Delete all my reports*. Do it in the same browser that
  sent them.
- **In the app:** open *Sharing*, choose *Stop sharing*, and then *Stop, and delete them on the server*. If sharing is
  already off, choose *Delete what I sent*. Deleting one place under *Places* deletes it on the server too. When you
  delete everything under *More*, the app asks if the server should delete it as well.
- Without internet, the wish is kept on your phone and sent later.
- Did you clear your browser or remove the app? Then the secret is gone, and we cannot find your reports any more. They
  are still deleted after 52 weeks. Some browsers clear websites by themselves when you do not come back for a while.
- The next weekly update leaves your report out. Numbers that were published before stay public.

### Who handles the reports

The operator of the server is responsible. The website names the operator, and the companies that run the computers for
them. The server is made for Cloudflare or for a computer of the operator's own. The program that builds the website
every week runs at GitHub. It reads only the added-up numbers, never a single report.

### Your rights

You must be 18 or older to send a report. Everyone may look.

You can see and delete your reports without asking anyone. To correct one, delete it and send a new one: a second report
alone does not take back a mistake. In the Philippines you also have the rights in
[Republic Act 10173](https://lawphil.net/statutes/repacts/ra2012/ra_10173_2012.html), section 16. One of them is to
complain to the National Privacy Commission (privacy.gov.ph).
