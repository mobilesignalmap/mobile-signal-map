// The panel sections for places and providers. "About this map" is in js/about.js.

import { h, icon, refill } from './dom.js';
import { factsAt } from './fiveg.js';
import { town as picture } from './pictures.js';
import { everyday } from './place.js';
import { STEPS } from './speeds.js';
import { HERE, NEARBY } from './strength.js';
import { monthName, t } from './words.js';

/** Title and close button, the same for every panel. more: another line below the title. */
export const heading = (title, below, close, more) => h('div', { class: 'heading' },
  h('div', {}, h('h2', { tabindex: '-1' }, title), below && h('p', {}, below), more),
  h('button', { type: 'button', class: 'icon', 'aria-label': t('close'), onclick: close }, icon('close')));

export const placeWords = ({ kind, name, town, province }) => ({ title: name, below: t(`kinds.${kind}`, { town, province }) });

/** Link from a place to the report form, with this place selected. */
export const reportLink = (code) => h('p', {}, h('a', { class: 'report', href: `report.html#place=${code}` }, t('reports.add')));

/**
 * The order of the sections, from top to bottom: reports if there are any, then the estimate and the measurements, then
 * other sources.
 */
export const placeParts = ({ reported, signal, mobile, fiveg, home, companies, last }) => [reported, signal, mobile, fiveg, home, companies, last];

/** A section whose data didn't load. */
export const failed = (title, words) => h('section', {}, h('h3', {}, title), h('p', {}, words));

/** A section that's still loading. Its minimum height keeps the others from jumping. */
export const waiting = (title, words) => h('section', { class: 'waiting' }, h('h3', {}, title), h('p', {}, words));

/**
 * A section that's still loading. Shows `first` until then, and draw(data) after that, with undefined if the data didn't
 * load. isNow(): whether the place is still open.
 */
export function comingPart(first, data, isNow, draw) {
  const element = h('div', {}, first);
  data.catch(() => undefined).then((found) => isNow() && refill(element, draw(found)));
  return element;
}

export const small = (...content) => h('p', { class: 'small' }, content);
/** A link that opens in a new tab. */
export const away = (href, words) => h('a', { href, rel: 'noopener', target: '_blank' }, words);
const months = ({ about: { from, to } }) => ({ from: monthName(from), to: monthName(to) });

// Signal

/** Shown if no network has an estimate here. kind: 'works' if at least mobile data works. */
export const nothing = (title, texts, kind = 'none') => h('section', { class: 'nothing' }, picture(kind), h('div', {}, h('h3', {}, title), [texts].flat().map((text) => h('p', {}, text))));

/** The same with the reason. No network is named, but mobile data may work here. */
function unknown(here, works, count, all) {
  const [title, ...texts] = here === HERE ? [t(count ? 'works.shareTitle' : 'works.here', { count, all }), t('works.why', months(works)), t('works.network')]
    : here === NEARBY ? [t('signal.nothing'), t('works.nearby', months(works)), t('signal.nothingWhy')]
      : [t('signal.nothing'), here === 0 ? t('works.nowhere', months(works)) : t('signal.nothingWhy')]; // null: couldn't be checked
  return nothing(title, texts, here === HERE ? 'works' : 'none');
}

/** A color of the legend in front of a sentence. */
const withDots = (words) => h('p', { class: 'small dotted' }, h('i', { class: 'dot works', 'aria-hidden': 'true' }), h('span', {}, words));

/** The note below the networks: source, accuracy and limitations. until: last month of the data. */
const signalNote = (networks, gaps, until) => small(t('signal.source', { until: monthName(until) }), ` ${t('signal.tested')} ${t('signal.noRank')}`,
  networks.map(({ name, few }) => few && ` ${t('legend.few', { network: name })}`), gaps && ` ${t('signal.gap')}`);

/**
 * One network: name, color and level. few: only shows that there's a tower nearby. works: without a level, mobile data
 * works at least.
 */
export const signalRow = (name, level, few = false, works = false) => h('tr', { class: level ? null : 'gap' }, h('th', { scope: 'row' }, name),
  h('td', {}, h('i', { class: `dot ${level ? `signal-${few ? 1 : level}` : works ? 'works' : 'none'}`, 'aria-hidden': 'true' })), h('td', {}, level && few ? t('mast') : t(`level.${level}`))); // same color as on the map

