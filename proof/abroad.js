// What the map says outside of the Philippines, at places where phones tested it. It is worked out from the masts that tools/world/signal.js leaves over
// after all its rules, so the numbers are about what readers of the map see. Run that tool first.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cellToLatLng } from 'h3-js';
import { COUNTRY } from '../site/js/country.js';
import { quote, rowsOf } from '../tools/lib/duckdb.js';
import { readJson } from '../tools/lib/files.js';
import { around } from '../tools/lib/near.js';
import { netztest } from '../tools/lib/netztest.js';
import { root } from '../tools/lib/sources.js';
import { REACH_KM, answerOf, estimate } from '../tools/lib/strength.js';
import { idOf } from '../tools/lib/world.js';
import { readTowns } from '../tools/world/geonames.js';
import { mastsFile as mastsOfTheMap } from '../tools/world/signal.js';
import { FAR_KM } from '../tools/world/towns.js';
import { readVotes } from './tests.js';

const folder = join(root, 'build/proof');
const keyOf = ({ network, cell }) => `${network} ${cell}`;

/** The networks of networks/world.json as readVotes needs them: { alone: [{ id, codes }], shared: Map }. shared has the codes that stand at two networks, each with
 *  [{ id, countries }]. */
export function codesAbroad({ networks }) {
  const users = Map.groupBy(networks.flatMap(({ name, codes, countries }) => codes.map((code) => ({ id: idOf(name), code, countries }))), ({ code }) => code);
  const isShared = ([, some]) => new Set(some.map(({ id }) => id)).size > 1;
  const alone = [...users].filter((entry) => !isShared(entry)).map(([, [one]]) => one);
  return { alone: [...Map.groupBy(alone, ({ id }) => id)].map(([id, some]) => ({ id, codes: some.map(({ code }) => code) })), shared: new Map([...users].filter(isShared)) };
}

/** Gives a function (cell) => the country of the nearest town, such as 'DE', or undefined. The page takes its number for a country from there too. */
export async function countryFinder() {
  const towns = await readTowns();
  const finders = [15, FAR_KM].map((km) => around(towns, km)); // most places have a town near by, and that is found much faster
  return (cell) => {
    for (const find of finders) {
      const near = find(...cellToLatLng(cell));
      if (near.length) return near.reduce((a, b) => (b.km < a.km ? b : a)).country;
    }
    return undefined;
  };
}

/** What the records hold around places [{ network, cell }]: a Map from place to { masts, around, anyone }. masts: those of the network that are near enough
 *  for an answer. around: how many of its masts count in the hexagon of about 250 km2 and the six around it. The page names a network only where there are some.
 *  anyone: how far the nearest mast of any network is, in km, or null for more than 5. */
function readRecords(places, mastsFile) {
  const file = join(folder, 'places.ndjson');
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, [...new Map(places.map((place) => [keyOf(place), place])).values()].map(({ network, cell }) => `${JSON.stringify({ network, cell })}\n`).join(''));
  const found = rowsOf(`
    select network, cell, coalesce(masts, []) as masts, anyone, coalesce(around, 0) as around
    from place left join own using (network, cell) left join nearest using (cell) left join listed using (network, region)`, `
    create table place as select *, h3_cell_to_parent(h3_string_to_h3(cell), 5) as region from read_json(${quote(file)}, columns = { network: 'varchar', cell: 'varchar' });
    create table mast as select *, h3_latlng_to_cell(lat, lon, 6) as box from read_parquet(${quote(mastsFile)});
    create table listed as select network, region, count(*)::int as around from (select network, unnest(h3_grid_disk(h3_latlng_to_cell(lat, lon, 5), 1)) as region from mast) group by all;
    create table near as
      select cell, network, samples, spread, 111.32 * sqrt(((mast.lon - one.lon) * cos(radians((mast.lat + one.lat) / 2))) ** 2 + (mast.lat - one.lat) ** 2) as km
      from (select cell, h3_cell_to_lat(h) as lat, h3_cell_to_lng(h) as lon, unnest(h3_grid_disk(h3_cell_to_parent(h, 6), 1)) as box
        from (select distinct cell, h3_string_to_h3(cell) as h from place)) as one join mast using (box);
    create table own as select network, cell, list({ 'km': km, 'samples': samples, 'spread': spread }) as masts from near where km <= ${REACH_KM} group by all;
    create table nearest as select cell, min(km) as anyone from near where km <= 5 group by all;`);
  rmSync(file);
  return new Map(found.map((one) => [keyOf(one), one]));
}

/** The votes (see readVotes) outside of the Philippines, each with the country of the nearest town. Those at sea and in countries without networks on our map are
 *  left out. When two networks share a code, it belongs to the one that uses it in this country. If both do, the test does not say which one it was. */
export async function votesAbroad(periods, options, { table, list = readJson(root, 'networks/world.json'), countryOf } = {}) {
  table ??= (await netztest({ world: true })).table;
  countryOf ??= await countryFinder();
  const { alone, shared } = codesAbroad(list);
  const votes = readVotes(table, [...alone, ...[...shared.keys()].map((code) => ({ id: code, codes: [code] }))], periods, options);
  const countries = new Map([...new Set(votes.map(({ cell }) => cell))].map((cell) => [cell, countryOf(cell)]));
  const without = new Set([undefined, COUNTRY.toUpperCase(), ...Object.keys(list.leftOut.countries), ...Object.keys(list.untested.countries)]);
  return votes.flatMap((vote) => {
    const country = countries.get(vote.cell);
    const [one, other] = shared.get(vote.network)?.filter((user) => user.countries.includes(country)) ?? [{ id: vote.network }];
    return one && !other && !without.has(country) ? [{ ...vote, network: one.id, country }] : [];
  });
}

/** Adds to each place [{ network, cell, ... }] what the page says there: { says, line, around, anyone }. says: 'good', '4g' or 'unknown' (see answerOf). Places where the page
 *  does not name the network are left out. */
export function sayAbroad(places, mastsFile = mastsOfTheMap) {
  const records = readRecords(places, mastsFile);
  return places.flatMap((place) => {
    const { masts, around, anyone } = records.get(keyOf(place));
    const line = estimate(masts);
    return around ? [{ ...place, line, says: answerOf(line), around, anyone: anyone ?? Infinity }] : [];
  });
}
