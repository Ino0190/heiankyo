// 共通の小道具。three.js はここからだけ読み込む
import * as THREE from '../vendor/three.module.min.js';
export { THREE };

export const { sin, cos, PI, abs, min, max, floor, hypot, round } = Math;
// data/ の gzip を読む
export const gunzip = async (name) =>
  new Uint8Array(await new Response((await fetch('data/' + name)).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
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
