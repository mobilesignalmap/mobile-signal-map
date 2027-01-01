// The panel for places outside the Philippines. The order is the same as in panel.js: estimated signal, mobile speed, 5G,
// Wi-Fi speed and home internet providers, which are only available for the Philippines.

import { h } from './dom.js';
import { away, comingPart, failed, lastPart, nothing, placeParts, signalRow, small, speedFigures, waiting } from './panel.js';
import { SETS } from './speed.js';
import { WORLD_STEPS } from './speeds.js';
import { countryName, distanceIn, reachOf, whereIs } from './towns.js';
import { monthName, t } from './words.js';

const wholeKm = (km) => Math.max(1, Math.round(km));
const listed = (names) => new Intl.ListFormat('en', { type: 'conjunction' }).format(names);

/**
 * The title and the line below it: { name, title, below }. name is that of the nearest town. sea: the position is in the
 * open sea.
 */
export function thereWords({ near, big, isTown }, sea) {
  if (!near) return { name: '', title: t(sea ? 'sea' : 'world.here'), below: null };
  const where = whereIs(near, isTown ? null : big);
  if (sea) return { name: '', title: t('sea'), below: t('nearest', { town: [near.name, where].filter(Boolean).join(', '), km: wholeKm(near.km) }) };
  const isOutside = !isTown && near.km > Math.max(2, reachOf(near)); // a street in Jakarta can be 10 km from its center and is still in Jakarta
  return { name: near.name, title: isTown ? near.name : t('world.near', { town: near.name }), below: [where, isOutside && t('world.away', { far: distanceIn(near.cc, near.km) })].filter(Boolean).join('. ') };
}

/**
 * Requests everything about a place at once: { signal, mobile, home, fiveg }. Each is a promise, and resolves to
 * undefined if its files don't load.
 */
export function askAbout(world, lon, lat, near) {
  const facts = { signal: world.signalAt(lon, lat), ...Object.fromEntries(SETS.map((set) => [set, world.speedAt(lon, lat, set)])), fiveg: near ? world.fivegAt(near) : Promise.resolve(null) };
  return Object.fromEntries(Object.entries(facts).map(([name, one]) => [name, one.catch(() => undefined)]));
}

/**
 * The sections of a place from top to bottom, and a promise for the area to mark on the map: { sections, marked }.
 * facts: from askAbout. about: the source of the speeds. code: URL of the source code, or empty.
 */
export function thereParts(facts, { near, world, about, code, isNow, isSea, openAbout }) {
  if (isSea) return { sections: h('section', {}, h('p', {}, t('world.sea'))) };
  // Only one area is marked: that of the mobile speed, or else that of Wi-Fi.
  const marked = Promise.all(SETS.map((set) => facts[set])).then((all) => all.find((one) => one?.box) ?? null);
  const part = (title, words, data, draw) => comingPart(waiting(title, words), data, isNow, draw);
  const speed = (set) => part(t(`speed.title.${set}`), t('speed.waiting'), Promise.all([facts[set], marked, facts.mobile]), ([one, area, mobile]) => (set === 'home' && one?.withheld && mobile?.withheld ? withheldToo() : speedThere(one, about, set, near, Boolean(area) && one?.name === area.name)));
  const signal = part(t('signal.title'), t('signal.waiting'), Promise.all([facts.signal, facts.mobile]), ([one, fast]) =>
    (one ? signalThere(one, { near, tested: world.tested, until: world.until, leftOut: world.leftOut, withheld: isWithheld(one, fast) }) : failed(t('signal.title'), t('failed.signal'))));
  const fiveg = part(t('fiveg.title'), t('fiveg.waiting'), Promise.all([facts.fiveg, facts.signal, facts.mobile]), ([one, signal, fast]) =>
    fivegThere(one, near, world.nameOf, isAtWar(signal?.why, near, world.leftOut) || isWithheld(signal, fast)));
  return { marked, sections: placeParts({ signal, mobile: speed('mobile'), fiveg, home: speed('home'), companies: companiesThere(code), last: lastPart(openAbout) }) };
}

/** A name that only wraps between words, so "T-Mobile" stays on one line. */
const inWords = (name) => name.split(' ').map((word, i) => [i > 0 && ' ', h('span', {}, word)]);

const isEstimated = (signal) => Boolean(signal?.levels.some(Boolean));

/**
 * The files mark the countries in leftOut by squares of about 10 km. At a border, the country of the nearest town is
 * more exact.
 */
const isAtWar = (why, near, leftOut) => (near?.cc ? leftOut.includes(near.cc) : why === 'war');

/** Ookla doesn't publish tests for this area. The project's rule is to show no networks there either. */
const isWithheld = (signal, speed) => signal?.networks.length === 0 && Boolean(speed?.withheld);

const namesOf = (networks) => listed(networks.map(({ name }) => name));

/**
 * The estimate, from signalAt in world.js. until: last month of the data. leftOut: countries where networks aren't shown
 * because of an armed conflict or attacks on cell towers. withheld: from isWithheld.
 */
