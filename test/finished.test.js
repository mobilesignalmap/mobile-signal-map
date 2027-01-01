// The finished files in data/: complete, in their own folders with their own licences, right for known places, and nothing in them that has to stay out.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { factsAt } from '../site/js/fiveg.js';
import { barangayAt, readTowns, townCodes, townsAround } from '../site/js/places.js';
import { FAR, placeSpeed, squareBox, squareFeatures, squaresFile } from '../site/js/speeds.js';
import { HERE, NEARBY, signalAt, worksAt } from '../site/js/strength.js';
import { makeRelease } from '../tools/release.js';
import { noData, root } from './needs.js';

const read = (file) => readFileSync(join(root, file));
const json = (file) => JSON.parse(read(file));
const NETWORKS = json('networks/ph.json').networks.map(({ id }) => id);

describe('the finished data', { skip: noData }, () => {
  const { provinces, towns: rows } = json('data/ph/towns.json');
  const towns = readTowns({ provinces, towns: rows });
  const townFile = (code) => json(`data/ph/town/${code}.json`);
  const frame = json('data/ph/grid.json');
  const grid = (name) => gunzipSync(read(`data/ph/grid/${name}.bin.gz`));
  const grids = frame.networks.map(({ id }) => grid(id));
  const works = { about: json('data/ookla/works/works.json'), bytes: gunzipSync(read('data/ookla/works/works.bin.gz')) };
  const at = (lat, lon) => signalAt({ frame, grids, works }, lon, lat);

  // Places

  test('places: every barangay once, in one town, inside the country', () => {
    const { bbox, edition } = json('data/index.json').countries.ph;
    const names = json('data/ph/names.json');
    const seen = new Set();
    assert.equal(json('data/ph/towns.json').edition, edition);
    assert.equal(rows.length, 1642);
    assert.deepEqual(readdirSync(join(root, 'data/ph/town')).sort(), rows.map(([code]) => `${code}.json`).sort());
    for (const [code, name, province, box, other] of rows) {
      const town = townFile(code);
      assert.match(code, /^\d{7}000$/);
      assert.deepEqual([town.code, town.name, town.province], [code, name, provinces[province]]);
      assert.ok(town.province && Array.isArray(other) && !other.includes(name), code);
      assert.deepEqual(names[code].map(([code, name]) => [code, name]), town.barangays.map(({ code, name }) => [code, name]));
      assert.deepEqual(town.shapes.features.map(({ id }) => id).sort(), town.barangays.map(({ code }) => code).sort());
      assert.ok(box[0] >= bbox[0] && box[1] >= bbox[1] && box[2] <= bbox[2] && box[3] <= bbox[3], code);
      for (const { code: barangay, name, center: [lon, lat] } of town.barangays) {
        assert.ok(!seen.has(barangay), barangay);
        seen.add(barangay);
        assert.match(barangay, /^\d{10}$/);
        assert.match(name, /^[\p{L}\d][\p{L}\d .,'()&/-]*[\p{L}\d.)]$/u);
        assert.ok(lon >= box[0] && lon <= box[2] && lat >= box[1] && lat <= box[3], barangay);
      }
    }
    assert.equal(seen.size, 42010);
    assert.ok(bbox[0] > 114 && bbox[1] > 4 && bbox[2] < 127 && bbox[3] < 21.5);
    assert.ok(rows.find(([code]) => code === '1380600000')[4].includes('Tondo'));
    assert.equal(names['1380600000'].length, 897);
    assert.ok(!seen.has('1303901906') && !seen.has('1303901907')); // a cemetery and a mall
    assert.deepEqual(names['1705321000'], [['1705321004', 'Pag-Asa']]); // Kalayaan
    const old = Object.values(names).flat().filter((row) => row.length > 2);
    assert.equal(old.length, 1618);
    assert.ok(old.every(([, name, before]) => before && before !== name));
  });

  test('every well-known area lies in the town or province that the search shows', () => {
    const { areas } = json('data/ph/areas.json');
    for (const { name, also, town, province, box: [west, south, east, north], osm } of areas) {
      assert.ok(Array.isArray(also) && /^(node|way|relation)\/\d+$/.test(osm), name);
      const middle = [(west + east) / 2, (south + north) / 2];
      const files = townsAround(middle, towns).map(({ code }) => townFile(code));
      const code = barangayAt(middle, files);
      const found = files.find(({ barangays }) => barangays.some((one) => one.code === code));
      if (town) assert.equal(found?.code, town, name);
      else assert.equal(found?.province, province, name);
      assert.ok(east - west < 0.4 && north - south < 0.4, name);
    }
    const names = areas.flatMap(({ name, also }) => [name, ...also]);
    for (const name of ['BGC', 'Bonifacio Global City', 'Boracay', 'Cubao', 'Diliman', 'Nuvali', 'Ortigas', 'Sampaloc', 'Siargao', 'Tondo']) assert.ok(names.includes(name), name);
  });

  test('the files of the towns carry nothing that the page does not read', () => {
    for (const code of ['1380600000', '0730600000', '0405636000']) {
      const { barangays, shapes, ...town } = townFile(code);
      assert.deepEqual(Object.keys(town), ['code', 'name', 'province']);
      for (const one of barangays) assert.deepEqual(Object.keys(one), ['code', 'name', 'center']);
      assert.ok(shapes.features.length);
    }
  });

  // The estimate, and where mobile internet works

  test('one grid for each network and one for the land, all in the frame of the speed tests', () => {
    assert.deepEqual(frame.networks.map(({ id }) => id), ['dito', 'globe', 'smart']); // by the alphabet
    for (const one of [...grids, grid('land'), works.bytes]) assert.equal(one.length, frame.width * frame.height);
    for (const key of ['world', 'left', 'top', 'width', 'height']) assert.equal(works.about[key], frame[key], key);
    assert.equal(frame.world, 2 ** 16); // the squares of web maps at zoom level 16, in which Ookla publishes
  });

  test('"many before 2020" stands only at networks whose masts are that old', () => {
    assert.deepEqual(frame.networks.map(({ id, before2020 }) => [id, before2020 > 0.25]), [['dito', false], ['globe', true], ['smart', true]]);
  });

  // Places in all parts of the country: their barangay, the levels of DITO, Globe and Smart, and what each says about its 5G there.
  const KNOWN = [
    ['Sambag I, Cebu City', 10.30086, 123.89176, '0730600064', [1, 2, 2], ['here', 'town', 'town']],
    ['La Huerta, Parañaque', 14.49972, 120.99231, '1381000003', [2, 2, 2], ['other', 'share', 'share']],
    ['Iloilo City', 10.7202, 122.5621, '0631000084', [0, 2, 2], [null, 'town', 'town']],
    ['Basco, Batanes', 20.4487, 121.9702, '0200901006', [0, 0, 0], [null, null, null]], // no antenna in the records, but people tested
    ['Tagbilaran', 9.6476, 123.8553, '0701242011', [0, 2, 2], [null, 'town', 'province']],
    ['General Luna, Siargao', 9.785, 126.156, '1606710010', [0, 2, 1], [null, null, 'town']],
    ['Cotabato City', 7.2236, 124.2464, '1908703016', [0, 1, 1], ['town', null, null]],
    ['Bongao, Tawi-Tawi', 5.0292, 119.7731, '1907002050', [0, 0, 0], [null, null, null]],
  ];

  test('known places have their barangay, their signal, a speed of their own and the right word about 5G', () => {
    const facts = json('data/ph/5g/facts.json');
    for (const [name, lat, lon, code, levels, said] of KNOWN) {
      const files = townsAround([lon, lat], towns).map((town) => townFile(town.code));
      assert.equal(barangayAt([lon, lat], files), code, name);
      const { code: townCode, province } = files.find(({ barangays }) => barangays.some((one) => one.code === code));
      assert.deepEqual(at(lat, lon), { levels, works: HERE }, name);
      for (const set of ['mobile', 'home']) {
        const { own, town } = placeSpeed(json(`data/ookla/${set}/ph/town/${townCode}.json`), code);
        assert.ok(own.phones >= 5 && own.tests >= own.phones && own.down > 1 && own.down < 1000 && town.tests >= own.tests, `${name} ${set}`);
      }
      const { rows: words } = factsAt(facts, { kind: 'barangay', code, townCode, province }, NETWORKS.map((id) => ({ id })));
      assert.deepEqual(words.map((row) => row.said?.scope ?? null), said, name);
    }
  });

  test('the signal at difficult places', () => {
    assert.deepEqual(at(17.05, 122.05), { levels: [0, 0, 0], works: 0 }); // the Sierra Madre
    assert.deepEqual(at(8.5, 120), { levels: [0, 0, 0], works: 0 }); // the Sulu Sea
    assert.equal(at(18.37497, 121.43575).works, NEARBY); // Santa Rosa, Abulug: somebody tested up to 2 km away
    assert.equal(signalAt({ frame, grids, works: null }, 123.89176, 10.30086).works, null); // that is not "nobody tested"
    assert.equal(worksAt(works, 16.37, 48.2), null); // Vienna is not in the file, so we do not know if somebody tested there
    // Here a mast used to stand in the empty middle between antennas 20 km apart.
    assert.equal(at(10.585, 119.425).levels[2], 0);
    assert.equal(at(8.536, 124.857).levels[1], 0);
  });

  // Speeds

  test('everything of Ookla lies in its own folder, with the licence and the credit', () => {
    const others = readdirSync(join(root, 'data/ph'), { recursive: true, withFileTypes: true }).filter((one) => one.isFile() && !one.parentPath.endsWith('/town'));
    assert.ok(others.length > 8);
    for (const { parentPath, name } of others.filter(({ name }) => name.endsWith('.json'))) assert.doesNotMatch(readFileSync(join(parentPath, name), 'utf8'), /ookla|speedtest/i, name);
    for (const [folder, about] of [['data/ookla', 'data/ookla/mobile/about.json'], ['data/ookla', 'data/ookla/home/about.json'], ['data/ookla/works', 'data/ookla/works/works.json']]) {
      const { licence, credit } = json(about);
      assert.equal(licence, 'CC BY-NC-SA 4.0');
      const text = read(`${folder}/LICENSE.txt`).toString();
      assert.ok(text.includes(credit) && text.includes('do not use it to make money'), folder);
    }
    const ours = read('data/ph/LICENSE.txt').toString();
    for (const part of ['public domain', 'What people and phones reported', 'still needs', 'CC BY 3.0 IGO', 'James Faeldon', 'RTR-Netztest', 'OpenStreetMap contributors', 'not ours to license']) assert.ok(ours.includes(part), part);
  });

  test('both sets of speeds have a file for every place they name', () => {
    for (const set of ['mobile', 'home']) {
      const { squares } = json(`data/ookla/${set}/about.json`);
      for (const name of squares) assert.ok(existsSync(join(root, squaresFile(name, set))), `${set} ${name}`);
      assert.equal(readdirSync(join(root, `data/ookla/${set}/squares`)).length, squares.length);
    }
    const towns = new Set(readdirSync(join(root, 'data/ph/town')));
    assert.equal(towns.size, json('data/ph/towns.json').towns.length);
    for (const set of ['mobile', 'home']) assert.deepEqual(readdirSync(join(root, `data/ookla/${set}/ph/town`)).filter((name) => !towns.has(name)), []);
  });

  test('no speed from fewer than 5 phones: not of a town, a barangay, the nearest place, or a square', () => {
    let count = 0;
    const check = (file, speeds) => {
      const wrong = speeds.filter(([down, up, delay, tests, phones, ...more]) => !(phones >= 5 && tests >= phones && down > 0 && up >= 0 && delay >= 0) || more.length);
      assert.deepEqual(wrong, [], file);
      count += speeds.length;
    };
    for (const set of ['mobile', 'home']) {
      for (const name of readdirSync(join(root, `data/ookla/${set}/ph/town`))) {
        const { licence, town, barangays, near, ...more } = json(`data/ookla/${set}/ph/town/${name}`);
        assert.deepEqual(more, {});
        check(`${set} ${name}`, [...town ? [town] : [], ...Object.values(barangays), ...Object.values(near).map(({ speed }) => speed)]);
      }
      for (const file of [`${set}/far/ph.json`, ...readdirSync(join(root, `data/ookla/${set}/squares`)).map((name) => `${set}/squares/${name}`)]) check(file, Object.values(json(`data/ookla/${file}`).squares));
    }
    assert.ok(count > 190_000, `${count}`);
  });

  test('from far away the map draws squares of about 10 km, and none of the bigger ones that are also in the file', () => {
    for (const set of ['mobile', 'home']) {
      const file = json(`data/ookla/${set}/far/ph.json`);
      const keys = squareFeatures(file, set, FAR).map(({ properties }) => properties.key);
      const all = Object.keys(file.squares).filter((key) => key.length === FAR);
      assert.ok(all.length > 1000 && all.every((key) => keys.includes(key)));
      assert.ok(keys.every((key) => key.length === FAR));
      assert.notEqual(Object.keys(file.squares)[0].length, FAR); // so nobody may take the size from the first one
      const [west, , east] = squareBox(all[0]);
      assert.ok(Math.abs((east - west) * 111.3 - 9.8) < 0.1);
    }
  });

  // 5G and home internet

  test('5G: every fact is about a real place, with its month and a link, and a phone test tells only barangay, network and month', () => {
    const facts = json('data/ph/5g/facts.json');
    const known = new Map(rows.map(([code]) => [code, null]));
    const inTown = (town, code) => {
      if (!known.get(town)) known.set(town, new Set(townFile(town).barangays.map((one) => one.code)));
      return known.get(town).has(code);
    };
    const month = /^20\d\d-(0[1-9]|1[0-2])$/;
    assert.deepEqual(Object.keys(facts.tests).sort(), ['credit', 'licence', 'licenceUrl', 'towns', 'until', 'url']);
    for (const [town, places] of Object.entries(facts.tests.towns)) {
      for (const [code, networks] of Object.entries(places)) {
        assert.ok(inTown(town, code), code);
        for (const [network, when] of Object.entries(networks)) assert.ok([...NETWORKS, 'unknown'].includes(network) && month.test(when), `${network} ${when}`);
      }
    }
    for (const { id, network, url, month: when, towns: named, provinces: around, barangays = [] } of facts.sources) {
      assert.ok(NETWORKS.includes(network) && month.test(when), id);
      assert.match(url, /^https:/);
      assert.ok(around.length && around.every((name) => provinces.includes(name)) && named.every((code) => known.has(code)), id);
      const all = new Set(barangays);
      for (const town of named) for (const code of all) if (inTown(town, code)) all.delete(code);
      assert.deepEqual([...all], [], id);
    }
  });

  test('5G: nothing comes from the websites that do not let us, and no streets were copied', () => {
    const facts = json('data/ph/5g/facts.json');
    assert.doesNotMatch(JSON.stringify(facts.sources), /smart\.com\.ph|globe\.com\.ph/);
    assert.doesNotMatch(JSON.stringify(facts), /\b(St|Rd|Ave|Brgy|Street|Road)\b/);
  });

  test('home internet companies: only in towns and provinces that exist', () => {
    const known = new Set([...towns.values()].map(({ name, province }) => `${province}/${name}`));
    for (const { name, towns: served = {}, parts = [], area = '' } of json('networks/home/ph.json').providers) {
      for (const [province, list] of Object.entries(served)) for (const town of list) assert.ok(known.has(`${province}/${town}`), `${name}: ${town}, ${province}`);
      for (const one of parts) assert.ok(provinces.includes(one) && area.includes(one), `${name}: ${one}`);
    }
  });

  // The sentences of the README and of the pages about this data

  test('the README and the page about the method speak of the data that is here', () => {
    const readme = String(read('README.md'));
    const [town, code] = ['0730600000', '0730600064']; // the example of the README. What its picture shows stands in words behind it, so a picture that is too old fails here
    const { name, center: [lon, lat] } = townFile(town).barangays.find((one) => one.code === code);
    assert.ok(readme.includes(`${name}, a barangay in Cebu City`));
    assert.deepEqual(at(lat, lon).levels, [1, 2, 2]); // "DITO: a mast was recorded near here. Globe and Smart: good signal likely"
    const { own } = placeSpeed(json(`data/ookla/mobile/ph/town/${town}.json`), code);
    assert.ok(readme.includes(`${own.down} Mbps, in ${own.tests.toLocaleString('en')} tests`), JSON.stringify(own));
    const { tests, sources } = json('data/ph/5g/facts.json');
    assert.deepEqual(tests.towns[town][code], { globe: '2022-09', smart: '2022-09' });
    assert.ok(sources.find(({ network, kind }) => network === 'dito' && kind === 'list').barangays.includes(code));

    const month = (text) => new Date(text).toLocaleDateString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const { months } = json('data/ookla/mobile/about.json');
    const method = JSON.stringify(json('site/i18n/en.json').method);
    for (const words of [months, `Until ${month(frame.until)}`, `between ${month(works.about.from)} and ${month(works.about.to)}`]) assert.ok(method.includes(words), words);
    for (const words of [months, `until ${month(frame.until)}`]) assert.ok(readme.includes(words), words);
  });

  // The downloads

  test('the downloads say what the page says, and pass the check', { skip: !existsSync(join(root, 'build/ph/estimate.ndjson')) && 'needs the files that tools/estimate.js leaves in build/' }, () => {
    const out = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
    try {
      assert.deepEqual(makeRelease({ data: join(root, 'data'), build: join(root, 'build'), out, only: ['estimate'] }), []);
      const lines = (file) => readFileSync(join(out, file), 'utf8').trim().split('\n').slice(1);
      const barangays = new Set(lines('estimate/barangays.csv'));
      assert.equal(barangays.size, 42010 * NETWORKS.length);
      for (const [name, , , code] of KNOWN) {
        const [lon, lat] = townFile(townCodes(code).find((town) => towns.has(town))).barangays.find((one) => one.code === code).center;
        at(lat, lon).levels.forEach((level, n) => {
          const word = level && NETWORKS[n] === 'dito' ? 'mast' : ['unknown', '4g', 'good'][level]; // too few phones recorded DITO to say more
          assert.ok(barangays.has(`ph:${code},${NETWORKS[n]},${word}`), `${name}: ${NETWORKS[n]} ${word}`);
        });
      }
    } finally {
      rmSync(out, { recursive: true });
    }
  });
});
