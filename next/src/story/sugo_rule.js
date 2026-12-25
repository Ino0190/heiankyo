/* 盤双六の決まり。石は白0・黒1が15ずつ。点は0〜23、-1＝切られて振り出し、24＝下ろした。白は0→23、黒は23→0へ進む。
   決まりと打ち手の考え方は、今の版の heianSugo… のまま。画面と形は sugo.js */
const START = [[0, 2], [11, 5], [16, 3], [18, 5]],
  END = [[18, 3], [19, 3], [20, 3], [21, 2], [22, 2], [23, 1], [14, 1]]; // 終いの所から
const lay = (W) => [0, 1].flatMap((c) => W.flatMap(([p, n]) => Array.from({ length: n }, () => ({ c, pt: c ? 23 - p : p }))));
export const fresh = (short) => ({ stones: lay(short ? END : START), win: null, last: null, moves: 0, first: 0 });
export const die = () => 1 + Math.floor(Math.random() * 6);
export const home = (c, p) => (c ? p >= 0 && p <= 5 : p >= 18 && p <= 23);
export const count = (G, c, p) => G.stones.reduce((n, s) => n + (s.c === c && s.pt === p), 0);
const pip = (G, c) => G.stones.reduce((n, s) => n + (s.c !== c || s.pt === 24 ? 0 : s.pt < 0 ? 25 : c ? s.pt + 1 : 24 - s.pt), 0),
  clone = (G) => ({ ...G, stones: G.stones.map((s) => ({ ...s })) });
// 賽の目 d で動かせる手 { k＝石の番号, from, to, hit }
export function moves(G, c, d) {
  const o = 1 - c,
    ok = (to) => count(G, o, to) < 2,
    out = [],
    put = (k, from, to) => out.push({ k, from, to, hit: count(G, o, to) === 1, d }),
    bar = G.stones.findIndex((s) => s.c === c && s.pt === -1);
  if (bar >= 0) {
    const to = c ? 24 - d : d - 1;
    if (ok(to)) put(bar, -1, to);
    return out;
  }
  const all = G.stones.every((s) => s.c !== c || s.pt === 24 || home(c, s.pt)),
    seen = new Set();
  G.stones.forEach((s, k) => {
    if (s.c !== c || s.pt < 0 || s.pt === 24 || seen.has(s.pt)) return;
    seen.add(s.pt);
    const to = s.pt + (c ? -d : d);
    if (to >= 0 && to <= 23) return ok(to) && put(k, s.pt, to);
    if (!all) return;
    const farther = G.stones.some((q) => q.c === c && q.pt >= 0 && q.pt < 24 && (c ? q.pt > s.pt : q.pt < s.pt));
    if ((c ? to === -1 : to === 24) || !farther) out.push({ k, from: s.pt, to: 24, hit: false, d });
  });
  return out;
}
export function apply(G, m, c) {
  if (m.hit) {
    const v = G.stones.findIndex((s) => s.c === 1 - c && s.pt === m.to);
    if (v >= 0) (G.stones[v].pt = -1), (m.victim = v);
  }
  G.stones[m.k].pt = m.to;
}
// 町の人の手。使える賽を多く使い、切る・下ろす・石を重ねる手を好む
export function play(G, c, d1, d2) {
  let best = [],
    bs = -1e9,
    bn = -1;
  const score = (H, seq) => {
      let s = 0,
        run = 0,
        long = 0;
      for (const m of seq) s += (m.hit ? 3 : 0) + (m.to === 24 ? 4 : 0);
      for (let p = 0; p < 24; p++) {
        const n = count(H, c, p);
        if (n === 1 && !home(c, p)) s -= 0.8;
        else if (n >= 2) s += 0.3;
        run = n >= 2 ? run + 1 : 0;
        long = Math.max(long, run);
      }
      return s + (long >= 2 ? long * 0.45 : 0) + (long >= 6 ? 5 : 0) + (pip(G, c) - pip(H, c)) * 0.02 + Math.random() * 0.6;
    },
    see = (H, seq) => {
      const v = score(H, seq);
      if (seq.length > bn || (seq.length === bn && v > bs)) (bn = seq.length), (bs = v), (best = seq);
    },
    after = (H, m) => ((H = clone(H)), apply(H, { ...m }, c), H);
  for (const [a, b] of d1 === d2 ? [[d1, d2]] : [[d1, d2], [d2, d1]]) {
    const A = moves(G, c, a);
    if (!A.length) for (const m of moves(G, c, b)) see(after(G, m), [m]);
    for (const m of A) {
      const H = after(G, m),
        B = moves(H, c, b);
      if (!B.length) see(H, [m]);
      for (const q of B) see(after(H, q), [m, q]);
    }
  }
  const done = best.map((m) => ({ ...m }));
  for (const m of done) apply(G, m, c);
  G.moves += done.length;
  if (count(G, c, 24) === 15) G.win = c;
  return done;
}
