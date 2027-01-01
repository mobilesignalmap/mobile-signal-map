// Accepts votes, groups them once a week and returns only the totals. The API is specified in docs/reports.md.
// It doesn't depend on the host. worker.js and node.js provide:
//   db(statements)    runs a list of [sql, ...values] in one transaction and returns the rows of each
//   mayPost(address)  false if this address sent too many requests in the last minute
//   settings          OPEN, COUNTRIES, ORIGINS, OPERATOR_NAME and OPERATOR_EMAIL, all strings

import { cellToParent } from 'h3-js';
import { parseArea } from '../core/area.js';
import { FRESH_WEEKS, KEEP_WEEKS, LEVELS, METHOD, MIN_PHONES } from '../core/rules.js';
import { isToken, makeToken, newSecret } from '../core/token.js';
import { weekOfDay } from '../core/week.js';
import ph from '../networks/ph.json' with { type: 'json' };
import countries from './countries.json' with { type: 'json' };

const COUNTRIES = Object.fromEntries([ph].map(({ country, networks }) => {
  const { place, town, cells } = countries[country];
  return [country, {
    country,
    networks: new Set(networks.map((network) => network.id)),
    place: new RegExp(place),
    town: new RegExp(town),
    cells: new Set(cells),
  }];
}));

const MAX_VOTES = 16;
const MAX_AREAS = 4;
const MAX_NETWORKS = 4;
const MAX_TOKENS = 500;
const VOTES_BYTES = 16 * 1024;
const FORGET_BYTES = 32 * 1024; // 500 tokens are more than 16 KB
const CROWD_SMALL = 3; // new phones per day from one address, for one network in a barangay or small hexagon
const CROWD_BIG = 10; // the same for a town or large hexagon
const CROWD_DAY = 2000; // the same for all areas and networks together. A phone with two SIMs on a long trip makes about 800
const PAGE = 1000;

const HOUR = 3600000;
const today = () => Math.floor(Date.now() / (24 * HOUR)); // days since 1970-01-01, UTC

/** The last full week in Manila. When it changes, the results have to be rebuilt. */
const lastFullWeek = () => weekOfDay(Math.floor((Date.now() + 8 * HOUR) / (24 * HOUR))) - 1;

const COUNT_CROWD = `
  INSERT INTO crowds (key, day, n) SELECT ?, ?, 1 WHERE NOT EXISTS (SELECT 1 FROM votes WHERE token = ?)
  ON CONFLICT (key) DO UPDATE SET n = n + 1`;

const COUNT_DAY = `
  INSERT INTO crowds (key, day, n) SELECT ?, ?, count(*) FROM json_each(?) WHERE NOT EXISTS (SELECT 1 FROM votes WHERE token = value)
  HAVING count(*) > 0 ON CONFLICT (key) DO UPDATE SET n = n + excluded.n`;

// An existing vote keeps its area, network and "held", even if two requests arrive at the same time.
const SAVE_VOTE = `
  INSERT INTO votes (token, area, network, kind, week, level, inside, outside, usual, powercut, showed5g, held)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, EXISTS (SELECT 1 FROM crowds WHERE (key = ? AND n > ?) OR (key = ? AND n > ${CROWD_DAY})))
  ON CONFLICT (token) DO UPDATE SET kind = excluded.kind, week = excluded.week, level = excluded.level,
    inside = excluded.inside, outside = excluded.outside, usual = excluded.usual, powercut = excluded.powercut, showed5g = excluded.showed5g
  WHERE area = excluded.area AND network = excluded.network`;

const perLevel = (item) => `json_array(${LEVELS.map((_, level) => item(level))})`;
const levels = (column) => `
    'n', ${perLevel((level) => `sum(${column} = ${level})`)},
    'w', ${perLevel((level) => `sum((${column} = ${level}) * weight)`)}`;
const whenEnough = (column, value, more = '') => `json(CASE WHEN count(${column}) >= ${MIN_PHONES} ${more} THEN ${value} END)`;

