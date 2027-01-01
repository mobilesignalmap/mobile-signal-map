// Turns readings into one vote. Runs on the phone.

import { GOOD_DBM, VISIT_DAYS } from './rules.js';

const POSSIBLE = { '4g': [-140, -43], '5g': [-156, -31] }; // range that Android can report, in dBm

/** Level of a connected phone. tech: '2g', '3g', '4g' or '5g'. dbm: RSRP or SS-RSRP. Null means the reading can't be used. */
export function levelOf(tech, dbm) {
  if (tech === '2g') return 1;
  if (tech === '3g') return 2;
  const [lowest, highest] = POSSIBLE[tech] ?? [];
  if (dbm === null || !(dbm >= lowest && dbm <= highest)) return null;
  return dbm >= GOOD_DBM ? 3 : 2;
}

/** Lower median: with an even number of values, the worse of the two in the middle. */
export function lowerMiddle(levels) {
  const sorted = [...levels].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

/**
 * One vote from one phone's visits to one area on one network.
 * A visit is { day, level, inside, showed5g }. day is a day number, and inside is true, false or null if unknown. showed5g
 * is true if the phone showed 5G, also on top of 4G. The conditions are in docs/reports.md.
 * Visits on the same day are combined first, so a phone left on a desk all night counts once.
 * The vote gets the newest day that had its level. Otherwise, a phone that lost signal in one outage and came back later
 * would make the outage look longer.
 * In the vote, showed5g is true or null, never false, because the phone may not support 5G or have it turned off.
 */
export function voteOf(visits) {
  if (!visits.length) return null;
  const last = Math.max(...visits.map((v) => v.day));
  const recent = visits.filter((v) => v.day > last - VISIT_DAYS);
  const daysOf = (some) => {
    const days = new Map(); // older iPhones don't have Map.groupBy
    for (const { day, level } of some) days.set(day, [...(days.get(day) ?? []), level]);
    return [...days].map(([day, levels]) => ({ day, level: lowerMiddle(levels) }));
  };
  const middle = (some) => (some.length ? lowerMiddle(daysOf(some).map((day) => day.level)) : null);
  const level = middle(recent);
  return {
    day: Math.max(...daysOf(recent).filter((day) => day.level === level).map(({ day }) => day)),
    level,
    inside: middle(recent.filter((v) => v.inside === true)),
    outside: middle(recent.filter((v) => v.inside === false)),
    showed5g: recent.some((v) => v.showed5g) || null,
  };
}
