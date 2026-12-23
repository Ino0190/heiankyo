// タイル1枚を読んで、GPU に渡せる配列にほどく。形式は tools/bake.py の pack() と対
onmessage = async ({ data: { name, buf } }) => {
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
  postMessage({ name, pos, nor, color, idx, ranges }, [pos.buffer, nor.buffer, color.buffer, idx.buffer]);
};