// Phones in "n" but not in "inside" can be calculated by subtraction, so there have to be none or at least MIN_PHONES. The
// same goes for "outside", and for phones in neither. tools/results.js and release-check.js check this again.
const HIDES = (left) => `(${left} = 0 OR ${left} >= ${MIN_PHONES})`;
const INSIDE = HIDES('count(*) - count(inside)');
const OUTSIDE = `${HIDES('count(*) - count(outside)')}
  AND NOT (count(inside) >= ${MIN_PHONES} AND ${INSIDE} AND abs(count(*) - count(inside) - count(outside)) BETWEEN 1 AND ${MIN_PHONES - 1})`;
const place = (column, hides) => whenEnough(column, `json_object(${levels(column)})`, `AND ${hides}`);

const GROUP = `
  INSERT INTO results (area, network, row)
  SELECT area, network, json_object('area', area, 'network', network, ${levels('level')},
    'people', sum(kind = 'person'),
    'usual', sum(level = 0 AND usual IS 1),
    'short', json(CASE max(week) FILTER (WHERE level = 0) - min(week) FILTER (WHERE level = 0) <= 1 WHEN 1 THEN 'true' WHEN 0 THEN 'false' END),
    'last', strftime('%Y-%m', max(week) * 604800, 'unixepoch'),
    'inside', ${place('inside', INSIDE)},
    'outside', ${place('outside', OUTSIDE)},
    'powercut', ${whenEnough('powercut', 'json_array(sum(powercut = 1), sum(powercut = 0))')},
    'showed5g', ${whenEnough('showed5g', "'true'")})
  FROM (SELECT *, CASE WHEN week > ? THEN 1 ELSE 0.5 END AS weight FROM votes WHERE held = 0)
  GROUP BY area, network HAVING count(*) >= ${MIN_PHONES}`;

/** Why the server is closed, or null if it accepts votes. */
export function whyClosed({ OPEN, OPERATOR_NAME, OPERATOR_EMAIL }) {
  if (OPEN !== 'yes') return 'OPEN is not "yes"';
  if (!OPERATOR_NAME?.trim()) return 'OPERATOR_NAME is not set';
  if (!/^\S+@\S+$/.test(OPERATOR_EMAIL?.trim())) return 'OPERATOR_EMAIL is not set';
  return null;
}