/** One row per network. The first argument is from signalAt, and works from readWorks. until is the same as in signalNote. */
export function signalPart({ levels, works: here }, networks, works, until) {
  if (!levels.some(Boolean)) return unknown(here, works);
  const rows = networks.map(({ name, few }, i) => signalRow(name, levels[i], few, here === HERE));
  const gaps = levels.includes(0);
  return h('section', {}, h('h3', {}, t('signal.title')), h('table', { class: 'strength' }, h('tbody', {}, rows)),
    gaps && here === HERE && withDots(t('works.also', months(works))), signalNote(networks, gaps, until));
}

/** For a city or town: in how many of its barangays each network has which level. all: signalAt for every barangay. */
export function sharePart(all, networks, works, until) {
  const count = all.filter(({ works: here }) => here === HERE).length;
  const most = works && Math.max(...all.map(({ works: here }) => here));
  if (!all.some(({ levels }) => levels.some(Boolean))) return unknown(most, works, count, all.length);
  const gaps = all.some(({ levels }) => levels.includes(0));
  return h('section', {}, h('h3', {}, t('signal.title')), networks.map(({ name, few }, i) => {
    const [none, first, second] = [0, 1, 2].map((level) => all.filter(({ levels }) => levels[i] === level).length);
    const shares = (few ? [['signal-1', first + second, 'signal.shareMast'], ['none', none, 'signal.share.0']]
      : [['signal-2', second, 'signal.share.2'], ['signal-1', first, 'signal.share.1'], ['none', none, 'signal.share.0']]).filter(([, one]) => one); // never "good in 0", because a gap isn't a bad result
    return h('div', { class: 'share' }, h('b', {}, name),
      h('span', { class: 'split', 'aria-hidden': 'true' }, shares.map(([look, one]) => h('i', { class: look, style: `flex-grow: ${one}` }))),
      shares.map(([look, one, words]) => small(look === 'none' && one === all.length ? t('level.0') : t(words, { count: one, all: all.length }))));
  }), gaps && count > 0 && withDots(t('works.share', { count, all: all.length, ...months(works) })), signalNote(networks, gaps, until));
}

// 5G

/**
 * One row per network, like the estimate, but in sentences: 5G detected on a phone, or published by the network. The latter
 * expands to show the source and month. facts: from readFiveg.
 */
export function fivegPart(facts, place, networks) {
  const { rows, unnamed, little } = factsAt(facts, place, networks);
  const say = (key, values) => t(`fiveg.${key}`, { town: place.town ?? place.name, province: place.province, ...values });
  const test = (key, { month, at }) => h('p', {}, say(`${key}.${at}`, { month: monthName(month) }));
  const lists = facts.lists;
  const closed = ({ id, name }) => {
    if (!facts.closed[id]) return null;
    const [before, after] = say(`closed.${facts.closed[id]}`, { network: name, link: '|' }).split('|');
    return [before, after && [little ? t('fiveg.itsList') : away(lists[id], t('fiveg.itsList')), after]]; // if little is known, the links are below the table
  };
  const word = ({ name, said: { scope, source: { id, kind, who, url, publisher, month, only } } }, more) => h('details', {},
    h('summary', {}, kind === 'share' ? t('fiveg.share')[id] : say(`${who === 'ministry' ? who : kind}.${scope}`, { network: name, only: only?.[place.townCode] })),
    small(kind === 'share' && `${t('fiveg.shareIn')[id]} `, away(url, say(`source.${kind}`, { publisher, month: monthName(month) }))), more);
  const row = (one) => {
    const why = !['list', 'streets'].includes(one.said?.source.kind) && facts.closed[one.id] && small(closed(one));
    // If a network's list can't be used, say so, or the network seems to have less 5G. With a source for this town, the
    // note is inside the details.
    const inSight = !one.said || one.said.scope === 'province';
    return h('tr', {}, h('th', { scope: 'row' }, one.name), h('td', {},
      one.seen && test('seen', one.seen),
      one.said && word(one, !inSight && why),
      !one.seen && !one.said && h('p', { class: 'unknown' }, t('fiveg.unknown')),
      inSight && why));
  };

  const seen = unnamed || rows.some((one) => one.seen);
  const known = rows.some((one) => one.seen || one.said);
  return h('section', {}, h('h3', {}, t('fiveg.title')),
    unnamed && test('unnamed', unnamed),
    known ? h('table', { class: 'fiveg' }, h('tbody', {}, rows.map(row))) : !unnamed && h('p', {}, t('fiveg.nothing')),
    little && h('p', {}, t('fiveg.look'), ' ', networks.map(({ id }, i) => [i > 0 && ', ', away(lists[id], t(`fiveg.lists.${id}`))])),
    known && small(t('fiveg.note')),
    seen && small(away(facts.tests.url, t('fiveg.credit')), ', ', away(facts.tests.licenceUrl, facts.tests.licence)));
}

