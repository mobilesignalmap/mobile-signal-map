// The report form and "My reports", and the part of a place with what was reported there. They are built in Node, with just enough of a browser to read their
// words and press their buttons. small-pages.test.js looks at them in Chrome.

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, beforeEach, mock, test } from 'node:test';
import { hexAreas } from '../../core/area.js';
import { LEVELS } from '../../core/rules.js';
import { root } from '../needs.js';
import { smallSite, square } from './small-data.js';

// Two barangays side by side in Legazpi, and one in Naga, 11 km to the east.
const [LEGAZPI, WEST, EAST, NAGA, ISIDRO] = ['0500506000', '0500506001', '0500506002', '0501724000', '0501724001'];
const barangay = (code, name) => ({ code, name, center: [123, 13] });
const shapes = (places) => ({
  type: 'FeatureCollection',
  features: places.map(([id, west]) => ({ type: 'Feature', id, properties: {}, geometry: { type: 'Polygon', coordinates: [square(west, 13)] } })),
});
const answer = (label, n, more) => ({ label, sure: 'likely', outage: false, n, people: 2, last: '2026-12', inside: null, outside: null, powercut: null, showed5g: null, ...more });
const DATA = {
  'ph/towns.json': {
    edition: 'test', provinces: ['Albay', 'Camarines Sur'],
    towns: [[LEGAZPI, 'City of Legazpi', 0, [123, 13, 123.04, 13.02], []], [NAGA, 'City of Naga', 1, [123.1, 13, 123.12, 13.02], []]],
  },
  'ph/areas.json': { areas: [{ name: 'Embarcadero', also: ['The Boulevard'], town: LEGAZPI }, { name: 'Long Island', also: [], province: 'Albay' }] },
  'ph/names.json': { [LEGAZPI]: [[WEST, 'West'], [EAST, 'East']], [NAGA]: [[ISIDRO, 'San Isidro']] },
  [`ph/town/${LEGAZPI}.json`]: {
    code: LEGAZPI, name: 'City of Legazpi', province: 'Albay',
    barangays: [barangay(WEST, 'West'), barangay(EAST, 'East')], shapes: shapes([[WEST, 123], [EAST, 123.02]]),
  },
  [`ph/town/${NAGA}.json`]: { code: NAGA, name: 'City of Naga', province: 'Camarines Sur', barangays: [barangay(ISIDRO, 'San Isidro')], shapes: shapes([[ISIDRO, 123.1]]) },
  [`ph/results/${LEGAZPI}.json`]: {
    week: 2974, pretend: true, areas: {
      [`ph:${LEGAZPI}`]: { smart: answer('none', [9, 0, 0, 1]), globe: answer('good', [3, 0, 0, 9], { sure: 'hint', outage: true }), dito: answer('good', [0, 0, 4, 4]) },
      [`ph:${WEST}`]: { globe: answer('good', [1, 0, 0, 14], { showed5g: true, inside: { label: 'none', sure: 'hint', n: [4, 0, 0, 1] }, outside: { label: 'good', sure: 'likely', n: [0, 0, 0, 10] } }) },
    },
  },
};

// One website that takes reports, one as it goes online on the first day, without a server, and one where nobody is responsible.
const open = smallSite({ data: DATA, settings: { server: 'https://reports.example.org', operator: { name: 'Test', email: 'test@example.org' } } });
const firstDay = smallSite({ data: DATA });
const nobody = smallSite({ data: DATA, settings: { server: 'https://reports.example.org' } });
after(() => [open, firstDay, nobody].forEach((one) => one.remove()));

// The browser

class Element extends EventTarget {
  constructor(tag) {
    super();
    Object.assign(this, { tag, attributes: {}, children: [], parentElement: null, hidden: false });
  }

  setAttribute(name, value) { this.attributes[name] = String(value); }
  removeAttribute(name) { delete this.attributes[name]; }
  append(...more) {
    for (const child of more) if (child instanceof Element) child.parentElement = this;
    this.children.push(...more);
  }