export function createApp({ db, mayPost, settings }) {
  const open = whyClosed(settings) === null;
  const origins = list(settings.ORIGINS).map((origin) => new URL(origin).origin);
  const here = list(settings.COUNTRIES || 'ph').map((code) => {
    if (!COUNTRIES[code]) throw new Error(`COUNTRIES: "${code}" is not a country we know`);
    return COUNTRIES[code];
  });

  async function takeVotes(request, address) {
    if (!open) throw new Refusal(503, 'closed');
    const from = blockOf(address);
    if (!(await mayPost(from))) throw new Refusal(429, 'too many reports from this address, try again in a minute');
    const votes = readVotes(await readJson(request, VOTES_BYTES), here);

    const day = today();
    const [, [{ salt }], ...moved] = await db([
      ['INSERT INTO salts (day, salt) VALUES (?, ?) ON CONFLICT DO NOTHING', day, newSecret()],
      ['SELECT salt FROM salts WHERE day = ?', day],
      ...votes.map((v) => ['SELECT 1 FROM votes WHERE token = ? AND (area <> ? OR network <> ?)', v.token, v.area, v.network]),
    ]);
    moved.forEach((rows, i) => check(!rows.length, 'this token belongs to another area or network', `votes[${i}].token`));

    const all = await makeToken(salt, from, '');
    const statements = [[COUNT_DAY, all, day, JSON.stringify(votes.map(({ token }) => token))]];
    for (const v of votes) {
      const key = await makeToken(salt, `${from}|${v.area}`, v.network); // the same HMAC, with the salt as the secret
      statements.push(
        [COUNT_CROWD, key, day, v.token],
        [SAVE_VOTE, v.token, v.area, v.network, v.kind, v.week, v.level, v.inside, v.outside, v.usual, v.powercut, v.showed5g, key, v.crowd, all],
      );
    }
    await db(statements);
    return { saved: votes.length };
  }

  async function forget(request) {
    const { tokens } = checkFields(await readJson(request, FORGET_BYTES), ['tokens']);
    check(Array.isArray(tokens) && tokens.length <= MAX_TOKENS, `this must be a list of at most ${MAX_TOKENS} tokens`, 'tokens');
    tokens.forEach((token, i) => check(isToken(token), 'this is not a token', `tokens[${i}]`));
    const [removed] = await db([['DELETE FROM votes WHERE token IN (SELECT value FROM json_each(?)) RETURNING 1', JSON.stringify(tokens)]]);
    return { removed: removed.length };
  }

  async function results(request) {
    const after = (new URL(request.url).searchParams.get('after') ?? '|').split('|');
    check(after.length === 2, 'this must be the "next" of the page before', 'after');
    const [[run], page] = await db([
      ['SELECT week, method FROM run'],
      ['SELECT area, network, row FROM results WHERE (area, network) > (?, ?) ORDER BY area, network LIMIT ?', ...after, PAGE],
    ]);
    const last = page[PAGE - 1];
    const head = { method: run?.method ?? METHOD, week: run?.week ?? null, next: last ? `${last.area}|${last.network}` : null };
    // The rows are already JSON text, and joining them is cheaper than parsing and writing them again.
    return `${JSON.stringify(head).slice(0, -1)},"rows":[${page.map(({ row }) => row)}]}`;
  }

  const routes = {
    'POST /v1/votes': takeVotes,
    'POST /v1/forget': forget,
    'GET /v1/results': results,
    'GET /v1/health': () => ({ ok: true, open, method: METHOD }),
  };

  async function answer(request, address) {
    const origin = request.headers.get('origin');
    // Without this check, any web page could send votes from its visitors' addresses.
    if (origin && !origins.includes(origin)) return reply(403, { error: 'this website is not in ORIGINS' });
    const allow = origin ? { 'access-control-allow-origin': origin, 'access-control-expose-headers': 'retry-after' } : {};
    if (origin && request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...allow, 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } });
    }
    try {
      const route = routes[`${request.method} ${new URL(request.url).pathname}`];
      if (!route) throw new Refusal(404, 'not found');
      return reply(200, await route(request, address), allow);
    } catch (error) {
      if (error instanceof Refusal) {
        const wait = error.status === 429 ? { 'retry-after': '60' } : {};
        return reply(error.status, { error: error.message, where: error.where }, { ...allow, ...wait });
      }
      console.error(error);
      return reply(500, { error: 'something went wrong here, try again later' }, allow);
    }
  }

  return {
    /** Handles one request. address: the IP address it came from, as text. */
    fetch: answer,

    /**
     * The daily and weekly jobs. Each runs only when it's due, so a host can call this any number of times, and a missed
     * call does no harm. Daily: delete the salts and counts of earlier days. Weekly, from Monday 00:00 in Manila, and after
     * a change of METHOD: delete old votes and rebuild the results.
     */
    async jobs() {
      const [[oldSalt], [run]] = await db([['SELECT 1 FROM salts WHERE day < ?', today()], ['SELECT week, method FROM run']]);
      if (oldSalt) await db([['DELETE FROM crowds WHERE day < ?', today()], ['DELETE FROM salts WHERE day < ?', today()]]);
      const week = lastFullWeek();
      if (run?.week === week && run.method === METHOD) return;
      await db([
        ['DELETE FROM votes WHERE week <= ?', week - KEEP_WEEKS],
        ['DELETE FROM results'],
        [GROUP, week - FRESH_WEEKS],
        ['DELETE FROM run'],
        ['INSERT INTO run (week, method) VALUES (?, ?)', week, METHOD],
      ]);
    },
  };
}

const list = (text) => (text ?? '').split(',').map((item) => item.trim()).filter(Boolean);

class Refusal extends Error {
  constructor(status, message, where) {
    super(message);
    this.status = status;
    this.where = where;
  }
}

function check(ok, message, where) {
  if (!ok) throw new Refusal(400, message, where);
}

const reply = (status, body, headers) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });

async function readJson(request, limit) {
  const text = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let body = '';
  try {
    // Read a body that's too large to its end. Otherwise the client gets a broken connection instead of the error.
    for await (const chunk of request.body ?? []) {
      size += chunk.length;
      if (size <= limit) body += text.decode(chunk, { stream: true });
    }
    if (size <= limit) return JSON.parse(body + text.decode());
  } catch {
    throw new Refusal(400, 'the body is not JSON');
  }
  throw new Refusal(413, `the body is over ${limit / 1024} KB`);
}

