// What the panel says about a place outside of the Philippines. The order is the same as at home, in panel.js: the estimate, the measured mobile speed, 5G, the speed on
// Wi-Fi, and the companies for home internet, which we know only at home.

import { h } from './dom.js';
import { away, comingPart, failed, lastPart, nothing, placeParts, signalRow, small, speedFigures, waiting } from './panel.js';
import { SETS } from './speed.js';
import { WORLD_STEPS } from './speeds.js';
import { countryName, distanceIn, reachOf, whereIs } from './towns.js';
import { monthName, t } from './words.js';

const wholeKm = (km) => Math.max(1, Math.round(km));
const listed = (names) => new Intl.ListFormat('en', { type: 'conjunction' }).format(names);

/** The title and the line below it: { name, title, below }. A town has its own name, every other point that of the nearest town. sea: it lies in the open sea. */
export function thereWords({ near, big, isTown }, sea) {
  if (!near) return { name: '', title: t(sea ? 'sea' : 'world.here'), below: null };
  const where = whereIs(near, isTown ? null : big);
  if (sea) return { name: '', title: t('sea'), below: t('nearest', { town: [near.name, where].filter(Boolean).join(', '), km: wholeKm(near.km) }) };
  const isOutside = !isTown && near.km > Math.max(2, reachOf(near)); // a street of Jakarta can be 10 km from the middle of Jakarta, and is not away from it
  return { name: near.name, title: isTown ? near.name : t('world.near', { town: near.name }), below: [where, isOutside && t('world.away', { far: distanceIn(near.cc, near.km) })].filter(Boolean).join('. ') };
}

/** Asks for everything about a place at once: { signal, mobile, home, fiveg }. Each is a promise, and undefined in the end when its files do not come. */
export function askAbout(world, lon, lat, near) {
  const facts = { signal: world.signalAt(lon, lat), ...Object.fromEntries(SETS.map((set) => [set, world.speedAt(lon, lat, set)])), fiveg: near ? world.fivegAt(near) : Promise.resolve(null) };
  return Object.fromEntries(Object.entries(facts).map(([name, one]) => [name, one.catch(() => undefined)]));
}

/** The sections of a place, from top to bottom, and a promise for the area that the map marks: { sections, marked }. facts: what askAbout gives. about: where the speeds come
 *  from. code: where the source code is, or empty. */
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
  const last = comingPart(lastPart(null, openAbout), facts.signal, isNow, (one) => lastPart(isEstimated(one) && !isAtWar(one.why, near, world.leftOut) && t('world.source'), openAbout));
  return { marked, sections: placeParts({ signal, mobile: speed('mobile'), fiveg, home: speed('home'), companies: companiesThere(code), last }) };
}

/** A name that gets two lines only between its words: "T-Mobile" has one. */
const inWords = (name) => name.split(' ').map((word, i) => [i > 0 && ' ', h('span', {}, word)]);

const isEstimated = (signal) => Boolean(signal?.levels.some(Boolean));

/** The files know the war only for squares of about 10 km. At a border the nearest town knows it better. */
const isAtWar = (why, near, leftOut) => (near?.cc ? leftOut.includes(near.cc) : why === 'war');

/** Ookla gives out no tests here. By our own rule we then show no networks. */
const isWithheld = (signal, speed) => signal?.networks.length === 0 && Boolean(speed?.withheld);

const namesOf = (networks) => listed(networks.map(({ name }) => name));

/** The estimate: what signalAt of world.js gives. until: the month of the last record. leftOut: the countries where we show no networks because of a war. withheld: what
 *  isWithheld says. */
function signalThere({ networks, levels, why, farther }, { near, tested, until, leftOut, withheld }) {
  if (isAtWar(why, near, leftOut)) return nothing(t('world.signal.war'), t(near?.cc ? 'world.signal.warWhy' : 'world.signal.warWhyDisputed')); // where we name no country on purpose, the sentence does not speak of one either
  if (!networks.length) return nothing(t('signal.nothing'), withheld ? t('world.signal.withheldWhy') : farther.length ? t('world.signal.fartherWhy', { names: namesOf(farther) }) : t('world.signal.unknownWhy'));
  if (!isEstimated({ levels })) return nothing(t('signal.nothing'), t('world.signal.nothingWhy', { names: namesOf(networks) }));
  return h('section', {}, h('h3', {}, t('signal.title')),
    h('table', { class: 'strength there' }, h('tbody', {}, networks.map(({ name }, i) => signalRow(inWords(name), levels[i])))),
    networks.length > 1 && small(t('signal.noRank')), tested && small(testedWords(tested, near?.cc)),
    small(levels.includes(0) && `${t('signal.gap')} `, t('world.signal.more', { until: monthName(until) })));
}

/** How often the estimate was right, for this country when enough phones tested it there. The country is that of the nearest town. tested: { others, number, range, never }, in
 *  tenths: see docs/design.md. */
function testedWords(tested, cc) {
  const [low, high] = tested.others;
  const country = countryName(cc);
  if (!country) return t('world.tested.anywhere', { low, high });
  if (tested.number[cc]) return t('world.tested.number', { country, right: tested.number[cc] });
  const kind = ['range', 'never'].find((one) => tested[one].includes(cc)) ?? 'nobody';
  return t(`world.tested.${kind}`, { country, low, high });
}

/** One of the two sets of speeds. speed: what speedAt of world.js gives. about: where it comes from. Both are undefined when they did not arrive. marked: the map shows the area
 *  of this speed. */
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
    speed.phones < 10 && h('p', {}, t(speed.away ? 'speed.fewTestsThere' : 'speed.fewTests')),
    small(t(marked ? 'world.speed.marked' : speed.away ? 'world.speed.there' : 'world.speed.around', values), ' ', credit));
}

/** Ookla gives out nothing from here. The part about mobile internet has said it already. */
const withheldToo = () => h('section', { class: 'speed' }, h('h3', {}, t('speed.title.home')), h('p', {}, t('world.speed.withheld.too')));

/** 5G: only what phones showed. known: what fivegAt of world.js gives, or undefined when it did not arrive. Where it is null we do not know, and that is never "no 5G". hidden: we
 *  show no networks here, whatever phones showed. */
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

/** What we have only for the Philippines so far. code: where the source code is, or empty. */
const companiesThere = (code) => h('section', {}, h('h3', {}, t('provider.title')), h('p', {}, t('world.companies')), code && small(away(`${code}/blob/main/docs/add-a-country.md`, t('world.help'))));
