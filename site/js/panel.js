// What the panel says about a place and a company. js/about.js has what it says about this map.

import { h, icon, refill } from './dom.js';
import { factsAt } from './fiveg.js';
import { town as picture } from './pictures.js';
import { everyday } from './place.js';
import { STEPS } from './speeds.js';
import { HERE, NEARBY } from './strength.js';
import { monthName, t } from './words.js';

/** Name and close button; the same on every panel. more: one more line below the name. */
export const heading = (title, below, close, more) => h('div', { class: 'heading' },
  h('div', {}, h('h2', { tabindex: '-1' }, title), below && h('p', {}, below), more),
  h('button', { type: 'button', class: 'icon', 'aria-label': t('close'), onclick: close }, icon('close')));

export const placeWords = ({ kind, name, town, province }) => ({ title: name, below: t(`kinds.${kind}`, { town, province }) });

/** The way from a place to the report form, which starts with this place. */
export const reportLink = (code) => h('p', {}, h('a', { class: 'report', href: `report.html#place=${code}` }, t('reports.add')));

/** The order of the parts of a place, from top to bottom: what was reported, when there is something, then what was estimated and measured, then what others say. */
export const placeParts = ({ reported, signal, mobile, fiveg, home, companies, last }) => [reported, signal, mobile, fiveg, home, companies, last];

/** A part whose data did not arrive. */
export const failed = (title, words) => h('section', {}, h('h3', {}, title), h('p', {}, words));

/** While a part is on its way it keeps its room, so that the others do not jump. */
export const waiting = (title, words) => h('section', { class: 'waiting' }, h('h3', {}, title), h('p', {}, words));

/** A part whose data is on its way: first stands there until then, and draw(data) after it, with undefined when the data did not come. isNow() says whether the reader still looks
 *  at this place. */
export function comingPart(first, data, isNow, draw) {
  const element = h('div', {}, first);
  data.catch(() => undefined).then((found) => isNow() && refill(element, draw(found)));
  return element;
}

export const small = (...content) => h('p', { class: 'small' }, content);
/** A link that leaves the page open. */
export const away = (href, words) => h('a', { href, rel: 'noopener', target: '_blank' }, words);
const months = ({ about: { from, to } }) => ({ from: monthName(from), to: monthName(to) });

// Signal

/** No network has an estimate here. kind: 'works' when at least mobile internet works. */
export const nothing = (title, texts, kind = 'none') => h('section', { class: 'nothing' }, picture(kind), h('div', {}, h('h3', {}, title), [texts].flat().map((text) => h('p', {}, text))));

/** The same with the reason: no word about any network, but maybe one about mobile internet. */
function unknown(here, works, count, all) {
  const [title, ...texts] = here === HERE ? [t(count ? 'works.shareTitle' : 'works.here', { count, all }), t(count ? 'works.shareWhy' : 'works.hereWhy', months(works)), t('works.network')]
    : here === NEARBY ? [t('signal.nothing'), t('works.nearby', months(works)), t('signal.nothingWhy')]
      : [t('signal.nothing'), here === 0 ? t('works.nowhere', months(works)) : t('signal.nothingWhy')]; // null: we could not look
  return nothing(title, texts, here === HERE ? 'works' : 'none');
}

/** A colour of the key in front of a sentence. */
const withDots = (words) => h('p', { class: 'small dotted' }, h('i', { class: 'dot works', 'aria-hidden': 'true' }), h('span', {}, words));

/** One network: name, colour and word. few: only that a mast was recorded. works: without a level, mobile internet works at least. */
export const signalRow = (name, level, few = false, works = false) => h('tr', { class: level ? null : 'gap' }, h('th', { scope: 'row' }, name),
  h('td', {}, h('i', { class: `dot ${level ? `signal-${few ? 1 : level}` : works ? 'works' : 'none'}`, 'aria-hidden': 'true' })), h('td', {}, level && few ? t('mast') : t(`level.${level}`))); // the colour is that of the map

/** One row per network. seen is what signalAt gives, works is what readWorks gave. */
export function signalPart({ levels, works: here }, networks, works) {
  if (!levels.some(Boolean)) return unknown(here, works);
  const rows = networks.map(({ name, few }, i) => signalRow(name, levels[i], few, here === HERE));
  const gaps = levels.includes(0);
  return h('section', {}, h('h3', {}, t('signal.title')), h('table', { class: 'strength' }, h('tbody', {}, rows)), small(t('signal.noRank')), small(t('signal.tested')),
    networks.map(({ name, few }, i) => few && levels[i] > 0 && small(t('signal.few', { network: name }))),
    gaps && small(t('signal.gap'), networks.map(({ name, few }, i) => few && !levels[i] && ` ${t('signal.fewGap', { network: name })}`)),
    gaps && here === HERE && withDots(t('works.also', months(works))));
}

