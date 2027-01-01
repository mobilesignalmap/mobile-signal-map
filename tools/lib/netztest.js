// Downloads tests made with RTR-Netztest, the speed test of the Austrian regulator. RTR publishes all tests worldwide (CC BY 4.0), as one
// zipped table per month.
//
// The tables show where a person was, and when. Only the months, columns and rows that are needed are kept, in
// build/netztest/<month>.parquet, and these files must not be published.
//
// Needs DuckDB and `unzip`. The first run reads about 4 GB, one month at a time, and keeps about 2 MB. With `world`, the same tables are read
// again: all of them for proof/world.js, which keeps 100 MB, or only those since 2025 for tools/world/fiveg.js.

import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { COUNTRY } from '../../site/js/country.js';
import { quote, runSql } from './duckdb.js';
import { readJson } from './files.js';
import { download, root, sourceOf } from './sources.js';

const FOLDER = join(root, 'build/netztest');
const DAY = 86400000;

/** All months from first to last, inclusive, as 'YYYY-MM'. */
export function monthsBetween(first, last) {
  const months = [];
  for (let [year, month] = first.split('-').map(Number); ; month === 12 ? ((year += 1), (month = 1)) : (month += 1)) {
    const text = `${year}-${String(month).padStart(2, '0')}`;
    if (text > last) return months;
    months.push(text);
  }
}

/** The table of a month grows until a day or two after its end. A copy downloaded before that is only used for a day. */
export const isFresh = (month, taken, now = Date.now()) => taken >= Date.UTC(...month.split('-').map(Number), 3) || now - taken < DAY;

async function keep(month, file, [west, south, east, north]) {
  const [zip, csv] = [`${file}.zip`, `${file}.csv`];
  try {
    await download(sourceOf('netztest').from.replace('{month}', month), zip);
    const out = openSync(csv, 'w');
    const { error, status } = spawnSync('unzip', ['-p', zip, '*.csv'], { stdio: ['ignore', out, 'inherit'] });
    closeSync(out);
    if (error || status !== 0) throw new Error(`Failed to unpack ${zip}. Check that unzip is installed.`);
    // The country is often missing in these tables, so tests are selected by position.
    runSql(`copy (
      select ${quote(month)} as month, time_utc[:10] as day, lat::double as lat, "long"::double as lon, try_cast(loc_accuracy as double) as accuracy, cat_technology as technology,
        try_cast(lte_rsrp as double) as rsrp, platform, model, network_mcc_mnc as network, network_name as name, sim_mcc_mnc as sim,
        -- The names of these two columns are swapped: this one has the 4G cell ID, and the next one the area code.
        case when regexp_matches(cat_technology, '[45]G') and try_cast(cell_area_code as bigint) between 65536 and 268435455 then cell_area_code::bigint end as antenna
      from read_csv(${quote(csv)}, header = true, all_varchar = true)
      where regexp_matches(cat_technology, '[2-5]G') and implausible is distinct from 'true'
        and try_cast(lat as double) between ${south} and ${north} and try_cast("long" as double) between ${west} and ${east}
      order by all
    ) to ${quote(`${file}.part`)} (format parquet);`);
    renameSync(`${file}.part`, file);
  } finally {
    for (const temp of [zip, csv]) rmSync(temp, { force: true });
  }
}

/**
 * Downloads the missing months. Run tools/places.js first. world: all countries instead of only the Philippines. since: the first month.
 * Returns { months, table }. table is SQL that reads all of these months, with the columns month, day, lat, lon, accuracy (meters),
 * technology (such as 4G, or 3G/4G if it changed during the test), rsrp (4G, in dBm), platform, model, network and sim (codes such as
 * 515-02), name (of the network) and antenna (its number, if the phone reported it).
 */
export async function netztest({ world = false, since = '' } = {}) {
  const folder = world ? join(FOLDER, 'world') : FOLDER;
  mkdirSync(folder, { recursive: true });
  const bbox = world ? [-180, -90, 180, 90] : readJson(root, 'data/index.json').countries[COUNTRY].bbox;
  const { first, last } = sourceOf('netztest');
  const months = monthsBetween(first > since ? first : since, last);
  const files = months.map((month) => join(folder, `${month}.parquet`));
  for (const [i, file] of files.entries()) {
    if (!existsSync(file) || !isFresh(months[i], statSync(file).mtimeMs)) await keep(months[i], file, bbox);
  }
  return { months, table: `read_parquet([${files.map(quote)}])` };
}