  replaceChildren(...more) {
    for (const child of this.children) if (child instanceof Element) child.parentElement = null;
    this.children = [];
    this.append(...more);
  }

  get textContent() { return this.children.map((child) => child.textContent ?? child).join(''); }
  set textContent(words) { this.replaceChildren(words); }
  get isConnected() { return this === document.body || Boolean(this.parentElement?.isConnected); }
  get selectedOptions() { return this.children.filter(({ attributes }) => attributes.value === this.value); }
  focus() { if (this.isConnected) document.activeElement = this; }
  all() { return this.children.flatMap((child) => (child instanceof Element ? [child, ...child.all()] : [])); }
  querySelectorAll(selector) {
    const wanted = selector.split(', ').map((part) => /^(\w*)(?:\.(\w+))?(?:\[(\w+)=(\w+)\])?$/.exec(part));
    return this.all().filter(({ tag, attributes }) => wanted.some(([, name, kind, key, value]) =>
      (!name || tag === name) && (!kind || attributes.class?.split(' ').includes(kind)) && (!key || attributes[key] === value)));
  }

  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}

const body = new Element('body');
const kept = new Map();
const phone = { room: true, offline: false, position: null };
const sent = [];
let site = open;

mock.timers.enable({ apis: ['setTimeout'] }); // nobody here waits 25 seconds for a position
const browser = {
  document: Object.assign(new EventTarget(), { body, createElement: (tag) => new Element(tag), createElementNS: (_, tag) => new Element(tag) }),
  localStorage: {
    getItem: (key) => kept.get(key) ?? null,
    setItem(key, value) {
      if (!phone.room) throw new Error('QuotaExceededError');
      kept.set(key, value);
    },
    removeItem: (key) => kept.delete(key),
  },
  navigator: { geolocation: { getCurrentPosition: (found) => (phone.answer = () => found({ coords: phone.position })) } },
  history: { replaceState: (_, __, address) => (location.hash = address) },
  location: { origin: 'https://example.org', pathname: '/', search: '', hash: '#/', get href() { return this.origin + this.pathname + this.search + this.hash; } },
  scrollTo() {},
  getComputedStyle: () => ({ getPropertyValue: () => '#000000' }),
  async fetch(path, { method, body: words } = {}) {
    if (method === 'POST') {
      sent.push([new URL(path).pathname, JSON.parse(words)]);
      return phone.offline ? Promise.reject(new TypeError('Failed to fetch')) : Response.json({});
    }
    return existsSync(join(site.dir, path)) ? new Response(readFileSync(join(site.dir, path))) : new Response('', { status: 404 });
  },
};
for (const [name, value] of Object.entries(browser)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });

let form = 0; // each test starts with an empty form
const load = (file) => site.load(`js/${file}`, file === 'report.js' ? `?${form}` : '');
const words = (element) => element.textContent.replace(/\s+/g, ' ').trim();
const tick = () => new Promise(setImmediate);
/** Up to ten seconds, and not a number of ticks: on a slow computer the keys of a report take longer than any. */
async function until(isTrue) {
  for (const end = Date.now() + 10_000; !isTrue() && Date.now() < end;) await tick();
  assert.ok(isTrue(), `waited for ${isTrue}`);
}

/** Shows what report.html shows on one of the websites: 'mine', or 'report' and perhaps the code of a place. */
async function visit(where, page) {
  site = where;
  await (await load('words.js')).readWords('report');
  const config = await (await load('files.js')).readConfig();
  const [name, code] = page.split(' ');
  const content = name === 'mine' ? (await load('mine.js')).minePage() : await (await load('report.js')).reportPage(config, code);
  (await load('dom.js')).refill(body, content);
}

const button = (label) => body.querySelectorAll('button').find((one) => words(one).startsWith(label));
const press = (label) => button(label).dispatchEvent(new Event('click'));
const status = () => body.querySelectorAll('[role=status]').map(words).join(' ');

