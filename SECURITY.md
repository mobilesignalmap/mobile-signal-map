# Security and privacy problems

Please do not write about these in a public issue. Open the tab **Security and quality** of this repository on GitHub and
choose **Report a vulnerability**. Only the maintainers can read it. If the button is not there, open an issue that says
only that you found a problem and need a private way to describe it.

We want to know when someone could:

- find out where a person was, or which reports came from the same phone;
- read, change or delete reports of others;
- get numbers for an area and network where fewer than 5 phones reported;
- find an exact position, a token or an antenna number in anything we publish;
- see on the map or in the downloads where a network has masts in a country that we leave out because of a war;
- change the website or the downloads.

It helps to say what you did, what you saw, and which version it was. Please try it on your own copy, not with other
people's data: [`server/`](server) and the website both run on one computer.

Only the newest version gets fixes. We cannot pay rewards.

Already known, because there are no accounts:

- One person can pretend to be several phones. [docs/method.md](docs/method.md#6-what-the-answers-cannot-say) says how far
  that goes, and [docs/design.md](docs/design.md#storage) says what slows it down.
- With made-up reports, by comparing two weeks, or by taking small areas away from the big one around them, somebody can
  work out what a single report said, but not whose it is.
  [docs/privacy.md](docs/privacy.md#what-becomes-public) explains it.

A way around the limits that are there is still worth a report.
