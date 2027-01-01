// Runs the server on Node with its built-in SQLite. Configured with environment variables, see README.md.

import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { createApp, whyClosed } from './app.js';

const MINUTE = 60000;
const POSTS_A_MINUTE = 60; // per address, same as in wrangler.jsonc

export async function serve(settings) {
  const { DB = 'mobile-signal-map.sqlite', HOST = '127.0.0.1', PORT = '8080', ADDRESS_HEADER } = settings;

  const sqlite = new DatabaseSync(DB);
  // secure_delete overwrites deleted votes with zeros. Otherwise they stay in the file until the space is reused.
  sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA secure_delete = ON; PRAGMA busy_timeout = 5000');
  sqlite.exec(readFileSync(new URL('schema.sql', import.meta.url), 'utf8'));

  function db(statements) {
    sqlite.exec('BEGIN IMMEDIATE');
    try {
      const rows = statements.map(([sql, ...values]) => sqlite.prepare(sql).all(...values));
      sqlite.exec('COMMIT');
      return rows;
    } catch (error) {
      sqlite.exec('ROLLBACK');
      throw error;
    }
  }

  const posts = new Map(); // address -> requests this minute, only in memory
  function mayPost(address) {
    const n = (posts.get(address) ?? 0) + 1;
    posts.set(address, n);
    return n <= POSTS_A_MINUTE;
  }

  const app = createApp({ db, mayPost, settings });

  async function everyMinute() {
    posts.clear();
    try {
      await app.jobs();
      sqlite.exec('PRAGMA wal_checkpoint(TRUNCATE)'); // otherwise deleted votes stay in the write-ahead log
    } catch (error) {
      console.error(error);
    }
  }
  await everyMinute();
  const timer = setInterval(everyMinute, MINUTE);

  const server = createServer(async (req, res) => {
    // A proxy appends the address it sees to the list. Everything before that comes from the client.
    const proxied = ADDRESS_HEADER && req.headers[ADDRESS_HEADER.toLowerCase()]?.split(',').at(-1).trim();
    let response;
    try {
      const request = new Request(new URL(req.url, 'http://localhost'), {
        method: req.method,
        headers: req.headers,
        ...(req.method === 'POST' && { body: req, duplex: 'half' }),
      });
      response = await app.fetch(request, proxied || req.socket.remoteAddress);
    } catch {
      response = Response.json({ error: 'this is not a request we understand' }, { status: 400 });
    }
    res.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text());
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(Number(PORT), HOST, resolve));

  return {
    port: server.address().port,
    jobs: app.jobs,
    async close() {
      clearInterval(timer);
      await new Promise((resolve) => {
        server.close(resolve);
        server.closeIdleConnections();
      });
      sqlite.close();
    },
  };
}

// Starts the server only if this file is run, not imported. The path can contain a symlink.
if (existsSync(process.argv[1] ?? '') && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await serve(process.env);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, server.close);
  const closed = whyClosed(process.env);
  console.log(`Listening on port ${server.port}. ${closed ? `Takes no votes: ${closed}.` : 'Takes votes.'}`);
}