function pick(name, label) {
  const option = body.querySelectorAll('label').find((one) => one.querySelector(`[name=${name}]`) && words(one) === label);
  const input = option.querySelector('input');
  input.checked = true;
  input.dispatchEvent(new Event('change'));
}

const picked = (name) => body.querySelectorAll(`[name=${name}]`).filter(({ checked }) => checked).length;

function agree() {
  const box = body.querySelector('[type=checkbox]');
  box.checked = true;
  box.dispatchEvent(new Event('change'));
}

const submit = () => body.querySelector('form').dispatchEvent(new Event('submit'));

/** Presses the button that asks for the position, and answers it. */
function locate(label, position) {
  phone.position = position;
  press(label);
  phone.answer();
}

/** Fills in the rest of the form, sends it, and gives back the areas of the votes. */
async function send(brand = 'Globe') {
  const before = sent.length;
  pick('brand', brand);
  pick('level', 'No signal');
  agree();
  submit();
  await until(() => words(body).startsWith('Thank you'));
  assert.equal(sent.length, before + 1);
  return sent.at(-1)[1].votes.map(({ area }) => area);
}

beforeEach(() => {
  form++;
  kept.clear();
  sent.length = 0;
  Object.assign(phone, { room: true, offline: false });
});

// What was reported at a place

const networks = JSON.parse(readFileSync(join(root, 'networks/ph.json'))).networks;

/** Shows what was reported at a place and gives the words of each row, or null when there is nothing. */
async function rows(code) {
  site = open;
  const { readWords, addWords } = await load('words.js');
  await readWords('map');
  await addWords('answers');
  const part = (await load('answer.js')).reported(DATA[`ph/results/${LEGAZPI}.json`], code, networks);
  (await load('dom.js')).refill(body, part);
  return part && tableRows().map(words);
}
const tableRows = () => body.querySelector('table').children[0].children;

test('a barangay shows its own answers, in alphabetical order, and "not enough" is never "no signal"', async () => {
  const [dito, globe, smart, ...more] = await rows(WEST);
  assert.equal(more.length, 0);
  assert.equal(dito, 'DITONot enough reports yet');
  assert.match(globe, /^GlobeGood signal for most phonesLikely\. 14 of 15 phones had good signal\. Latest report: December 2026\./);
  assert.match(globe, /Good signal14Weak, slow, or it drops0Only calls and texts0No signal1/);
  assert.equal(smart, 'SmartNot enough reports yet', 'the town has an answer for Smart, and this barangay has none');
  assert.match(words(body), /Not enough reports: we do not know\. It does not mean there is no signal\.$/);
  assert.equal(await rows(ISIDRO), null);
  assert.equal((await load('answer.js')).reported(null, WEST, networks), null, 'no file: nobody reported in this town');
});

test('only the four levels have a mark, and each has its own', async () => {
  await rows(WEST);
  assert.deepEqual(tableRows().map((row) => row.querySelectorAll('.level').length), [0, 1, 0]);
  const { levelMark } = await load('levels.js');
  assert.equal(new Set(LEVELS.map((level) => levelMark(level).querySelector('path').attributes.d)).size, 4);
});

test('inside and outside: the words of each, and how many phones answered', async () => {
  const [, globe] = await rows(WEST);
  assert.match(globe, /Inside buildings: Mostly no signal \(5 phones reported\)\.Outside: Mostly good signal \(10 phones reported\)\./);
});

test('5G: the page says where phones showed it, and never where they did not', async () => {
  assert.deepEqual((await rows(WEST)).map((row) => /At least 5 phones showed 5G here\./.test(row)), [false, true, false]);
  for (const row of await rows(LEGAZPI)) assert.doesNotMatch(row, /5G/);
});

test('after an outage the sentence counts the other phones, and the page says who was left out', async () => {
  const [, globe] = await rows(LEGAZPI);
  assert.match(globe, /Just a hint\. 9 of 9 phones had good signal/);
  assert.match(globe, /Phones without signal, all within the same two weeks: 3\. We left them out/);
  assert.match(globe, /No signal3/, 'and all the numbers still have them');
});

