// The report form. It works without internet: a report waits in the outbox until it can be sent.

import { brandsOf } from '../core/networks.js';
import { KEEP_WEEKS, LEVELS, MAX_FIX_ERROR_M, MIN_PHONES } from '../core/rules.js';
import { newSecret } from '../core/token.js';
import { dayNumber, localDate } from '../core/week.js';
import { COUNTRY } from './country.js';
import { h, refill } from './dom.js';
import { isOpen, readJson } from './files.js';
import { fullName, locateButton, placeLink, searchBox, townFileOf } from './picker.js';
import { levelMark } from './levels.js';
import { everyday } from './place.js';
import { outbox } from './sending.js';
import { t, withLinks } from './words.js';

const CONSENT = 1; // version of the text the person agrees to; goes up when we ask for something else
const PATIENCE_MS = 8000; // after this we say "kept on this phone" and go on sending behind the page

// The form as it is now. It stays filled in when somebody reads another page and comes back.
const NO_ANSWERS = { brand: undefined, level: undefined, inside: undefined, usual: undefined, powercut: undefined, agreed: false };
const draft = { place: null, hexagons: null, near: [], sent: false, ...NO_ANSWERS };
let brands; // made once, so that the brand somebody picked is still the same one when the form is drawn again

/** What the page shows. code: the place somebody comes from, if any. */
export async function reportPage(config, code) {
  const only = (title, words) => [h('h1', { tabindex: '-1' }, title), h('p', {}, words)];
  if (!isOpen(config)) return only(t('form.closed'), withLinks(t('form.closedWhy')));
  if (!outbox) return only(t('form.title'), t('form.noStorage'));

  brands ??= brandsOf(simsOf(await readJson(`data/${COUNTRY}/networks.json`)));
  if (draft.sent) Object.assign(draft, { hexagons: null, near: [], sent: false }); // a new report, maybe from somewhere else
  if (code && code !== draft.place?.code) await startWith(code);
  const page = h('div', { class: 'report' });
  showForm(page, config.operator);
  return page;
}

/** The list of networks without the Wi-Fi boxes: they stand in a house, and the form asks about a phone. */
const simsOf = (list) => ({ ...list, networks: list.networks.map((network) => ({ ...network, brands: network.brands.filter(({ kind }) => kind === 'sim') })) });

// The form was opened from the page of a place, so that page has already read the town's file.
async function startWith(code) {
  const town = await townFileOf(code).catch(() => null);
  const name = code === town?.code ? town.name : town?.barangays.find((one) => one.code === code)?.name;
  draft.near = []; // this place comes from its page, not from a position
  choose(name ? { code, name, town } : null);
}

function choose(place) {
  draft.place = place;
  if (!draft.near.includes(place?.town.code)) draft.hexagons = null; // chosen by hand, and not where the phone is
}

function showForm(page, operator) {
  const where = h('div', {});
  const sends = h('ul', {});
  const errors = Object.fromEntries(['place', 'brand', 'level', 'consent'].map((name) => [name, h('p', { class: 'error', id: `error-${name}` })]));

  const radios = (name, words, options, { hint, short } = {}) =>
    h('fieldset', { 'aria-describedby': errors[name] && `error-${name}` },
      h('legend', {}, words),
      hint && h('p', { class: 'small' }, hint),
      errors[name],
      h('div', { class: short ? 'options short' : 'options' }, options.map(([value, label, picture]) => {
        const input = h('input', { type: 'radio', name, onchange: () => {
          draft[name] = value;
          errors[name]?.replaceChildren();
          usual.hidden = draft.level !== 0;
        } });
        input.checked = draft[name] === value;
        return h('label', { class: 'option' }, input, picture, h('span', {}, label));
      })));

  const SKIP = { hint: t('form.skip'), short: true };
  const usual = radios('usual', t('form.usual'), [[true, t('form.usualYes')], [false, t('form.usualNo')], [null, t('form.unsure')]], SKIP);
  usual.hidden = draft.level !== 0;

  const drawPlace = (...notes) => {
    refill(where, choosePlace(drawPlace, drawSends), notes.filter(Boolean).map((note) => h('p', { class: 'note', role: 'status' }, note)));
    where.querySelector('.chosen, input')?.focus(); // does nothing before the form is on the page
    errors.place.replaceChildren();
    drawSends();
  };
  const drawSends = () => {
    if (page.isConnected) history.replaceState(null, '', 'report.html'); // the place in the address may be another one by now
    const { place, hexagons } = draft;
    const places = place && [place.code !== place.town.code && place.name, everyday(place.town.name)].filter(Boolean).join(', ');
    refill(sends,
      place && h('li', {}, t('form.sendsPlace', { places }), hexagons && `, ${t('form.sendsHexagons')}`),
      h('li', {}, t('form.sendsRest')),
      h('li', {}, t('form.sendsNot')));
  };
  drawPlace();

  const agree = h('input', { type: 'checkbox', 'aria-describedby': 'error-consent', onchange: () => {
    draft.agreed = agree.checked;
    errors.consent.replaceChildren();
  } });
  agree.checked = draft.agreed;

  const submit = async (event) => {
    event.preventDefault();
    const missing = [
      [!draft.place, 'place', 'form.missingPlace'],
      [draft.brand === undefined, 'brand', 'form.missingBrand'],
      [draft.level === undefined, 'level', 'form.missingLevel'],
      [!draft.agreed, 'consent', 'form.missingConsent'],
    ].filter(([isMissing]) => isMissing);
    for (const [, name, words] of missing) errors[name].textContent = t(words);
    if (missing.length) return errors[missing[0][1]].parentElement.querySelector('input, button').focus();
    let report;
    try {
      report = save();
    } catch { // the phone is full
      errors.consent.textContent = t('form.noRoom');
      return agree.focus();
    }
    page.setAttribute('aria-busy', 'true');
    form.querySelector('[type=submit]').disabled = true;
    await Promise.race([outbox.flush(), new Promise((resolve) => setTimeout(resolve, PATIENCE_MS))]);
    page.removeAttribute('aria-busy');
    if (!page.isConnected) return; // somebody went on to another page
    thank(page, report, () => {
      draft.sent = false; // another SIM in the same place, so the position still counts
      showForm(page, operator);
    });
  };

  const form = h('form', { novalidate: true, onsubmit: submit },
    h('fieldset', { 'aria-describedby': 'error-place' }, h('legend', {}, t('form.place')), errors.place, where),
    radios('brand', t('form.brand'), brands.map((brand) => [brand, brand.brand]), { hint: t('form.brandHint'), short: true }),
    radios('level', t('form.level'), t('form.levels').map((words, level) => [level, words, levelMark(LEVELS[level])])),
    usual,
    radios('inside', t('form.inside'), [[true, t('form.insideYes')], [false, t('form.insideNo')], [null, t('form.unsure')]], SKIP),
    radios('powercut', t('form.power'), [[true, t('form.powerYes')], [false, t('form.powerNo')], [null, t('form.unsure')]], SKIP),
    h('section', { class: 'sends' },
      h('h2', {}, t('form.sends')),
      sends,
      h('p', {}, t('form.sendsPublic', { min: MIN_PHONES, weeks: KEEP_WEEKS })),
      h('p', {}, withLinks(t('form.sendsWho', operator))),
      h('div', {}, errors.consent, h('label', { class: 'option' }, agree, h('span', {}, t('form.consent'))))),
    h('button', { type: 'submit', class: 'button main' }, t('form.send')));

  page.replaceChildren(h('h1', { tabindex: '-1' }, t('form.title')), form);
}

