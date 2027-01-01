# Security Policy

Please don't report security or privacy problems in a public issue. Go to the repository's **Security and quality** tab and choose **Report a vulnerability**. Only the maintainers can see the report. If the button is missing, open an issue that asks for a private contact, without any details.

Include the steps to reproduce, what you saw and the version. Test on your own copy, not with other people's data. The website and the [server](server) both run locally.

Only the latest version gets fixes. There are no paid rewards.

## Scope

Reports are especially useful if someone could:

- find out where a person was, or which reports came from the same phone
- read, change or delete someone else's reports
- get numbers for an area and network where fewer than 5 phones reported
- find an exact location, a token or a cell ID in published data
- see where a network has towers in a country that's left out because of a war
- change the website or the downloads

## Known limitations

There are no accounts, which leaves two known gaps:

- One person can pose as several phones. [docs/reports.md](docs/reports.md#limitations) covers the effect on results and the [limits per address](docs/reports.md#storage).
- By sending fake reports, comparing two weeks, or subtracting small areas from the larger one around them, someone can work out what a single report said, but not whose it is. See [docs/privacy.md](docs/privacy.md#published-numbers).

Ways to get around the existing limits are still worth reporting.
