import { markPalaceParts, raiseTile } from './floor-tile.js';
import { finishArchitecture } from './architectural-finishes.js';
import { finishTemple } from './temple-finishes.js';
import { dressTile } from './estate-fronts.js';
import { stripGranaryCarts } from './freight-locations.js';
// タイル1枚を読んで、GPU に渡せる配列にほどく。形式は tools/bake.py の pack() と対
export async function decodeTile(buf) {
  const b = new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const head = new Uint32Array(b.buffer, 0, 4),
    nv = head[0],
    ni = head[1],
    nr = head[2],
    ranges = new Uint32Array(b.buffer, 16, nr).slice();
  let o = 16 + nr * 4;
  const pos = new Int16Array(nv * 4),
    nor = new Int8Array(nv * 4),
    color = new Uint8Array(nv * 4),
    idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  for (let k = 0; k < 4; k++)
    for (let i = 0, v = 0, lo = o + nv * 2 * k, hi = lo + nv; i < nv; i++) {
      v = ((v + (b[lo + i] | (b[hi + i] << 8))) << 16) >> 16;
      pos[i * 4 + k] = v;
    }
  o += nv * 8;
  for (let k = 0; k < 7; k++, o += nv) {
    const a = k < 4 ? nor : color,
      j = k < 4 ? k : k - 4;
    for (let i = 0, v = 0; i < nv; i++) {
      v = (v + b[o + i]) & 255;
      a[i * 4 + j] = v;
    }
  }
  for (let i = 0, v = 0; i < ni; i++) {
    const z = b[o + i] | (b[o + ni + i] << 8) | (b[o + ni * 2 + i] << 16);
    v += (z >>> 1) ^ -(z & 1);
    idx[i] = v;
  }
  return {pos,nor,color,idx,ranges};
}
onmessage = async ({ data: { id, name, buf, origin, replaceCarts } }) => {
  const data=await decodeTile(buf);
  if(replaceCarts) stripGranaryCarts(name,origin,data);
  markPalaceParts(name, data);
  finishArchitecture(origin[3], data, origin);
  dressTile(name, origin, data);
  raiseTile(name,origin,data);
  finishTemple(name,origin,data);
  delete data.palaceOwners;
  const parts = rows(data.pos, data.idx, data.ranges.length ? data.ranges : [0, data.idx.length]);
  postMessage({ id, name, ...data, parts }, [data.pos.buffer, data.nor.buffer, data.color.buffer, data.idx.buffer, data.ranges.buffer, parts.buffer]);
};
// 三角形を、南北に並べ替える。目や影の外になった分を、まとめて描かずに済ませるため（world/tiles.js の trim）。形は変わらない
// 返すのは、並べた順の区切りごとに [始まり, 数, いちばん小さい x・y・z, いちばん大きい x・y・z]（番地の数。位置は pos の単位）
const N = 16;
function rows(pos, idx, ranges) {
  const out = [];
  let lo = 32767,
    hi = -32768;
  for (let i = 2; i < pos.length; i += 4) (lo = Math.min(lo, pos[i])), (hi = Math.max(hi, pos[i]));
  const n = ranges.length > 2 ? 4 : N, // 遠い区画は、はじめから16のマスに分かれている
    copy = idx.slice();
  for (let r = 0; r < ranges.length; r += 2) {
    const [st, len] = [ranges[r], ranges[r + 1]],
      at = new Uint8Array(len / 3),
      cnt = new Uint32Array(n);
    if (n === 4) {
      (lo = 32767), (hi = -32768);
      for (let i = st; i < st + len; i++) (lo = Math.min(lo, pos[copy[i] * 4 + 2])), (hi = Math.max(hi, pos[copy[i] * 4 + 2]));
    }
    const w = (hi - lo + 1) * 3;
    for (let t = 0; t < at.length; t++) {
      const i = st + t * 3;
      cnt[(at[t] = Math.floor(((pos[copy[i] * 4 + 2] + pos[copy[i + 1] * 4 + 2] + pos[copy[i + 2] * 4 + 2] - lo * 3) / w) * n))]++;
    }
    const to = new Uint32Array(n),
      box = Array.from({ length: n }, () => [32767, 32767, 32767, -32768, -32768, -32768]);
    for (let k = 1; k < n; k++) to[k] = to[k - 1] + cnt[k - 1];
    for (let k = 0; k < n; k++) out.push(st + to[k] * 3, cnt[k] * 3, 0, 0, 0, 0, 0, 0);
    for (let t = 0; t < at.length; t++) {
      const k = at[t],
        j = st + to[k]++ * 3,
        B = box[k];
      for (let c = 0; c < 3; c++) {
        const v = (idx[j + c] = copy[st + t * 3 + c]);
        for (let e = 0; e < 3; e++) (B[e] = Math.min(B[e], pos[v * 4 + e])), (B[e + 3] = Math.max(B[e + 3], pos[v * 4 + e]));
      }
    }
    for (let k = 0; k < n; k++) for (let e = 0; e < 6; e++) out[out.length - (n - k) * 8 + 2 + e] = box[k][e];
  }
  return new Int32Array(out);
}
