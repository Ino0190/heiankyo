import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { fromLegacy } from '../src/core/inherit.js';

function save(fields) {
  const originals = new Map(Object.entries(fields).map(([k, v]) =>
    ['heian-' + k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return { getItem: key => originals.get(key) ?? null };
}

test('copy related progress together and convert old distance and heading units', () => {
  const s = save({
    date: {day: 64, hour: 9, cal: 2}, quest: {sm_k1: 1}, bag: {items: {'鮎': 3}},
    resume: {mode: 'walk', x: 800, z: 35000, deg: 90}, robot: 'maru-a',
    ach: {c: {walk: 12000}, got: {tour: 54}}, yado: {at: {rajo: {x: 0, z: 45300, r: 200}}},
    'known-places': {toji: 'visit', saiji: 'hear'},
    notebook: {items: [{text: '一', day: 53, pin: true}, {text: '二', char: 'inumaru', day: 54}]},
    chores: {picked: ['a>b|鮎'], carry: 'a>b|鮎'}, trail: {on: 1, cells: ['10,24']},
  });
  const out = fromLegacy(s);
  const get = k => JSON.parse(out['heian2-' + k]);
  assert.deepEqual(get('quest'), {sm_k1: 1});
  assert.deepEqual(get('bag'), {'鮎': 3});
  assert.equal(get('clock').day, 64);
  assert.deepEqual(get('tsuzuki'), {x: 80, z: 3500, yaw: 1.5 * Math.PI});
  assert.equal(get('sugata').kind, 'mari');
  assert.equal(get('jisseki').c.walk, 1200);
  assert.deepEqual(get('yado').at.rajo, {x: 0, z: 4530, r: 20});
  assert.deepEqual(get('found'), ['toji']);
  assert.deepEqual(get('heard-places'), ['saiji']);
  assert.equal(get('notes')[0].id, 'inumaru');
  assert.equal(get('notes')[1].pin, true);
  assert.equal(get('tsukai').carry, 'a>b|鮎');
  assert.deepEqual(get('ato').cells, ['10,24']);
});

test('convert dates from the 360-day calendar consistently for notes and photos', () => {
  const {days} = JSON.parse(gunzipSync(readFileSync(new URL('../data/calendar.json.gz', import.meta.url))));
  const input = save({date: {day: 61, hour: 7}, notebook: {items: [{day: 61, text: '三月'}]},
    diary: {days: {61: {visits: ['toji']}}}, 'diary-photos': [{day: 61, url: 'data:image/jpeg;base64,YQ=='}]});
  const out = fromLegacy(input, days);
  const d = JSON.parse(out['heian2-clock']).day;
  assert.deepEqual(days[d - 1].slice(0, 4), [900, 3, 0, 1]);
  assert.equal(JSON.parse(out['heian2-notes'])[0].d, d);
  assert.equal(JSON.parse(out['heian2-old-pictures'])[0].d, d);
  assert.deepEqual(JSON.parse(out['heian2-old-diary'])[d].visits, ['toji']);
});