test('when old reports changed the answer, the page says that they count half', async () => {
  const [dito, globe, smart] = await rows(LEGAZPI);
  assert.match(dito, /Good signal for most phones.*4 of 8 phones had good signal.*older than 26 weeks and count half/);
  for (const other of [globe, smart]) assert.doesNotMatch(other, /count half/);
});

test('made-up answers are marked', async () => {
  await rows(WEST);
  assert.match(words(body), /These answers are made up/);
});

// The pages around a report

test('without a server, or with nobody responsible, the form takes no report', async () => {
  for (const closed of [firstDay, nobody]) {
    await visit(closed, `report ${ISIDRO}`);
    assert.match(words(body), /^Reports are not open yet/);
    assert.equal(body.querySelector('form'), null);
  }
});

test('the form asks about a SIM, so it does not have the Wi-Fi boxes', async () => {
  await visit(open, 'report');
  const names = body.querySelectorAll('label').filter((one) => one.querySelector('[name=brand]')).map(words);
  assert.deepEqual(names, ['DITO', 'Globe', 'GOMO', 'KiQ', 'Smart', 'Sun', 'TM', 'TNT']);
});

// What leaves the phone

const exact = { latitude: 13.01, longitude: 123.01, accuracy: 20 }; // in West

test('a report without a position goes to the barangay and the town, and only with consent', async () => {
  await visit(open, `report ${WEST}`);
  pick('brand', 'Globe');
  pick('level', 'No signal');
  submit();
  await tick();
  assert.equal(sent.length, 0);
  assert.match(words(body), /Please tick this box if you agree/);
  assert.equal(document.activeElement.attributes.type, 'checkbox');
  assert.deepEqual(await send(), [`ph:${WEST}`, `ph:${LEGAZPI}`]);
  assert.deepEqual([sent[0][0], sent[0][1].consent, sent[0][1].votes[0].network], ['/v1/votes', 1, 'globe']);
});

test('the search of the form knows the areas that the map knows: they lead to their city, where the form asks for the barangay', async () => {
  await visit(open, 'report');
  const input = body.querySelector('[id=search]');
  const type = async (typed) => { input.value = typed; input.dispatchEvent(new Event('input')); await until(() => /found|No place/.test(status())); };
  await type('boulevard');
  assert.equal(words(body.querySelector('.results')), 'EmbarcaderoArea in Legazpi City, Albay');
  press('Embarcadero');
  assert.equal(words(body.querySelector('.chosen')), 'Legazpi CityAlbay');
  assert.match(words(body), /Only Legazpi City is chosen\. Pick a barangay if you can\./);
  assert.deepEqual(await send(), [`ph:${LEGAZPI}`]);

  await visit(open, 'report');
  press('Change the place');
  body.querySelector('[id=search]').value = 'long island';
  body.querySelector('[id=search]').dispatchEvent(new Event('input'));
  await until(() => /No place with that name/.test(status())); // an island with several towns: the form needs one of them
});

test('a town alone sends one vote', async () => {
  await visit(open, `report ${LEGAZPI}`);
  assert.deepEqual(await send(), [`ph:${LEGAZPI}`]);
});

test('with an exact position the two hexagons around it go along, and the position does not', async () => {
  await visit(open, 'report');
  locate('Use my location', exact);
  await until(() => body.querySelector('.chosen'));
  assert.match(words(body), /two map hexagons, about/);
  assert.deepEqual(await send(), [...hexAreas(13.01, 123.01), `ph:${WEST}`, `ph:${LEGAZPI}`]);
  assert.doesNotMatch(JSON.stringify(sent), /13\.01|123\.01|accuracy/);
});

test('with a rough position only the names of the places go along', async () => {
  await visit(open, 'report');
  locate('Use my location', { ...exact, accuracy: 51 });
  await until(() => body.querySelector('.chosen'));
  assert.match(words(body), /only to about 51 metres/);
  assert.doesNotMatch(words(body), /two map hexagons, about/);
  assert.deepEqual(await send(), [`ph:${WEST}`, `ph:${LEGAZPI}`]);
});

