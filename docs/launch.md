# Going online

Part 1 puts a map of your own online, from a copy of this repository. It needs no server, and nobody can send anything to it. Part 2 is
about reports from people and about the app.

# Part 1: A map of your own

GitHub builds the website and hosts it for nothing. You need an account there and a browser.

1. **[Fork this repository](../../../fork).** That makes a copy that is yours.
2. **Say where people will open it.** GitHub gives a copy with this name the address below. Write it into `website` in `site/config.json`, with
   your own name in it:

   ```json
   "website": "https://your-name.github.io/mobile-signal-map/",
   ```

   Leave `code` and `downloads` as they are while you use our data: the build gets it from the repository that `code` names. In
   `README.md`, put your address in place of ours. A test looks for it there.
3. **Let GitHub do the work.** In a fork the jobs are
   [switched off at first](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request): open the
   tab *Actions* and switch them on. Then choose *GitHub Actions* as the source under *Settings*, *Pages*.
4. **Publish.** Under *Actions*, open *Website* and press *Run workflow*. [The job](../.github/workflows/website.yml) gets the data, checks it, runs
   the tests, builds the website and puts it online. Run it again after every change that people should see.
5. **Look at it** on a phone, in a private window: `/`, `/ph.html`, and a place in Manila and one in Nairobi. The colours, the buttons and
   the words about the place must come.

**Keep the credits, and do not make money with it.** The speeds are Ookla's, and [their licence](../LICENSE-DATA.md) forbids that. It can count for a
page with advertisements too.

**How many visitors fit?** GitHub Pages takes websites up to 1 GB and allows
[about 100 GB of traffic a month](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits). The website has 170 MB. A
first visit takes up to 0.6 MB until the map has its colours, and more after that.

## Another host

The website is plain files and works in any folder of any host. This puts it into `build/site`:

```sh
npm ci
npm run get-data
npm run site
```

