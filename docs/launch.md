# Hosting your own copy

The website is static. GitHub builds and hosts it for free, and you can set it up in the browser.

1. [Fork this repository](../../../fork).
2. In `site/config.json`, set `website` to the address of your copy. With the default repository name, that's:

   ```json
   "website": "https://your-name.github.io/mobile-signal-map/",
   ```

   Leave `code` and `downloads` unchanged if you're using the project's data. The build downloads it from the repository set in `code`. Replace the website address in `README.md` too, because a test checks it.
3. Open the *Actions* tab and enable workflows, which are [disabled in new forks](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request). Then go to *Settings*, *Pages* and select *GitHub Actions* as the source.
4. In *Actions*, open *Website* and click *Run workflow*. The [workflow](../.github/workflows/website.yml) downloads and verifies the data, runs the tests, builds the site and publishes it. Run it again whenever you want to publish changes.
5. Check `/` and `/ph.html` on a phone in a private window, and open one place in Manila and one in Nairobi. Make sure the map colors, buttons and place panel load.

Keep the credits. The speed data is licensed for [non-commercial use only](../LICENSE-DATA.md), which can rule out pages with ads.

The site is 170 MB, and a first visit loads up to 0.6 MB before the map is colored in. GitHub Pages [allows](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) sites up to 1 GB and about 100 GB of traffic per month.

## Other hosts

The site works from any folder on any static host. To build it into `build/site`:

```sh
npm ci
npm run get-data
npm run site
```

The privacy page says that GitHub hosts the site and stores visitors' IP addresses. Update that under `privacy` in `site/i18n/en.json` and in [privacy.md](privacy.md#browsing-the-map).

## With data of your own

