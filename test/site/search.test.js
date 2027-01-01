// What the search puts first. Enter opens the first line, so a wrong one leads to the facts of another place.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { worldNames } from '../../site/js/find.js';
import { makeList, readTowns, search } from '../../site/js/places.js';
import { findAbroad, linesOf, otherwise } from '../../site/js/search.js';
import { townsAt } from '../../site/js/towns.js';
import { noData, noWorld, root } from '../needs.js';
import { speak } from './speak.js';

describe('the search', { skip: noData }, () => {
  const json = (file) => JSON.parse(readFileSync(join(root, 'data/ph', file)));
  const list = makeList(readTowns(json('towns.json')), json('names.json'), json('areas.json').areas);
  const first = (typed) => {
    const [{ name, town, area }] = search(list, typed);
    return [name, area ? 'area' : town.name === name ? 'town' : town.name, town.province];
  };

  test('a town with its province comes before a barangay whose name begins the same way', () => {
    for (const typed of ['santa rosa laguna', 'sta rosa laguna', 'Santa Rosa, Laguna', 'sta. rosa city laguna']) assert.deepEqual(first(typed), ['City of Santa Rosa', 'town', 'Laguna'], typed);
    assert.deepEqual(first('San Jose Batangas'), ['San Jose', 'town', 'Batangas']);
    assert.deepEqual(first('San Fernando La Union'), ['City of San Fernando', 'town', 'La Union']);
    assert.deepEqual(first('rizal laguna'), ['Rizal', 'town', 'Laguna']);
    assert.deepEqual(first('Santa Rosa-Laguna Guimbal'), ['Santa Rosa-Laguna', 'Guimbal', 'Iloilo']);
  });

  test('the name of a province leads into that province or to a city of that name, and never to a barangay far away', () => {
    for (const province of json('towns.json').provinces) {
      const [name, kind, where] = first(province);
      assert.ok(kind === 'town' && (where === province || name === `City of ${province}` || name === `${province} City`), `${province}: ${name}, ${where}`);
    }
    for (const [typed, name, province] of [
      ['laguna', 'City of Biñan', 'Laguna'], ['Palawan', 'City of Puerto Princesa', 'Palawan'], ['bohol', 'City of Tagbilaran', 'Bohol'], ['rizal', 'City of Antipolo', 'Rizal'], ['pampanga', 'City of Angeles', 'Pampanga'],
      ['cebu', 'City of Cebu', 'Cebu'], ['quezon', 'Quezon City', 'Metro Manila'], ['quezon city', 'Quezon City', 'Metro Manila'], ['bulacan', 'Bulacan', 'Bulacan'], ['north cotabato', 'City of Kidapawan', 'Cotabato'],
      ['san fernando', 'City of San Fernando', 'La Union'],
    ]) assert.deepEqual(first(typed), [name, 'town', province], typed);
    assert.deepEqual(search(list, 'quezon')[1].town.province, 'Quezon'); // the province stands right below the city
  });

  test('a barangay with its town', () => {
    for (const typed of ['sambag i', 'brgy sambag i', 'Brgy. Sambag I, Cebu City']) assert.deepEqual(first(typed), ['Sambag I', 'City of Cebu', 'Cebu'], typed); // and not Sambag in Iloilo
    assert.deepEqual(first('brgy alabang'), ['Alabang', 'City of Muntinlupa', 'Metro Manila']);
    assert.deepEqual(first('sto niño marikina'), ['Santo Niño', 'City of Marikina', 'Metro Manila']);
  });

  test('well-known areas are found by the names people use', () => {
    for (const [typed, name, province] of [
      ['bgc', 'BGC', 'Metro Manila'], ['Bonifacio Global City', 'BGC', 'Metro Manila'], ['cubao', 'Cubao', 'Metro Manila'], ['ortigas', 'Ortigas Center', 'Metro Manila'], ['diliman', 'Diliman', 'Metro Manila'],
      ['sampaloc', 'Sampaloc', 'Metro Manila'], ['sampaloc manila', 'Sampaloc', 'Metro Manila'], ['tondo', 'Tondo', 'Metro Manila'], ['nuvali', 'Nuvali', 'Laguna'], ['nuvali santa rosa', 'Nuvali', 'Laguna'],
      ['boracay', 'Boracay', 'Aklan'], ['siargao', 'Siargao', 'Surigao del Norte'], ['moa', 'Mall of Asia', 'Metro Manila'],
    ]) assert.deepEqual(first(typed), [name, 'area', province], typed);
    assert.deepEqual(first('sampaloc quezon'), ['Sampaloc', 'town', 'Quezon']); // the town of that name is still there
  });

  test('an area never hides a city', () => {
    for (const name of ['manila', 'taguig', 'makati', 'cebu', 'quezon city', 'baguio']) assert.equal(first(name)[1], 'town', name);
  });
});

