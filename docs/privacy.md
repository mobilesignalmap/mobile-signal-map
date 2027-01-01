# Privacy

This page covers the website, the Android app and the report server. The website has a [shorter version](https://mobilesignalmap.github.io/mobile-signal-map/privacy.html). If the two disagree, please [report it](../SECURITY.md).

## Browsing the map

The website doesn't use accounts, cookies, ads or analytics. Search text stays in your browser.

- The website's host receives your IP address and the files you request, some of which are for the town or area you're viewing. The official site is on GitHub Pages, and GitHub [stores visitors' IP addresses for security](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection).
- Map tiles come from OpenFreeMap, which receives your IP address and the area you're viewing. See [their privacy policy](https://openfreemap.org/privacy/).
- The page reads your browser's time zone to pick the first region to show. The time zone isn't sent, but the first files requested are for that region.
- The URL includes the place and map area after the `#`, which browsers don't send to the server. If you used your location, it only has the center of the barangay or, in other countries, of the nearest town.

## Location

Neither the website nor the app ever sends your exact position. Your device works out which barangay and map hexagons you're in, and a report can only include those.

To find your barangay, it downloads the borders of nearby towns, so the website's host can see which towns those are. In other countries it downloads files for an area about 40 kilometers wide or more.

The website only asks for your location when you press the button, and keeps it until you close the page. It loads the streets and speeds around that point, as for any other place.

The app stores its measurements on your phone, where you can view and delete them. It sends nothing until you turn on sharing, which also sends reports for the previous 52 weeks.

## Data on your device

- Browser: your settings (last network, introduction closed, start with the Philippines), and the pages and map data you've viewed, for offline use. This includes the towns around you if you used your location. If you send reports, they're stored too, with your secret key.
- App: every measurement with its exact position and time, the hours in which each SIM worked, borders and names of towns you've been in, your secret key, what was sent, your settings, and the places you've excluded from measuring. None of it is included in Android backups.

## Reports

Reports aren't open yet, so this section doesn't apply for now. Before they open, the website will show the name and email address of the person or group responsible.

### What a report contains

| Data | Example | Purpose |
| --- | --- | --- |
| Barangay and town. If you shared your location, also two hexagons of about 0.7 km² and 36 km² | `ph:0500506012` | Location of the report |
| Network | `globe` | Results are published per network |
| What worked, and if you were indoors or outdoors | no signal | The result |
| If that's usual there, and if the signal stays on during power cuts | yes | Separates outages from places without signal. The app answers the first question itself if the phone had no signal there on days that are weeks apart |
| App only: the phone showed 5G. Otherwise this is left out | yes | 5G detection. It also reveals that your phone supports 5G |
| Typed or measured | typed | The number of each is published |
| Week, without the day or time | the week of 28 December | Older reports count less |
| A code per area and network | `374f1d2a...` | Counts each phone once and lets you delete the report |
| Version of the consent text | 2 | Checked but not stored |

Reports are only used to show which networks work where. They don't include your name, phone number, exact position or SIM brand. Some browsers send the phone model to every website, but the server doesn't store it.

The code is calculated from the area, the network and a secret key that never leaves your device. All your reports for one area and network have the same code and count as one vote. The codes alone don't show that they come from the same phone.

Reports that are sent or deleted together arrive from one IP address, so the server could link them at that moment. They're stored as separate rows without a common ID.

### IP addresses

The server sees your IP address when a report arrives but doesn't store it. To limit requests to 60 per minute, the server, or Cloudflare on its behalf, briefly counts them per address outside the database.

To detect floods of reports from one address, the server counts reports under a keyed hash of the address. The key changes daily, and keys and counts are deleted within 48 hours. Until then, the operator could work out which address sent a report and for which areas. Extra reports are held for review, because many phones can share an address.

### Retention

- A report counts for 52 weeks after the week it's about, and the next weekly cleanup deletes it. If you delete it yourself, it's removed from the server immediately.
- If the server runs on Cloudflare, [database backups](https://developers.cloudflare.com/d1/reference/time-travel/) are kept for 7 days, or 30 on the paid plan. This can't be turned off. Until then, the backups still contain deleted reports and the keys and counts described above. They also show the minute a report arrived.

### Published numbers

Results are calculated once a week and published for areas and networks with reports from at least 5 phones:

- the number of phones for each answer, and how many reports were typed
- how many of the "no signal" reports said that's usual there
- answers for indoors, outdoors and power cuts, each with at least 5 reports
- how many reports are older than 26 weeks, and if all "no signal" reports came within two weeks
- the month of the latest report
- that phones showed 5G, if at least 5 did, without the number. [reports.md](reports.md#5g) explains when a phone counts and why this can be wrong

A single number can be small, such as 1 of 10 phones without signal. The results are CC0 and can't be recalled once published.

Results never show who sent a report, but someone could work out what a single report said:

- by sending four fake reports for an area with one real report, which reaches the limit of 5, and subtracting their own
- by comparing the results of two weeks
- by subtracting the results of small areas from those of the larger area around them

The 5G line can also give away numbers below 5. If it appears or disappears between two weeks, the number of phones that showed 5G can sometimes be worked out. If only 5 phones measured in an area, the line means all 5 showed 5G.

In places with few residents, others may be able to guess who sent a report.

### Deleting your reports

- Website: open *My reports* and choose *Delete* or *Delete all my reports*, in the same browser you sent them from.
- App: under *Sharing*, choose *Stop sharing*, then *Stop and delete from server*. If sharing is already off, choose *Delete sent reports*. Deleting a place under *Places* also deletes it from the server. If you delete everything under *More*, the app asks if it should delete the data on the server too.

If you're offline, the request is sent later. Published results stay public, but the next weekly update no longer includes your report.

If you clear your browser data or uninstall the app, the secret key is lost and your reports can't be found anymore. They're still deleted after 52 weeks. Some browsers clear website data on their own if you don't visit for a while.

### Who handles reports

The server's operator is responsible. The website names the operator and the companies that host the server, which can run on Cloudflare or on the operator's own machine. The weekly website build runs on GitHub and only reads the published results, never individual reports.

### Your rights

You must be 18 or older to send a report.

You can view and delete your reports yourself. To correct one, delete it and then send a new one. Sending a second report doesn't undo the mistake. In the Philippines you also have the rights listed in section 16 of [Republic Act 10173](https://lawphil.net/statutes/repacts/ra2012/ra_10173_2012.html), including the right to complain to the National Privacy Commission (privacy.gov.ph).