// Speed

const figure = (value) => value.toLocaleString('en', { maximumFractionDigits: 1 });

/** "5 to 20", for step i of the colors. ends: where each next color starts. */
export const stepWords = (ends, i) => t(`speed.steps.${i === 0 ? 'first' : i === ends.length ? 'last' : 'middle'}`, { from: ends[i - 1], to: ends[i] });

const isRough = ({ phones }) => phones < 10; // a single number would look more exact than it is
const down = (speed, ends) => (isRough(speed) ? stepWords(ends, ends.filter((from) => speed.down >= from).length) : figure(speed.down));

/** The large numbers. ends: the same steps as on the map. */
export function speedFigures(speed, ends) {
  const one = (value, word) => h('div', {}, h('dd', {}, h('b', {}, value), ` ${t('speed.unit')}`), h('dt', {}, word));
  return h('dl', {}, one(down(speed, ends), t('speed.down')), !isRough(speed) && one(figure(speed.up), t('speed.up')));
}

/** One of the two sets. speed: from speedOf. about: its source. Both are undefined if they didn't load. */
export const speedPart = (speed, about, place, set) => h('section', { class: 'speed' }, h('h3', {}, t(`speed.title.${set}`)), about ? speedWords(speed, about, place, set) : h('p', {}, t('speed.failed')));

function speedWords(speed, { months, url, licenceUrl, licence }, { kind, name, town }, set) {
  const shown = kind === 'barangay' ? speed.own ?? speed.near : speed.town;
  const credit = [away(url, t('speed.credit')), ', ', away(licenceUrl, licence)];
  return [
    shown?.km && h('p', {}, t('speed.near', { km: shown.km, barangay: name })),
    shown ? speedFigures(shown, STEPS[set]) : h('p', {}, t('speed.none', { months })),
    shown && isRough(shown) && h('p', {}, t('speed.fewTests')),
    small(shown && [t(shown.km ? 'speed.testsThere' : 'speed.tests', { tests: shown.tests, place: name, months, whom: t(`speed.whom.${set}`) }), ' '], credit),
    kind === 'barangay' && speed.town && h('p', {}, t(isRough(speed.town) ? 'speed.wholeRough' : 'speed.whole', { town, down: down(speed.town, STEPS[set]) })),
  ];
}

// Home internet providers. Never shown with a speed, because no open data has speeds by provider and place.

/** The providers at a place, from homeProviders. Each name links to the provider's page. */
export function companiesPart({ here, parts, wide }, { town, province }, checked) {
  const names = (list) => list.map(({ name, site, source }, i) => [i > 0 && ', ', away(site ?? source, name)]);
  return h('section', {}, h('h3', {}, t('provider.title')),
    here.length > 0 && h('p', {}, t('provider.here', { town }), ' ', names(here), '.'),
    parts.length > 0 && h('p', {}, t('provider.parts', { province }), ' ', names(parts), '.'),
    h('p', {}, t('provider.everywhere'), ' ', names(wide), '.'),
    small(t('provider.more', { checked: monthName(checked) })));
}

/** One provider. show() shows the Wi-Fi speeds on the map. */
export function companyPart({ name, how, uses, wide, area, towns, closed, site, source }, checked, show) {
  const places = Object.entries(towns ?? {}).map(([province, list]) => `${province}: ${list.map(everyday).join(', ')}`);
  return [
    h('section', {}, how && h('p', {}, t(`provider.how.${how}`)), uses && h('p', {}, t('provider.uses', { name, uses })), wide && h('p', {}, t('provider.wide')),
      area || places.length ? [h('h3', { class: 'later' }, t('provider.places')), [area, ...places].map((line) => line && h('p', {}, line))] : h('p', {}, t(closed ? 'provider.closed' : 'provider.noPlaces')),
      small(site && [away(site, new URL(site).hostname.replace('www.', '')), ', '], away(source, t('provider.source')), ', ', t('provider.checked', { checked: monthName(checked) }))),
    h('section', {}, h('p', {}, t('provider.speed', { name })), h('button', { type: 'button', class: 'button', onclick: show }, t('provider.show'))),
  ];
}

// Footer

/** The link to "About this map". */
export const lastPart = (openAbout) => h('section', { class: 'last' }, small(h('button', { type: 'button', class: 'link', onclick: openAbout }, t('aboutLink'))));