/** Rejects unknown fields, so a client that sends too much by mistake gets an error. */
function checkFields(value, known, where) {
  check(value !== null && typeof value === 'object' && !Array.isArray(value), 'this must be an object', where);
  for (const name of Object.keys(value)) check(known.includes(name), 'this field is not known', where ? `${where}.${name}` : name);
  return value;
}

function readVotes(body, here) {
  const { v, consent, votes } = checkFields(body, ['v', 'consent', 'votes']);
  check(v === 1, 'this must be 1', 'v');
  check(Number.isInteger(consent) && consent > 0, 'this must be the version of the text the person agreed to', 'consent');
  check(Array.isArray(votes) && votes.length > 0 && votes.length <= MAX_VOTES, `this must be a list of 1 to ${MAX_VOTES} votes`, 'votes');
  const checked = votes.map((vote, i) => readVote(vote, `votes[${i}]`, here));
  const different = (field) => new Set(checked.map((vote) => vote[field])).size;
  check(different('token') === votes.length, 'every vote needs its own token', 'votes');
  check(different('area') <= MAX_AREAS, `one request is about one place, with at most ${MAX_AREAS} areas`, 'votes');
  check(different('network') <= MAX_NETWORKS, `at most ${MAX_NETWORKS} networks`, 'votes');
  return checked;
}

const VOTE_FIELDS = ['token', 'area', 'network', 'kind', 'week', 'level', 'inside', 'outside', 'usual', 'powercut', 'showed5g'];

function readVote(vote, where, here) {
  const { token, area, network, kind, week, level, inside = null, outside = null, usual = null, powercut = null, showed5g = null } = checkFields(vote, VOTE_FIELDS, where);
  check(isToken(token), 'this is not a token', `${where}.token`);

  const parsed = parseArea(area);
  check(parsed, 'this is not an area', `${where}.area`);
  const around = here.filter((country) =>
    parsed.type === 'hex' ? country.cells.has(cellToParent(parsed.cell, 4)) : country.country === parsed.country && country.place.test(parsed.code));
  check(around.length, 'we take no reports from this area', `${where}.area`);
  check(around.some((country) => country.networks.has(network)), 'this network is not in our list for this country', `${where}.network`);

  check(kind === 'person' || kind === 'phone', 'this must be "person" or "phone"', `${where}.kind`);
  const now = weekOfDay(today());
  check(Number.isInteger(week) && week >= now - KEEP_WEEKS && week <= now + 1, `this must be a week from ${now - KEEP_WEEKS} to ${now + 1}`, `${where}.week`);

  const isLevel = (value) => Number.isInteger(value) && value >= 0 && value < LEVELS.length;
  check(isLevel(level), 'this must be 0, 1, 2 or 3', `${where}.level`);
  for (const [name, value] of Object.entries({ inside, outside })) {
    check(value === null || isLevel(value), 'this must be 0, 1, 2, 3 or null', `${where}.${name}`);
  }
  for (const [name, value] of Object.entries({ usual, powercut })) {
    check(value === null || typeof value === 'boolean', 'this must be true, false or null', `${where}.${name}`);
  }
  // Never false, because the phone may not support 5G or have it turned off. Never from a person, because the 5G icon isn't
  // enough.
  check(showed5g === null || (showed5g === true && kind === 'phone'), 'this must be null, or true from a phone', `${where}.showed5g`);

  const big = parsed.type === 'hex' ? parsed.res === 6 : around[0].town.test(parsed.code);
  const bit = (value) => (value === null ? null : Number(value));
  return {
    token, area, network, kind, week, level, inside, outside, usual: bit(usual), powercut: bit(powercut), showed5g: bit(showed5g),
    crowd: big ? CROWD_BIG : CROWD_SMALL,
  };
}

/**
 * Groups addresses that belong together. IPv4 addresses are used as they are, IPv6 addresses by their /56, because homes
 * often get a block of that size (RIPE-690). Otherwise one person could count as 256.
 */
export function blockOf(address) {
  const v4 = /\d+\.\d+\.\d+\.\d+$/.exec(address); // also matches the end of ::ffff:192.0.2.1
  if (v4) return v4[0];
  const [left, right] = address.split('::').map((half) => half.split(':').filter(Boolean));
  const groups = right ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return groups.slice(0, 4).map((group, i) => (parseInt(group, 16) & (i < 3 ? 0xffff : 0xff00)).toString(16)).join(':');
}