The privacy page says that GitHub hands out the pages and keeps the internet addresses of visitors. Change that sentence in
`site/i18n/en.json`, under `privacy`, and in [privacy.md](privacy.md#if-you-only-look).

## With data of your own

When you have [made the data yourself](data.md#make-the-files-yourself), it has to come from your repository. Write the address of that into `code` in
`site/config.json`. You need [GitHub's command line](https://cli.github.com) and `zip`.

**The data of the website.** The first command packs it and writes the checksums into `tools/base-data.sha256`. Commit that file.

```sh
node tools/pack-data.js
gh release create base-data data-ph.tar.gz data-world.tar.gz --latest=false --title "The data of the website" \
  --notes "npm run get-data takes it from here. Not all of it is free for everything: LICENSE-DATA.md says who may use which part."
```

**The tables for researchers.** The first command also checks them, and makes none when something is wrong. Open a few before you go on, because a
public file cannot be called back. Take the month in which you made them.

```sh
node tools/release.js
rm -rf build/tables && mkdir build/tables
(cd build/release && for folder in */; do zip -qrX "../tables/${folder%/}.zip" "$folder"; done)
gh release create tables-2026-12 build/tables/*.zip --title "Tables, December 2026" \
  --notes "One archive for each licence, each with a README that explains every column. Read docs/data.md first: it says what the tables cannot tell you."
```

Then write the address of this release into `downloads` in `site/config.json`, in place of the old one in `README.md` and `docs/data.md`, and its
name into `version` in `CITATION.cff`. `npm test` says which of them you forgot.

## Take it down again

| What | How | Good to know |
| --- | --- | --- |
| The website | *Actions*, *Website*, *Disable workflow*. Then *Settings*, *Pages*, [*Unpublish site*](https://docs.github.com/en/pages/getting-started-with-github-pages/unpublishing-a-github-pages-site) | Do the first one too, or the next run puts it online again. Browsers that have been here keep their copy of what they saw |
| One table | `gh release delete-asset tables-2026-12 speeds-ookla.zip` | |
| All tables | `gh release delete tables-2026-12 --cleanup-tag` | Take the address out of `site/config.json` and publish again |
| The data of the website | `gh release delete base-data --cleanup-tag` | The website stays, but nobody can build it any more |

How to take out one network or a whole country stands in [data.md](data.md#for-maintainers).

# Part 2: Reports and the app

**Planned, not in use: nobody takes reports yet, and the app is in no store.**

Sections 1 to 4 are for the **operator**, the person or group that runs a server and is responsible for the reports. The server refuses all
reports until the operator has filled in a name and an email address and has switched it on.

This part was not written by a lawyer. It says what we found on 30 December 2026, and how sure each point is:

- **confirmed**: it stands in the law, or on the page of the company it is about.
- **reported**: a law firm or a newspaper says so. The website of the National Privacy Commission (NPC) could not be
  opened for this page, so nothing here comes from its circulars directly. Read them yourself.
- **our advice**: we know of no rule that asks for it.

"The Act" is the Data Privacy Act of the Philippines,
[Republic Act 10173](https://lawphil.net/statutes/repacts/ra2012/ra_10173_2012.html).

## 1. What has to be ready

| | What | Why | How sure |
| --- | --- | --- | --- |
| 1 | **Somebody is responsible**: a person or a group, with a postal address and an email address that somebody reads | People must be told who has their data and how to reach them. The Act, section 16(b) | confirmed |
| 2 | **Somebody is named who answers for privacy** | The Act, section 21(b) | confirmed |
| 3 | **Registration with the NPC, or a sworn declaration that you do not have to register** | NPC Circular 2022-04. [A law firm's copy](https://www.alburolaw.com/registration-of-data-processing-system-and-designation-of-data-protection-officer-mandated-by-npc-circular-no-2022-04/) says who must register, and that it must happen within 20 days of the start. The NPC said in 2024 that small ones [still have to send the declaration](https://bworldonline.com/economy/2024/06/10/600908/npc-will-require-firms-handling-data-to-prove-registration-exemption/) | reported |
| 4 | **A privacy impact assessment, finished before the start** | NPC Circular 2026-01. [A law firm](https://www.privalex.com.ph/post/npc-circular-no--2026-01-what-the-new-privacy-impact-assessment-rules-require-and-how-they-differ-fr) says it is needed for eight kinds of work with data. One is work on a large scale, such as data of 10,000 people a year. We do not know if this project is one of the eight. Do it anyway | reported |
| 5 | **The consent text and the privacy page, checked by a lawyer** | The Act, section 16(b), lists what people must be told before their data comes in: what, why, how, who gets it, how long, who is responsible, and their rights. One of the rights is to complain to the NPC | confirmed |
| 6 | **A list of who holds the data, with company and country** | The Act, section 21: you stay responsible when another company holds it, also in another country | confirmed |
| 7 | **Deleting works.** Send a report, delete it, and see that it is gone, on the website and in the app | The Act, section 16(e), and [its rules](https://chanrobles.com/laws/republicacts/102_republicacts.php?id=10712), section 34(e): people can have their data removed when it is wrong, out of date, misused or no longer needed, and also when they take back their consent | confirmed |
| 8 | **`node tools/release-check.js` finds nothing** in the first download | A public file cannot be called back | our advice |
| 9 | **One page for yourself**: what you keep, why, who can see it, and when it is deleted | You need it for 3 and 4, and on the day something goes wrong | our advice |

**Under 18.** Working with the data of minors
[makes registration a duty](https://www.linklaters.com/en/insights/data-protected/data-protected---philippines)
(reported). So the form asks people to say that they are 18 or older. Do not ask for a birth date: age is "sensitive"
data (the Act, section 3(l), confirmed). School projects need their own check first.

## 2. What needs a lawyer

The most important first.

1. **Registration.** Do you have to register, or is a declaration enough? How does a group without a legal form do it?
2. **Who should be the operator?** One person carries the whole risk alone. A non-profit group or a university may be
   better.
3. **Libel.** A company [can sue for it](https://lawphil.net/judjuris/juri2005/jan2005/gr_141994_2005.html), and article
   354 of the Revised Penal Code treats a statement that harms somebody as malicious "even if it be true", unless there
   was a good reason for it (both confirmed). Show the lawyer the page of one real place. A good reason is written down:
   the rules of Republic Act 12234 tell the government to
   ["promote the use of crowdsourcing"](https://dev.lawyerly.ph/laws/100702) so that the public can report how good the
   internet is (reported, from a copy of the rules).
4. **The consent text** and the line about being 18.
5. **Five phones.** Does the NPC see answers from 5 phones or more as anonymous? We found no number in Philippine rules.
6. **Every new country.** European privacy law
   [also applies outside Europe](https://www.legislation.gov.uk/eur/2016/679/article/3/adopted) when a service is offered
   to people there (confirmed). Keep `COUNTRIES` to the ones you have checked.

## 3. Open reports

1. **Start the server**, still closed, with the address of the website in `ORIGINS`.
   [server/README.md](../server/README.md) has the steps.
2. **Fill in `site/config.json`**: `server`, `operator` with name and email, and `hosts` (the companies and countries from
   row 6 of section 1, in words). The privacy page already says that Cloudflare
   [keeps copies](https://developers.cloudflare.com/d1/reference/time-travel/) of the whole database for 7 days, or 30
   days on the paid plan, and that deleted reports stay in them for that long (confirmed).
3. **Tell GitHub where the server is.** Under *Settings*, *Secrets and variables*, *Actions*, *Variables*, add
   `SERVER_URL` with its address. From then on the job *Website* also runs by itself every week and gets the new answers.
4. **Run the job *Website* once yourself**, and look at the report form and the privacy page of the website.
5. **Open**: set `OPEN` to `yes`. Send one report yourself and delete it.

## 4. When it is open

**Every week:**

- See if the job *Website* ran. It is planned twice, in case the first time fails. GitHub
  [can drop a planned run](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)
  when it is busy, and it switches planned jobs off when nothing happened in the repository for 60 days (confirmed). You
  can start it yourself at any time.
- Look at the reports that were held back. server/README.md says how.

**When something goes wrong:** set `OPEN` to `no`. Reports then wait on the phones, people can still delete theirs, and
the website stays as it is. If somebody got data they should not have, write down what happened and when. In serious
cases the NPC and the people must be told
[within 72 hours](https://www.linklaters.com/en/insights/data-protected/data-protected---philippines) (reported).

**When somebody complains, also a network:** the same answer for everyone. Look at the numbers, correct mistakes in
public, and keep an answer that follows the rules.

**When you move the server** to a new address, keep the old address working as well, with the same database behind it. The
app sends to the server that its owner agreed to, and does not follow you by itself.

**Free plans have limits.** server/README.md says how many reports fit.

## 5. The app

- **Try it on real phones first.** So far it has run only on an emulator.
  [android/README.md](../android/README.md#try-it-on-an-emulator) says what to look at, and how to sign it (our advice).
- **Google Play**: a personal account made after 13 November 2023 first needs
  [12 testers for 14 days without a break](https://support.google.com/googleplay/android-developer/answer/14151465)
  (confirmed).
- **F-Droid** wants [6 months of development in public](https://f-droid.org/docs/Inclusion_Policy/), with a few exceptions
  (confirmed).
- **Outside the stores**: Google has started to ask that
  [developers prove who they are](https://developer.android.com/developer-verification), and plans to do so for all apps
  on certified Android phones in 2027 (confirmed).