// What people type who are somewhere in the world, and the first line that they have to see.
const ALL = 'See all of it on the map';
const ABROAD = [
  // Towns in their own language, and in others
  ['Wien', 'Wien', 'Vienna, Austria'], ['Roma', 'Roma', 'Rome, Lazio, Italy'], ['Milano', 'Milano', 'Milan, Lombardy, Italy'], ['Mailand', 'Mailand', 'Milan, Lombardy, Italy'], ['Venezia', 'Venezia', 'Venice, Veneto, Italy'], ['Venedig', 'Venedig', 'Venice, Veneto, Italy'],
  ['Napoli', 'Napoli', 'Naples, Campania, Italy'], ['Torino', 'Torino', 'Turin, Piedmont, Italy'], ['Praha', 'Praha', 'Prague, Czechia'], ['Köln', 'Köln', 'North Rhine-Westphalia, Germany'], ['Cologne', 'Cologne', 'Köln, North Rhine-Westphalia, Germany'],
  ['München', 'München', 'Munich, Bavaria, Germany'], ['munchen', 'München', 'Munich, Bavaria, Germany'], ['København', 'København', 'Copenhagen, Capital Region, Denmark'], ['Warszawa', 'Warszawa', 'Warsaw, Mazovia, Poland'], ['Kiev', 'Kiev', 'Kyiv, Ukraine'],
  ['Kairo', 'Kairo', 'Cairo, Egypt'], ['Singapur', 'Singapur', 'Singapore, Singapore'], ['Singapore', 'Singapore', 'Singapore'], ['Calcutta', 'Calcutta', 'Kolkata, West Bengal, India'], ['Bombay', 'Bombay', 'Mumbai, Maharashtra, India'],
  ['Peking', 'Peking', 'Beijing, China'], ['Tokio', 'Tokio', 'Tokyo, Japan'], ['Ciudad de México', 'Ciudad de México', 'Mexico City, Mexico'], ['Bruges', 'Bruges', 'Brugge, Flanders, Belgium'], ['Hague', 'Hague', 'The Hague, South Holland, Netherlands'], ['Rajkot', 'Rajkot', 'Gujarat, India'],
  // In other writing
  ['纽约', '纽约', 'New York City, New York, United States'], ['維也納', '維也納', 'Vienna, Austria'], ['东京', '东京', 'Tokyo, Japan'], ['Москва', 'Москва', 'Moscow, Russia'], ['القاهرة', 'القاهرة', 'Cairo, Egypt'], ['서울', '서울', 'Seoul, South Korea'], ['日本', '日本', `Japan. ${ALL}`],
  // Short, joined, without marks, and with words that say where it is
  ['NYC', 'NYC', 'New York City, New York, United States'], ['new york', 'New York', 'New York City, New York, United States'], ['newyork', 'New York', 'New York City, New York, United States'], ['st louis', 'St. Louis', 'Missouri, United States'],
  ['Sao Paulo', 'São Paulo', 'Brazil'], ['Paris', 'Paris', 'Île-de-France, France'], ['Paris Texas', 'Paris', 'Texas, United States'], ['paris, tx', 'Paris', 'Texas, United States'], ['Springfield', 'Springfield', 'Missouri, United States'],
  ['springfield il', 'Springfield', 'Illinois, United States'], ['San Jose', 'San Jose', 'California, United States'], ['san jose costa rica', 'San José', 'Costa Rica'], ['London', 'London', 'England, United Kingdom'], ['london ontario', 'London', 'Ontario, Canada'],
  ['Washington DC', 'Washington', 'District of Columbia, United States'], ['Dubai', 'Dubai', 'United Arab Emirates'], ['Jerusalem Israel', 'Jerusalem', ''],
  // Ours, in the same order
  ['Manila', 'Manila', 'Metro Manila, Philippines'], ['Cebu', 'Cebu City', 'Cebu, Philippines'], ['Quezon City', 'Quezon City', 'Metro Manila, Philippines'], ['Naga', 'Naga City', 'Camarines Sur, Philippines'], ['TNT', 'TNT', 'network'],
  // Countries and regions
  ['Germany', 'Germany', ALL], ['Deutschland', 'Deutschland', `Germany. ${ALL}`], ['India', 'India', ALL], ['Japan', 'Japan', ALL], ['Canada', 'Canada', ALL], ['UK', 'UK', `United Kingdom. ${ALL}`], ['USA', 'USA', `United States. ${ALL}`], ['Holland', 'Holland', `Netherlands. ${ALL}`], ['Great Britain', 'Great Britain', `United Kingdom. ${ALL}`], ['Korea', 'Korea', `South Korea. ${ALL}`], ['中國', '中國', `China. ${ALL}`],
  ['united states of america', 'United States', ALL], ['Mexico', 'Mexico', ALL], ['Philippines', 'Philippines', ALL], ['Taiwan', 'Taiwan', ALL], ['Georgia', 'Georgia', ALL], ['Liechtenstein', 'Liechtenstein', ALL],
  ['California', 'California', `United States. ${ALL}`], ['Kalifornien', 'Kalifornien', `California, United States. ${ALL}`], ['Texas', 'Texas', `United States. ${ALL}`], ['Ohio', 'Ohio', `United States. ${ALL}`], ['Vermont', 'Vermont', `United States. ${ALL}`],
  ['Buenos Aires', 'Buenos Aires', 'Argentina'], ['Delaware', 'Delaware', `United States. ${ALL}`], ['Wyoming', 'Wyoming', `United States. ${ALL}`],
  ['Scotland', 'Scotland', `United Kingdom. ${ALL}`], ['England', 'England', `United Kingdom. ${ALL}`], ['Bayern', 'Bayern', `Bavaria, Germany. ${ALL}`], ['Florida', 'Florida', `United States. ${ALL}`],
  // The whole name of a network that is not here, before the towns that only begin like that
  ['AT&T', 'AT&T', 'elsewhere'], ['play', 'Play', 'elsewhere'], ['bell', 'Bell', 'California, United States'],
  // Half a name
  ['berl', 'Berlin', 'Germany'], ['par', 'Paris', 'Île-de-France, France'], ['germ', 'Germany', ALL], ['frankf', 'Frankfurt am Main', 'Hesse, Germany'],
];
// What nobody is called like: the first line, or nothing, and the words that belong to it.
const OTHERWISE = [
  ['Lodnon', 'London', 'similar'], ['Berlni', 'Berlin', 'similar'], ['Frankfrut', 'Frankfurt', 'similar'], ['Barcelna', 'Barcelona', 'similar'], ['Koeln', 'Köln', 'similar'], ['Catalunya', 'Cataluña', 'similar'], ['Havre', 'Le Havre', 'similar'],
  ['Alabang', 'Alabang', null], ['BGC', 'BGC', null], ['Glendive', undefined, 'none'], ['Jordan Montana', undefined, 'none'], ['Verizon', undefined, 'elsewhere'], ['Vodafone', undefined, 'elsewhere'], ['10115', undefined, 'code'], ['SW1A 1AA', undefined, 'code'],
];