function signalThere({ networks, levels, why, farther }, { near, tested, until, leftOut, withheld }) {
  if (isAtWar(why, near, leftOut)) return nothing(t('world.signal.hidden'), t(near?.cc ? 'world.signal.warWhy' : 'world.signal.warWhyDisputed')); // in disputed areas no country is named, so this text doesn't mention one either
  if (withheld) return nothing(t('world.signal.hidden'), t('world.signal.withheldWhy'));
  if (!networks.length) return nothing(t('signal.nothing'), farther.length ? t('world.signal.fartherWhy', { names: namesOf(farther) }) : t('world.signal.unknownWhy'));
  if (!isEstimated({ levels })) return nothing(t('signal.nothing'), t('world.signal.nothingWhy', { names: namesOf(networks) }));
  return h('section', {}, h('h3', {}, t('signal.title')),
    h('table', { class: 'strength there' }, h('tbody', {}, networks.map(({ name }, i) => signalRow(inWords(name), levels[i])))),
    small(t('signal.source', { until: monthName(until) }), tested && ` ${testedWords(tested, near?.cc)}`, networks.length > 1 && ` ${t('signal.noRank')}`, ` ${t('world.signal.more')}`, levels.includes(0) && ` ${t('signal.gap')}`));
}

/**
 * How often the estimate was right in this country, if enough phones tested it there. The country is that of the nearest
 * town. tested: { others, number, range, never }, in tenths, see docs/design.md.
 */
function testedWords(tested, cc) {
  const [low, high] = tested.others;
  const country = countryName(cc);
  if (!country) return t('world.tested.anywhere', { low, high });
  if (tested.number[cc]) return t('world.tested.number', { country, right: tested.number[cc] });
  const kind = ['range', 'never'].find((one) => tested[one].includes(cc)) ?? 'nobody';
  return t(`world.tested.${kind}`, { country, low, high });
}

/**
 * One of the two sets of speeds. speed: from speedAt in world.js, undefined if it didn't load. about: its source, or null.
 * marked: the map shows the area of this speed.
 */
function speedThere(speed, about, set, near, marked) {
  const section = (...content) => h('section', { class: 'speed' }, h('h3', {}, t(`speed.title.${set}`)), content);
  if (speed === undefined || !about) return section(h('p', {}, t('speed.failed')));
  const { months, url, licenceUrl, licence } = about;
  const credit = [away(url, t('speed.credit')), ', ', away(licenceUrl, licence)];
  if (speed?.withheld) return section(h('p', {}, t(`world.speed.withheld.${speed.withheld}`)), small(credit));
  if (!speed) return section(h('p', {}, t('speed.none', { months })), small(credit));
  const wide = distanceIn(near?.cc, speed.km, 1);
  const values = { tests: speed.tests, wide, whom: t(`speed.whom.${set}`), months };
  return section(
    speed.away && h('p', {}, t('world.speed.next', { far: distanceIn(near?.cc, speed.away) })),
    speedFigures(speed, WORLD_STEPS[set]),
    speed.phones < 10 && h('p', {}, t('speed.fewTests')),
    small(t(marked ? 'world.speed.marked' : speed.away ? 'world.speed.there' : 'world.speed.around', values), ' ', credit));
}

/** Ookla publishes nothing for this area. The section about mobile speed has the explanation. */
const withheldToo = () => h('section', { class: 'speed' }, h('h3', {}, t('speed.title.home')), h('p', {}, t('world.speed.withheld.too')));

/**
 * 5G, only as detected on phones. known: from fivegAt in world.js, undefined if it didn't load. null means that it's
 * unknown, never "no 5G". hidden: networks aren't shown here, which is what the text says if known is null.
 */
function fivegThere(known, near, nameOf, hidden) {
  const section = (...content) => h('section', {}, h('h3', {}, t('fiveg.title')), content);
  const credit = [away('https://www.netztest.at/en/interface', t('fiveg.credit')), ', ', away('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')];
  if (known === undefined) return section(h('p', {}, t('fiveg.failed')));
  if (!known && (hidden || !near)) return section(h('p', {}, t(hidden ? 'world.fiveg.hidden' : 'fiveg.nothing')));
  if (!known) return section(h('p', {}, t('world.fiveg.nothing', { town: near.name })), small(credit));
  const [[first, month]] = known;
  if (first === 'unknown') return section(h('p', {}, t('world.fiveg.unnamed', { town: near.name, month: monthName(month) })), small(credit));
  const names = known.map(([id, month]) => `${nameOf(id)} (${monthName(month)})`);
  return section(h('p', {}, t('world.fiveg.seen', { town: near.name, names: listed(names) })), small(t('world.fiveg.more'), ' ', credit));
}

/** Only available for the Philippines so far. code: URL of the source code, or empty. */
const companiesThere = (code) => h('section', {}, h('h3', {}, t('provider.title')), h('p', {}, t('world.companies')), code && small(away(`${code}/blob/main/docs/add-a-country.md`, t('world.help'))));
