// 共通の小道具。three.js はここからだけ読み込む
import * as THREE from '../../vendor/three.module.min.js';
export { THREE };

export const { sin, cos, PI, abs, min, max, floor, hypot, round } = Math;
/* data/ のファイルを読む。公開用（tools/pack.py が作る、<html data-packs>）では、区画ごとのファイルが
   960m四方ごとの束（data/p_*.bin・far.bin）にまとめてあり、data/packs.json の [束, 始まり, 長さ] で切り出す。
   手元の版は束が無く、1つずつ読む。束は最近使った16個まで覚えておく */
let packs = null;
const held = new Map(),
  ready = document.documentElement.hasAttribute('data-packs')
    ? fetch('data/packs.json')
        .then((r) => r.json())
        .then((j) => (packs = j))
    : Promise.resolve();
// 読めなかったら、間をあけて3回まで読み直す（電波が切れた時に、建物が抜けたままにならないように）
async function get(url) {
  for (let i = 0; ; i++)
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(url + ' ' + r.status);
      return await r.arrayBuffer();
    } catch (e) {
      if (i === 3) throw e;
      await new Promise((ok) => setTimeout(ok, 600 * 3 ** i));
    }
}
export async function bytes(name) {
  await ready;
  const p = packs?.[name];
  if (!p) return get('data/' + name);
  const [file, o, n] = p;
  let h = held.get(file);
  if (h) held.delete(file);
  else {
    h = get('data/' + file);
    h.catch(() => held.delete(file)); // 読めなかった物は覚えておかない。次に要る時に、もう一度読む
  }
  held.set(file, h);
  if (held.size > 16) held.delete(held.keys().next().value);
  return (await h).slice(o, o + n);
}
// data/ の gzip を読む
export const gunzip = async (name) =>
  new Uint8Array(await new Response(new Blob([await bytes(name)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
export const image = async (name) =>
  createImageBitmap(await (await fetch('data/' + name)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
export const $ = (id) => document.getElementById(id);
export const clamp = (v, a, b) => min(b, max(a, v)),
  lerp = (a, b, t) => a + (b - a) * t;
export const hash = (a, b = 0, c = 0) => {
  const s = sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - floor(s);
};
export const col = (h) => new THREE.Color(h);