/** A city or town: in how many of its barangays each network has which level. all has what signalAt gives for every barangay. */
export function sharePart(all, networks, works) {
  const count = all.filter(({ works: here }) => here === HERE).length;
  const most = works && Math.max(...all.map(({ works: here }) => here));
  if (!all.some(({ levels }) => levels.some(Boolean))) return unknown(most, works, count, all.length);
  const gaps = all.some(({ levels }) => levels.includes(0));
  return h('section', {}, h('h3', {}, t('signal.title')), networks.map(({ name, few }, i) => {
    const [none, first, second] = [0, 1, 2].map((level) => all.filter(({ levels }) => levels[i] === level).length);
    const shares = (few ? [['signal-1', first + second, 'signal.shareMast'], ['none', none, 'signal.share.0']]
      : [['signal-2', second, 'signal.share.2'], ['signal-1', first, 'signal.share.1'], ['none', none, 'signal.share.0']]).filter(([, one]) => one); // never "good in 0": a gap is not a bad mark
    return h('div', { class: 'share' }, h('b', {}, name),
      h('span', { class: 'split', 'aria-hidden': 'true' }, shares.map(([look, one]) => h('i', { class: look, style: `flex-grow: ${one}` }))),
      shares.map(([look, one, words]) => small(look === 'none' && one === all.length ? t('level.0') : t(words, { count: one, all: all.length }))));
  }), small(t('signal.noRank')), small(t('signal.tested')),
  gaps && small(t('signal.gap'), networks.map(({ name, few }, i) => few && all.some(({ levels }) => !levels[i]) && ` ${t('signal.fewGap', { network: name })}`)),
  gaps && count > 0 && withDots(t('works.share', { count, all: all.length, ...months(works) })));
}

// 5G

/** One row per network, like the estimate, but with sentences: a phone showed 5G there, or the network says that it has it. What a network says can be opened
 *  for its source and month. facts is what readFiveg gave. */
export function fivegPart(facts, place, networks) {
  const { rows, unnamed, little } = factsAt(facts, place, networks);
  const say = (key, values) => t(`fiveg.${key}`, { town: place.town ?? place.name, province: place.province, ...values });
  const test = (key, { month, at }) => h('p', {}, say(`${key}.${at}`, { month: monthName(month) }));
  const lists = facts.lists;
  const closed = ({ id, name }) => {
    if (!facts.closed[id]) return null;
    const [before, after] = say(`closed.${facts.closed[id]}`, { network: name, link: '|' }).split('|');
    return [before, after && [little ? t('fiveg.itsList') : away(lists[id], t('fiveg.itsList')), after]]; // the links stand below the table when little is known
  };
  const word = ({ name, said: { scope, source: { id, kind, who, url, publisher, month, only } } }, more) => h('details', {},
    h('summary', {}, kind === 'share' ? t('fiveg.share')[id] : say(`${who === 'ministry' ? who : kind}.${scope}`, { network: name, only: only?.[place.townCode] })),
    small(kind === 'share' && `${t('fiveg.shareIn')[id]} `, away(url, say(`source.${kind}`, { publisher, month: monthName(month) }))), more);
  const row = (one) => {
    const why = !['list', 'streets'].includes(one.said?.source.kind) && facts.closed[one.id] && small(closed(one));
    // A network whose list we may not use must not look as if it had less to say. Where it has a word about this very place, it does not.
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
    known ? h('table', { class: 'fiveg' }, h('tbody', {}, rows.map(row))) : [!unnamed && h('p', {}, t('fiveg.nothing')), small(rows.map((one) => [closed(one), ' ']))],
    little && h('p', {}, t('fiveg.look'), ' ', networks.map(({ id }, i) => [i > 0 && ', ', away(lists[id], t(`fiveg.lists.${id}`))])),
    known && small(t('fiveg.note')),
    seen && small(away(facts.tests.url, t('fiveg.credit')), ', ', away(facts.tests.licenceUrl, facts.tests.licence)));
}

// Speed