describe('the search around the world', { skip: noData || noWorld }, () => {
  const { fetch, document } = globalThis;
  let words;
  before(async () => {
    await speak('map', 'world');
    words = JSON.parse(readFileSync(join(root, 'site/i18n/en.json'))).world.search;
    const lists = { 'data/ph/networks.json': 'networks/ph.json', 'data/ph/home.json': 'networks/home/ph.json' };
    globalThis.fetch = async (path) => new Response(readFileSync(join(root, lists[path] ?? path)));
    globalThis.document = { querySelectorAll: () => [] }; // no network is on the buttons
  });
  after(() => { Object.assign(globalThis, { fetch, document }); });
  const linesFor = (all) => all.map((one) => (one.kind ? [one.name, ['here', 'elsewhere'].includes(one.kind) ? one.kind : 'network'] : linesOf(one, true)));

  test(`${ABROAD.length} words that people type, and the line that Enter opens`, async () => {
    const wrong = [];
    for (const [typed, ...expected] of ABROAD) {
      const [first] = linesFor(await findAbroad(typed));
      if (first?.join('|') !== expected.join('|')) wrong.push(`${typed}: ${first}, and not ${expected}`);
    }
    assert.deepEqual(wrong, []);
  });

  test('a region with the name of its country says what it is', async () => {
    const lines = linesFor(await findAbroad('Mexico'));
    assert.deepEqual([lines[0], lines.find(([, where]) => where.startsWith('Region'))], [['Mexico', ALL], ['México', `Region of Mexico. ${ALL}`]]);
  });

  test('without such a name: a similar one, our barangays, or words that say what the search knows', async () => {
    for (const [typed, name, key] of OTHERWISE) {
      assert.deepEqual(await findAbroad(typed), [], typed);
      const [all, message] = await otherwise(typed);
      assert.deepEqual([linesFor(all)[0]?.[0], message], [name, key ? words[key].replace('{name}', typed) : ''], typed);
    }
  });

  test('a network on the buttons stands first, and one can press it', async () => {
    let pressed = 0;
    showButtons(['Orange', 'Bouygues'], () => pressed++);
    assert.deepEqual(linesFor(await findAbroad('orange')).slice(0, 2), [['Orange', 'here'], ['Orange', 'California, United States']]);
    (await findAbroad('Bouyg'))[0].press();
    assert.equal(pressed, 1);
    showButtons([]);
  });
  const showButtons = (names, click) => { globalThis.document = { querySelectorAll: () => names.map((textContent) => ({ parentElement: { textContent }, click })) }; };

  test('the link to every town of the list opens with a town in its place, and that of a large one with its own name', async () => {
    const { towns } = await worldNames();
    const files = new Set(readdirSync(join(root, 'data/world/towns/near')).map((name) => name.split('.')[0]));
    const other = [];
    for (const { name, lon, lat, people } of towns) {
      const { near, isTown } = await townsAt(Number(lon.toFixed(5)), Number(lat.toFixed(5)), (file) => files.has(file)); // as app.js writes it into the address
      assert.ok(isTown, name);
      if (near.name !== name) other.push({ name, people });
    }
    assert.ok(other.length < 250 && other.every(({ people }) => people < 700_000), JSON.stringify(other.sort((a, b) => b.people - a.people).slice(0, 5))); // parts of a city, with the city itself nearer than 400 m
  });
});
