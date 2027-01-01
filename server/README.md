# Running the server

The server takes reports, adds them up once a week, and gives out only the added-up numbers. The website is
complete without it. You need a server only to take reports.

[docs/design.md](../docs/design.md) says exactly what it accepts, answers and stores. This page is for the person who
runs one. We call that person the operator.

**Read [docs/launch.md](../docs/launch.md) before you open.** The operator is responsible for the reports of other
people. The server is closed until `OPEN` is `yes` and `OPERATOR_NAME` and `OPERATOR_EMAIL` are filled in. A closed
server refuses new reports, and still deletes old ones for everyone who asks.

## Settings

| Name | If you leave it out | What it is |
| --- | --- | --- |
| `OPEN` | `no` | `yes` takes reports |
| `OPERATOR_NAME`, `OPERATOR_EMAIL` | empty | Who is responsible. Put the same in `site/config.json`, where people can see it |
| `COUNTRIES` | `ph` | The countries you take reports from, like `ph,np`. [How to add one](../docs/add-a-country.md) |
| `ORIGINS` | empty | The websites that may send reports, like `https://map.example`. Separate them with commas. The app does not need this |

Only on your own computer:

| Name | If you leave it out | What it is |
| --- | --- | --- |
| `DB` | `mobile-signal-map.sqlite` | The database file |
| `HOST`, `PORT` | `127.0.0.1`, `8080` | Where the server listens |
| `ADDRESS_HEADER` | empty | Behind another web server: the header in which that one writes the visitor's address. See below |

To see if it works, open `/v1/health`. It answers `{"ok":true,"open":true,"method":2}`.

## On Cloudflare

You need an account at Cloudflare and Node 22.19 or newer. Write your settings in `wrangler.jsonc`. Then, from the top
folder of the project:

```sh
npm ci
npm ci --prefix server
cd server
npx wrangler login
npx wrangler deploy
npx wrangler d1 execute DB --remote --file schema.sql
```

`deploy` also makes the database, and the last command makes the tables in it. Run `npx wrangler deploy` again after every
change of the settings or the code.

`wrangler.jsonc` turns two things off. Leave them off: Cloudflare's logs keep the address of every visitor, and its
version addresses would keep an old, open version running after you have closed the server.

### How much the free plan takes

**About 1,100 new visits a day, all year.** A visit is one phone at one place on one network, and it becomes up to 4
votes that stay for a year. The weekly run reads 3 rows for each stored vote, and the free plan has
[5 million a day](https://developers.cloudflare.com/d1/platform/pricing/). So there is room for about 400,000 visits. A
phone that reports the same place again replaces its votes and needs no new room.

**About 7,000 new visits on a busy day.** Each one writes 14 rows: 4 votes, 5 counts for the crowding rule, and the
deletion of those counts the next day. The free plan has 100,000 a day.

**About 50,000 answers.** The weekly run writes 2 rows for each answer. After a year it also deletes the votes of a whole
week, and then there is room for only about half as many answers.

At a daily limit the server answers with errors until 00:00 UTC (08:00 in Manila). Phones keep their reports and send
them later. A weekly run that failed for this reason is done at 08:10, and the website has the new answers at about
09:30. That does not help when the database is too full: then expect the run to fail every time, and take the paid plan.
It costs [5 dollars a month](https://developers.cloudflare.com/workers/platform/pricing/) and has far more.

The rows were counted in Cloudflare's simulator on our own computer.

## On your own computer

You need Node 22.13 or newer.

```sh
npm ci --omit=dev
OPEN=yes OPERATOR_NAME="Your name" OPERATOR_EMAIL=you@example.org ORIGINS=https://map.example node server/node.js
```

Or in a container, with the settings in a file `settings.env`, one `NAME=value` on each line:

```sh
docker build -f server/Dockerfile -t mobile-signal-map-server .
docker run -d --name mobile-signal-map --restart unless-stopped -p 127.0.0.1:8080:8080 -v mobile-signal-map:/data \
  --env-file settings.env mobile-signal-map-server
```

**Put a web server with HTTPS in front of it.** With [Caddy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)
this is the whole `Caddyfile`:

```
reports.example.org {
	reverse_proxy 127.0.0.1:8080
}
```

- Set `ADDRESS_HEADER=X-Forwarded-For`. Without it, all visitors seem to come from one address, and the crowding rule
  holds back nearly every report.
- Set it only if that web server fills in the header itself, as Caddy does, and nobody can reach port 8080 around it.
  Otherwise visitors can make up addresses. The server uses the last address in the header.
- Do not turn on the access log of that web server. It would keep the address and time of every report.

On a laptop that was busy with other work, this took more than 1,000 visits a second for one minute, and none failed. A
weekly run in the middle of that minute made some of them wait for up to 3 seconds.

## What you do as the operator

These are questions to the database. Put the SQL in place of `...`:

| Where the server runs | Command |
| --- | --- |
| Cloudflare | `npx wrangler d1 execute DB --remote --command "..."` in the folder `server` |
| Container | `docker exec mobile-signal-map sqlite3 /data/mobile-signal-map.sqlite "..."` |
| Your own computer | `sqlite3 mobile-signal-map.sqlite "..."` |

**Look at the votes that are held back.** When more than 3 new phones a day report the same barangay and network from
one address, the server keeps the rest out of the results. The same goes for a small hexagon, for a town or a big hexagon
after 10 phones, and for everything after 2,000 new votes a day from one address. That can be somebody who pretends to be
many phones. It can also be a school, or a mobile network that gives many phones one address. With IPv6, all addresses of
one /56 count as one, because a home often gets that many.

```sql
SELECT area, network, level, kind, week, count(*) FROM votes WHERE held = 1 GROUP BY 1, 2, 3, 4, 5 ORDER BY 6 DESC;
```

Release or delete them for one area:

```sql
UPDATE votes SET held = 0 WHERE area = 'ph:0500506012' AND network = 'globe';
DELETE FROM votes WHERE held = 1 AND area = 'ph:0500506012' AND network = 'globe';
```

**The weekly run** starts by itself on Monday at 00:00 in Manila. To have new results sooner, use `DELETE FROM run;`. The
run then happens within a minute, or on Cloudflare the next time the server wakes up by itself, at 00:10 UTC.

**Copies of the database** keep votes that people have deleted since. If you make copies, delete them after a few days
and say so in your privacy page. Cloudflare makes them by itself and you cannot turn that off: it can bring back
[every minute of the last 7 days](https://developers.cloudflare.com/d1/reference/time-travel/), or 30 days on the paid
plan. That includes the salts of the crowding rule. Somebody who has the counts and the salt of a day can find out which
addresses sent votes for an area, by trying all addresses.

## What it cannot stop

- One person with one address can pretend to be five phones in a place within a day, and five are enough for an answer.
  The limits for each address only slow down how many places that person reaches. With many addresses, nothing stops it.
- One sender can use up the free plan of Cloudflare for that day within minutes. It has
  [100,000 requests a day](https://developers.cloudflare.com/workers/platform/limits/), and the ones we refuse count too.
  Reports then wait on the phones. The paid plan has no such limit, but there a flood costs money.

## Tests

`npm test` in the top folder. After `npm ci --prefix server`, and with Node 22.19 or newer, it sends the same requests to
Cloudflare's simulator as well. In the folder `server`, `npx wrangler deploy --dry-run` checks `wrangler.jsonc` and says
what it would upload. Neither needs an account.