const figure = (value) => value.toLocaleString('en', { maximumFractionDigits: 1 });

/** "5 to 20", for step i of the colours. ends: where the next colour begins. */
export const stepWords = (ends, i) => t(`speed.steps.${i === 0 ? 'first' : i === ends.length ? 'last' : 'middle'}`, { from: ends[i - 1], to: ends[i] });

const isRough = ({ phones }) => phones < 10; // then a single number would look more exact than it is
const down = (speed, ends) => (isRough(speed) ? stepWords(ends, ends.filter((from) => speed.down >= from).length) : figure(speed.down));

/** The large numbers. ends: the steps that the map has. */
export function speedFigures(speed, ends) {
  const one = (value, word) => h('div', {}, h('dd', {}, h('b', {}, value), ` ${t('speed.unit')}`), h('dt', {}, word));
  return h('dl', {}, one(down(speed, ends), t('speed.down')), !isRough(speed) && one(figure(speed.up), t('speed.up')));
}

/** One of the two sets. speed is what speedOf gives, and about is where it comes from; undefined when they did not arrive. */
export const speedPart = (speed, about, place, set) => h('section', { class: 'speed' }, h('h3', {}, t(`speed.title.${set}`)), about ? speedWords(speed, about, place, set) : h('p', {}, t('speed.failed')));

function speedWords(speed, { months, url, licenceUrl, licence }, { kind, name, town }, set) {
  const shown = kind === 'barangay' ? speed.own ?? speed.near : speed.town;
  const credit = [away(url, t('speed.credit')), ', ', away(licenceUrl, licence)];
  return [
    shown?.km && h('p', {}, t('speed.near', { km: shown.km, barangay: name })),
    shown ? speedFigures(shown, STEPS[set]) : h('p', {}, t('speed.none', { months })),
    shown && isRough(shown) && h('p', {}, t(shown.km ? 'speed.fewTestsThere' : 'speed.fewTests')),
    small(shown && [t(shown.km ? 'speed.testsThere' : 'speed.tests', { tests: shown.tests, place: name, months, whom: t(`speed.whom.${set}`) }), ' '], credit),
    kind === 'barangay' && speed.town && h('p', {}, t(isRough(speed.town) ? 'speed.wholeRough' : 'speed.whole', { town, down: down(speed.town, STEPS[set]) })),
  ];
}

// Companies for home internet. Never with a speed: no open data has one for a company at a place.

/** At a place: what homeProviders gives. Each name leads to the company's page. */
export function companiesPart({ here, parts, wide }, { town, province }, checked) {
  const names = (list) => list.map(({ name, site, source }, i) => [i > 0 && ', ', away(site ?? source, name)]);
  return h('section', {}, h('h3', {}, t('provider.title')),
    here.length > 0 && h('p', {}, t('provider.here', { town }), ' ', names(here), '.'),
    parts.length > 0 && h('p', {}, t('provider.parts', { province }), ' ', names(parts), '.'),
    h('p', {}, t('provider.everywhere'), ' ', names(wide), '.'),
    small(t('provider.more', { checked: monthName(checked) })));
}

/** One company. show() puts the speeds on Wi-Fi on the map. */
export function companyPart({ name, how, uses, wide, area, towns, closed, site, source }, checked, show) {
  const places = Object.entries(towns ?? {}).map(([province, list]) => `${province}: ${list.map(everyday).join(', ')}`);
  return [
    h('section', {}, how && h('p', {}, t(`provider.how.${how}`)), uses && h('p', {}, t('provider.uses', { name, uses })), wide && h('p', {}, t('provider.wide')),
      area || places.length ? [h('h3', { class: 'later' }, t('provider.places')), [area, ...places].map((line) => line && h('p', {}, line))] : h('p', {}, t(closed ? 'provider.closed' : 'provider.noPlaces')),
      small(site && [away(site, new URL(site).hostname.replace('www.', '')), ', '], away(source, t('provider.source')), ', ', t('provider.checked', { checked: monthName(checked) }))),
    h('section', {}, h('p', {}, t('provider.speed', { name })), h('button', { type: 'button', class: 'button', onclick: show }, t('provider.show'))),
  ];
}

// The rest

/** Where the signal comes from, when there is one, and the way to About. */
export const lastPart = (source, openAbout) => h('section', { class: 'last' }, small(source && `${source} `, h('button', { type: 'button', class: 'link', onclick: openAbout }, t('aboutLink'))));