// Either a way to choose a place, or the chosen place with ways to make it more exact. draw() draws all of this again, and
// drawSends() only the list of what we get.
function choosePlace(draw, drawSends) {
  const { place, hexagons } = draft;
  const locate = (label) => locateButton({ label, exact: true, found: use, outside: () => [t('locate.outside')] });

  function use({ place: found, hexagons: around, near, accuracy }) {
    const exact = accuracy <= MAX_FIX_ERROR_M;
    draft.near = near.map(({ code }) => code);
    draft.hexagons = exact ? around : null;
    if (found) draft.place = found;
    else if (!draft.near.includes(draft.place?.town.code)) draft.place = null;
    draw(!exact && t('form.tooRough', { m: Math.round(accuracy) }), exact && !found && !draft.place && t('form.handPick'));
  }

  if (!place) {
    return [searchBox((found) => { choose(found); draw(); }), locate()];
  }

  const { town } = place;
  const isTown = () => draft.place.code === town.code;
  const chosen = h('p', { class: 'chosen', tabindex: -1 });
  const drawName = () => refill(chosen, h('b', {}, isTown() ? everyday(town.name) : draft.place.name), h('span', {}, isTown() ? town.province : `${everyday(town.name)}, ${town.province}`));
  drawName();
  return [
    chosen,
    isTown() && barangayMenu(town, () => {
      drawName();
      drawSends();
    }),
    hexagons ? h('p', { class: 'small' }, t('form.exact')) : locate(t('form.there')),
    h('button', { type: 'button', class: 'link', onclick: () => {
      choose(null);
      draw();
    } }, t('form.change')),
  ];
}

// The menu stays after a choice, because with a keyboard every letter and every arrow is one.
function barangayMenu(town, changed) {
  const townOnly = h('p', { class: 'small' }, t('form.townOnly', { town: everyday(town.name) }));
  const menu = h('select', { id: 'barangay', onchange: () => {
    const { value, selectedOptions: [{ textContent }] } = menu;
    choose(value ? { code: value, name: textContent, town } : { code: town.code, name: town.name, town });
    townOnly.hidden = Boolean(value);
    changed();
  } }, h('option', { value: '' }, t('form.barangayNone')));
  readJson(`data/${COUNTRY}/names.json`).then((names) => menu.append(...names[town.code].map(([code, name]) => h('option', { value: code }, name)))).catch(() => {});
  return h('div', {}, h('label', { for: 'barangay' }, t('form.barangay')), townOnly, menu);
}

function save() {
  const { place, hexagons, brand: { brand, network }, level, inside = null, usual = null, powercut = null } = draft;
  const { code, town } = place;
  const again = outbox.reports().some((one) => one.code === code && one.network === network);
  const report = {
    id: newSecret(), day: dayNumber(localDate()), code, place: fullName(place), brand, network,
    areas: [...(hexagons ?? []), ...new Set([`${COUNTRY}:${code}`, `${COUNTRY}:${town.code}`])],
    level, inside, usual: level === 0 ? usual : null, powercut, consent: CONSENT,
  };
  outbox.add(report);
  Object.assign(draft, NO_ANSWERS, { sent: true }); // the place stays, for a second SIM
  return { ...report, again };
}

function thank(page, { id, code, place, brand, again }, back) {
  const { state } = outbox.reports().find((one) => one.id === id);
  refill(page,
    h('h1', { tabindex: '-1' }, t('form.thanks')),
    h('p', { class: 'note' }, t(`form.${state}`, { place })),
    again && h('p', {}, t('form.again', { network: brand })),
    h('div', { class: 'ways' },
      h('button', { type: 'button', class: 'button', onclick: () => {
        back();
        page.querySelector('h1').focus();
      } }, t('form.another')),
      h('a', { class: 'button', href: placeLink(code) }, t('form.toPlace'))));
  page.querySelector('h1').focus();
  scrollTo(0, 0);
}