test('a position counts for the reports made there, and not for the next one from the page of a place', async () => {
  const located = () => /two map hexagons, about/.test(words(body));
  await visit(open, `report ${WEST}`);
  locate('I am there now', exact);
  await until(located);
  await visit(open, `report ${EAST}`);
  assert.equal(located(), false);
  assert.deepEqual(await send(), [`ph:${EAST}`, `ph:${LEGAZPI}`]);

  await visit(open, `report ${WEST}`);
  locate('I am there now', exact);
  await until(located);
  assert.equal((await send()).length, 4);
  press('Report another SIM here');
  assert.equal((await send('Smart')).length, 4);
  await visit(open, `report ${WEST}`);
  assert.deepEqual(await send(), [`ph:${WEST}`, `ph:${LEGAZPI}`], 'later, when the phone may be somewhere else');
});

test('a position that comes after the reader went on changes nothing', async () => {
  await visit(open, `report ${ISIDRO}`);
  phone.position = exact;
  press('I am there now');
  await visit(open, `report ${EAST}`);
  phone.answer();
  for (let i = 0; i < 20; i++) await tick();
  assert.deepEqual(await send(), [`ph:${EAST}`, `ph:${LEGAZPI}`]);
});

test('the form keeps the SIM and the place while somebody reads another page', async () => {
  await visit(open, `report ${ISIDRO}`);
  pick('brand', 'TM');
  locate('I am there now', exact);
  await until(() => words(body.querySelector('.chosen')).startsWith('West'));
  await visit(open, 'mine');
  await visit(open, 'report');
  assert.equal(picked('brand'), 1);
  assert.match(words(body.querySelector('.chosen')), /^West/);
  pick('level', 'No signal');
  agree();
  submit();
  await until(() => words(body).startsWith('Thank you')); // the answer has come too: else it comes when the test is over
  assert.equal(sent[0][1].votes[0].network, 'globe');
});

test('the menu of barangays stays after a choice, and the form says what is chosen now', async () => {
  await visit(open, `report ${LEGAZPI}`);
  const menu = body.querySelector('select');
  await until(() => menu.children.length === 3);
  const choose = (code) => {
    menu.value = code;
    menu.dispatchEvent(new Event('change'));
    return [menu.isConnected, words(body.querySelector('.chosen')), menu.parentElement.children[1].hidden, words(body.querySelector('.sends').querySelector('li'))];
  };
  assert.deepEqual(choose(WEST), [true, 'WestLegazpi City, Albay', true, 'The place: West, Legazpi City']);
  assert.deepEqual(choose(''), [true, 'Legazpi CityAlbay', false, 'The place: Legazpi City']);
  choose(EAST);
  assert.deepEqual(await send(), [`ph:${EAST}`, `ph:${LEGAZPI}`]);
});

test('on a full phone the form says so, and sends the report when there is room again', async () => {
  await visit(open, `report ${WEST}`);
  phone.room = false;
  pick('brand', 'Globe');
  pick('level', 'No signal');
  agree();
  submit();
  await tick();
  assert.match(words(body), /no room left to keep your report/);
  assert.equal(sent.length, 0);
  phone.room = true;
  assert.equal((await send()).length, 2);
});

test('a second report says how to correct the first, and "Try to send now" says what happened', async () => {
  await visit(open, `report ${WEST}`);
  await send();
  assert.doesNotMatch(words(body), /delete it under My reports/);
  press('Report another SIM here');
  phone.offline = true;
  await send();
  assert.match(words(body), /kept on this phone.*If the earlier one was a mistake, delete it under My reports/);
  await visit(open, 'mine');
  press('Try to send now');
  await until(() => /did not work/.test(status()));
  phone.offline = false;
  press('Try to send now');
  await until(() => /No report is waiting any more/.test(status()));
});