If you've [built the data yourself](data.md#building-the-data), host it in your own repository and set `code` in `site/config.json` to its address. You'll need the [GitHub CLI](https://cli.github.com) and `zip`.

### Website data

This packs the data and writes the checksums to `tools/base-data.sha256`. Commit that file.

```sh
node tools/pack-data.js
gh release create base-data data-ph.tar.gz data-world.tar.gz --latest=false --title "Website data" \
  --notes "Downloaded by npm run get-data. Parts of it have different licenses, see LICENSE-DATA.md."
```

### CSV tables

The first command also validates the tables and stops if it finds a problem. Look through a few of them before publishing. Use the month you built them in the release name.

```sh
node tools/release.js
rm -rf build/tables && mkdir build/tables
(cd build/release && for folder in */; do zip -qrX "../tables/${folder%/}.zip" "$folder"; done)
gh release create tables-2026-12 build/tables/*.zip --title "Tables, December 2026" \
  --notes "One archive per license. Each has a README that describes the columns. See docs/data.md for the limitations."
```

Then update the release address in `downloads` in `site/config.json`, `README.md` and `docs/data.md`, and `version` in `CITATION.cff`. `npm test` reports any you missed.

## Taking it down

| What | How |
| --- | --- |
| Website | In *Actions*, *Website*, choose *Disable workflow*, or the next run publishes it again. Then go to *Settings*, *Pages* and choose [*Unpublish site*](https://docs.github.com/en/pages/getting-started-with-github-pages/unpublishing-a-github-pages-site). Browsers keep what they've cached |
| One table | `gh release delete-asset tables-2026-12 speeds-ookla.zip` |
| All tables | `gh release delete tables-2026-12 --cleanup-tag`. Then clear `downloads` in `site/config.json` and publish again |
| Website data | `gh release delete base-data --cleanup-tag`. The website stays up but can't be rebuilt |

To remove a single network or country, see [data.md](data.md#networks-outside-the-philippines).

## Running a report server

Reports aren't open yet, and the app isn't in any store. If you run a server, you're its operator and responsible for the reports it stores. The server rejects all reports until you set a name and email address and switch it on.

### Legal requirements in the Philippines

Last checked on 30 December 2026. This isn't legal advice. "The Act" is the Data Privacy Act, [Republic Act 10173](https://lawphil.net/statutes/repacts/ra2012/ra_10173_2012.html). Items marked * come from law firms or news reports, because the website of the National Privacy Commission (NPC) couldn't be opened. Read its circulars before relying on them.

| Requirement | Source |
| --- | --- |
| A responsible person or group, with a postal address and a monitored email address | The Act, section 16(b) |
| A named person accountable for data privacy | The Act, section 21(b) |
| NPC registration within 20 days of launch, or a sworn declaration that you're exempt * | NPC Circular 2022-04 ([copy](https://www.alburolaw.com/registration-of-data-processing-system-and-designation-of-data-protection-officer-mandated-by-npc-circular-no-2022-04/)). Small operators [still have to send the declaration](https://bworldonline.com/economy/2024/06/10/600908/npc-will-require-firms-handling-data-to-prove-registration-exemption/) |
| A privacy impact assessment before launch * | NPC Circular 2026-01, which [requires one](https://www.privalex.com.ph/post/npc-circular-no--2026-01-what-the-new-privacy-impact-assessment-rules-require-and-how-they-differ-fr) for eight kinds of processing, including large-scale processing such as 10,000 people a year. It's unclear if this project is covered, so do one anyway |
| A consent text and privacy page that state what is collected, why, how, who receives it, for how long, who is responsible and what rights people have, including the right to complain to the NPC | The Act, section 16(b) |
| A list of companies that hold the data, and their countries. You stay responsible for data they process, also abroad | The Act, section 21 |
| Deletion of data that's wrong, outdated, misused or no longer needed, and when someone withdraws consent. Test deletion on the website and in the app | The Act, section 16(e), and its [implementing rules](https://chanrobles.com/laws/republicacts/102_republicacts.php?id=10712), section 34(e) |

Processing data of minors [makes registration mandatory](https://www.linklaters.com/en/insights/data-protected/data-protected---philippines) *, so the form asks people to confirm they're 18 or older. Don't ask for a birth date: age is sensitive personal information under section 3(l). School projects need a separate review.

Keep a one-page record of what you store, why, who can access it and when it's deleted. Run `node tools/release-check.js` before you publish the first download.

Ask a lawyer about:

1. Registration or exemption, and how it works for a group without a legal entity.
2. Who should be the operator. An individual carries the whole risk alone, so a non-profit or university may be a better fit.
3. Libel. Companies [can sue](https://lawphil.net/judjuris/juri2005/jan2005/gr_141994_2005.html), and article 354 of the Revised Penal Code presumes malice in a defamatory statement "even if it be true" unless there was a good reason for it. The rules of Republic Act 12234, which tell the government to ["promote the use of crowdsourcing"](https://dev.lawyerly.ph/laws/100702) for reports on internet quality, may count as one *. Show the lawyer a real place on the map.
4. The consent text and the age confirmation.
5. Anonymity. No threshold was found in the Philippine rules, so ask if the NPC accepts results from 5 or more phones as anonymous.
6. Other countries. The GDPR [also applies to operators outside Europe](https://www.legislation.gov.uk/eur/2016/679/article/3/adopted) who offer a service to people there. Only enable countries in `COUNTRIES` that you've checked.

### Opening reports

1. Start the server with `OPEN` unset and the website's address in `ORIGINS`. See [server/README.md](../server/README.md).
2. In `site/config.json`, fill in `server`, `operator` (name and email) and `hosts` (the companies that hold the data, with their countries).
3. On GitHub, go to *Settings*, *Secrets and variables*, *Actions*, *Variables* and set `SERVER_URL` to the server's address. The *Website* workflow then runs weekly and includes new results.
4. Run the workflow once and check the report form and privacy page.
5. Set `OPEN` to `yes`. Send a report and delete it again.

### Operating

- Every week, check that the *Website* workflow ran and [review held reports](../server/README.md#reviewing-held-reports). GitHub [can skip scheduled runs](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) under load, and disables them after 60 days without repository activity. You can start the workflow manually.
- If something goes wrong, set `OPEN` to `no`. New reports wait on the phones, people can still delete theirs, and the website stays as it is.
- If someone gained access to data they shouldn't have, write down what happened and when. Serious breaches must be reported to the NPC and the people affected [within 72 hours](https://www.linklaters.com/en/insights/data-protected/data-protected---philippines) *.
- Treat complaints from networks like any other. Check the numbers, correct errors publicly, and keep results that follow the rules.
- If you change the server's address, keep the old one working with the same database. The app keeps sending to the server its user agreed to.

### Publishing the app

- Test it on real phones first. So far it has only run on an emulator. See [android/README.md](../android/README.md#before-a-release).
- Google Play requires [12 testers for 14 consecutive days](https://support.google.com/googleplay/android-developer/answer/14151465) for personal accounts created after 13 November 2023.
- F-Droid asks for [6 months of public development](https://f-droid.org/docs/Inclusion_Policy/), with a few exceptions.
- Outside the stores, Google has started requiring [developer verification](https://developer.android.com/developer-verification). It plans to extend it to all apps on certified Android phones in 2027.
