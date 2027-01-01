# Report server

Accepts signal reports, aggregates them once a week and serves only the aggregated results. The website works without it. Reports aren't open yet, so there's no public server.

The API and storage are specified in [docs/reports.md](../docs/reports.md). Before you accept reports from other people, read [the legal requirements](../docs/launch.md#running-a-report-server). As the operator, you're responsible for their data.

The server rejects new reports until `OPEN` is `yes` and both `OPERATOR_NAME` and `OPERATOR_EMAIL` are set. Deleting old reports always works.

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `OPEN` | `no` | Set to `yes` to accept reports |
| `OPERATOR_NAME`, `OPERATOR_EMAIL` | empty | Who is responsible. Use the same values in `site/config.json`, where visitors can see them |
| `COUNTRIES` | `ph` | Countries to accept reports from, such as `ph,np`. See [how to add one](../docs/add-a-country.md#networks-for-the-app-and-server) |
| `ORIGINS` | empty | Websites that may send reports, separated by commas. The app doesn't need this |

For Node.js only:

| Variable | Default | Description |
| --- | --- | --- |
| `DB` | `mobile-signal-map.sqlite` | Database file |
| `HOST`, `PORT` | `127.0.0.1`, `8080` | Listening address |
| `ADDRESS_HEADER` | empty | Header with the client IP when running behind a [reverse proxy](#reverse-proxy) |

To check the server, open `/v1/health`. It returns `{"ok":true,"open":true,"method":2}`.

## Cloudflare Workers

You'll need a Cloudflare account and Node.js 22.19 or newer. Set the variables in `wrangler.jsonc`, then run this from the repository root:

```sh
npm ci
npm ci --prefix server
cd server
npx wrangler login
npx wrangler deploy
npx wrangler d1 execute DB --remote --file schema.sql
```

`deploy` creates the database, and the last command creates its tables. Run `npx wrangler deploy` again after changing the configuration or code.

`wrangler.jsonc` disables logs and preview URLs. Keep both off. Logs would store visitors' IP addresses, and old preview URLs would keep accepting reports after you close the server.

### Free plan limits

| Limit | Capacity |
| --- | --- |
| [5 million rows read per day](https://developers.cloudflare.com/d1/platform/pricing/) | About 400,000 stored visits, or 1,100 new ones a day for a year. The weekly run reads 3 rows per vote |
| 100,000 rows written per day | About 7,000 new visits on a single day, at 14 rows each |
| The same limit during the weekly run | About 50,000 results at 2 rows each, or about half after the first year, when old votes are also deleted |

These are estimates from Cloudflare's local simulator. A visit is one phone at one place on one network, stored as up to 4 votes for a year.

When a daily limit is reached, the server returns errors until 00:00 UTC (08:00 in Manila), and phones retry later. A failed weekly run is repeated at 08:10. If the database is too large for the limit, every run fails until you switch to the [paid plan](https://developers.cloudflare.com/workers/platform/pricing/) at $5 a month.

## Node.js

You'll need Node.js 22.13 or newer.

```sh
npm ci --omit=dev
OPEN=yes OPERATOR_NAME="Your name" OPERATOR_EMAIL=you@example.org ORIGINS=https://map.example node server/node.js
```

### Docker

Put the configuration in `settings.env`, one `NAME=value` per line.

```sh
docker build -f server/Dockerfile -t mobile-signal-map-server .
docker run -d --name mobile-signal-map --restart unless-stopped -p 127.0.0.1:8080:8080 -v mobile-signal-map:/data \
  --env-file settings.env mobile-signal-map-server
```

### Reverse proxy

Run the server behind a proxy with HTTPS. A complete `Caddyfile` for [Caddy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy):

```
reports.example.org {
	reverse_proxy 127.0.0.1:8080
}
```

- Set `ADDRESS_HEADER=X-Forwarded-For`. Without it, all reports appear to come from one address and nearly all of them are held. The server uses the last address in the header.
- Only set it if the proxy fills in the header itself, as Caddy does, and port 8080 can't be reached directly. Otherwise clients can fake their address.
- Keep the proxy's access log off. It would record the IP address and time of every report.

In a one-minute load test on a laptop, the server handled more than 1,000 visits per second without errors. Some requests took up to 3 seconds while the weekly run was in progress.

## Operation

These tasks use SQL. Replace `...` with the query:

| Setup | Command |
| --- | --- |
| Cloudflare | `npx wrangler d1 execute DB --remote --command "..."` in the `server` folder |
| Docker | `docker exec mobile-signal-map sqlite3 /data/mobile-signal-map.sqlite "..."` |
| Node.js | `sqlite3 mobile-signal-map.sqlite "..."` |

### Reviewing held reports

The server holds reports back from the results when too many new phones report from one address in a day. The limits are 3 for the same network in a barangay or small hexagon, 10 in a town or large hexagon, and 2,000 votes in total. IPv6 addresses are grouped by /56. Held reports can be abuse, but also a school or a mobile network that shares one address among many phones.

To list them:

```sql
SELECT area, network, level, kind, week, count(*) FROM votes WHERE held = 1 GROUP BY 1, 2, 3, 4, 5 ORDER BY 6 DESC;
```

To release or delete them for one area:

```sql
UPDATE votes SET held = 0 WHERE area = 'ph:0500506012' AND network = 'globe';
DELETE FROM votes WHERE held = 1 AND area = 'ph:0500506012' AND network = 'globe';
```

### Weekly run

Results are updated on Mondays at 00:00 in Manila. To update them sooner, run `DELETE FROM run;`. On Node.js the run starts within a minute, on Cloudflare at the next scheduled wake-up at 00:10 UTC.

### Backups

Backups contain reports that have since been deleted, and the daily salts for counting reports per address. With a salt and the counts of that day, the addresses that reported an area can be found by trying all of them. Delete your backups after a few days and mention them on your privacy page. Cloudflare keeps its own [for 7 days](https://developers.cloudflare.com/d1/reference/time-travel/), or 30 on the paid plan, and this can't be turned off.

## Known limitations

- One person with one address can pose as five phones at a place within a day, which is enough for a result. The limits only slow down how many places they can reach. With many addresses, nothing stops them.
- A single client can use up the free plan's [100,000 requests a day](https://developers.cloudflare.com/workers/platform/limits/) within minutes, because rejected requests count too. Reports then wait on the phones. The paid plan has no daily limit, but a flood of requests costs money.

## Tests

Run `npm test` in the repository root. After `npm ci --prefix server`, with Node.js 22.19 or newer, it also tests the server in Cloudflare's simulator. To validate `wrangler.jsonc`, run `npx wrangler deploy --dry-run` in `server`.
