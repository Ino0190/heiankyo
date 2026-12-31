import { hypot, max, abs, sin, cos } from '../core/core.js';
import { U } from './air.js';
import * as audio from './audio.js';
import { quiet } from './sound.js';
import * as street from '../people/street.js';
/* 曲：歩いている時は「越天楽（平調・重ね吹き）」、空からの眺めでは「空の雅楽」。夜は、笛の聞こえる屋敷が5つある。琵琶弾き（people/street.js）のそばでは琵琶が聞こえ、ほかの曲は小さくなる
   譜面・音色・大きさは今の版のまま。楽器の音もその場で合成する（音のファイルは無い） */
const sw = audio.button({
  id: 'musicBtn',
  label: '曲',
  key: 'heian2-music',
  right: 174,
  icon: `<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5" fill="currentColor"/><circle cx="16.5" cy="16" r="2.5" fill="currentColor"/><path class="off" d="M3 3l18 18"/>`,
});
const LEVEL = { walk: 0.34, sky: 0.42 },
  rnd = Math.random;
let C = null, // AudioContext
  M = null; // つないだ部品
const count = {}; // 検査用
const tally = (k) => (count[k] = (count[k] || 0) + 1);
const gain = (v, to) => {
  const g = C.createGain();
  g.gain.value = v;
  if (to) g.connect(to);
  return g;
};
const filter = (type, f, q, to) => {
  const b = C.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  if (q) b.Q.value = q;
  b.connect(to);
  return b;
};
const osc = (type, at, stop, to) => {
  const o = C.createOscillator();
  if (typeof type === 'string') o.type = type;
  else o.setPeriodicWave(type);
  o.connect(to);
  o.start(at);
  o.stop(stop);
  return o;
};
// 大きさの折れ線 [時刻, 値, 形]。形：1＝まっすぐ、2＝等比、なし＝その時刻に置く
const line = (p, list) => {
  for (const [t, v, how] of list) how === 2 ? p.exponentialRampToValueAtTime(v, t) : how ? p.linearRampToValueAtTime(v, t) : p.setValueAtTime(v, t);
};

// ── 楽器（笙・篳篥・龍笛・太鼓・鞨鼓・鉦鼓）。空の雅楽と、歩く時の伴奏が使う ──
const S = 0.36;
const HZ = { E4: 329.63, 'F#4': 369.99, A4: 440, B4: 493.88, 'C#5': 554.37, D5: 587.33, E5: 659.25, 'F#5': 739.99, 'G#5': 830.61, A5: 880, B5: 987.77, 'C#6': 1108.73, D6: 1174.66, E6: 1318.51, 'F#6': 1479.98 };
const AITAKE = {
  乞: ['A4', 'E5', 'A5', 'B5', 'E6', 'F#6'],
  一: ['B4', 'D5', 'E5', 'A5', 'B5', 'F#6'],
  工: ['C#5', 'D5', 'E5', 'G#5', 'A5', 'B5'],
  凢: ['D5', 'E5', 'A5', 'B5', 'E6', 'F#6'],
  乙: ['E5', 'A5', 'B5', 'D6', 'E6', 'F#6'],
};
function band(to) {
  const wave = (h) => C.createPeriodicWave(new Float32Array(h.length + 1), new Float32Array([0, ...h])),
    W = { sho: wave([1, 0.45, 0.3, 0.18, 0.1, 0.06]), hichi: wave([1, 0.95, 0.8, 0.7, 0.55, 0.5, 0.38, 0.32, 0.24, 0.2, 0.15, 0.12, 0.09, 0.07]), ryu: wave([1, 0.22, 0.1, 0.05, 0.02]) },
    mix = gain(1, to),
    rev = C.createConvolver(),
    sr = C.sampleRate,
    n = Math.round(sr * 2.6),
    ir = C.createBuffer(2, n, sr),
    nb = C.createBuffer(1, sr, sr),
    nd = nb.getChannelData(0);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (rnd() * 2 - 1) * Math.exp((-i / sr) * 2.6) * (1 - Math.exp((-i / sr) * 60));
  }
  for (let i = 0; i < sr; i++) nd[i] = rnd() * 2 - 1;
  rev.buffer = ir;
  mix.connect(rev);
  rev.connect(gain(0.5, to));
  const pan = (v) => {
      const p = C.createStereoPanner();
      p.pan.value = v;
      p.connect(mix);
      return p;
    },
    P = { shoL: pan(-0.55), shoR: pan(0.55), hichi: pan(-0.18), ryu: pan(0.2), drum: pan(0), kakko: pan(-0.3), shoko: pan(0.3) },
    reed = filter('lowpass', 3600, 0, P.hichi);
  const noise = (at, dur, dest) => {
    const s = C.createBufferSource();
    s.buffer = nb;
    s.loop = true;
    s.connect(dest);
    s.start(at, rnd() * 0.9);
    s.stop(at + dur);
  };
  const vib = (o, at, from, to2, rate, depth, end) => {
    const g = gain(0, o.frequency);
    line(g.gain, [[at, 0], [at + from, 0], [at + to2, depth, 1]]);
    osc('sine', at, end, g).frequency.value = rate;
  };
  const decay = (p, at, v, tc, attack = 0) => {
    if (attack) line(p, [[at, 0], [at + attack, v, 1]]);
    else p.setValueAtTime(v, at);
    p.setTargetAtTime(0, at + attack, tc);
  };
  return {
    sho(at, dur, name) {
      const lv = 0.028 * S;
      AITAKE[name].forEach((note, m) => {
        for (const [dest, cents] of [[P.shoL, m - 3], [P.shoR, 3 - m]]) {
          const g = gain(0, dest);
          osc(W.sho, at, at + dur + 0.05, g).frequency.value = HZ[note] * 2 ** (cents / 1200);
          line(g.gain, [[at, 0], [at + 0.6, 0.4 * lv, 1], [at + max(0.7, dur - 0.6), lv, 1], [at + dur, 0, 1]]);
        }
      });
    },
    hichi(at, dur, note) {
      const f = HZ[note],
        d = dur + 0.08,
        lv = 0.3 * S,
        g = gain(0, reed),
        o = osc(W.hichi, at, at + d + 0.05, g);
      o.frequency.setValueAtTime(f / 1.12, at);
      o.frequency.setTargetAtTime(f, at, 0.11);
      vib(o, at, 0.6, 1.4, 5.2, f * 0.006, at + d + 0.05);
      line(g.gain, [[at, 0], [at + 0.12, 0.78 * lv, 1], [at + Math.min(1.2, d - 0.15), lv, 1], [at + d - 0.14, lv], [at + d, 0, 1]]);
    },
    ryu(at, dur, note) {
      const f = HZ[note],
        lv = 0.15 * S,
        g = gain(0, P.ryu),
        o = osc(W.ryu, at, at + dur + 0.05, g),
        breath = gain(0, P.ryu),
        swell = (v) => [[at, 0], [at + 0.06, v, 1], [at + max(0.07, dur - 0.12), v], [at + dur, 0, 1]];
      line(o.frequency, [[at, f * 1.122], [at + 0.07, f * 1.03]]);
      o.frequency.setTargetAtTime(f, at + 0.07, 0.06);
      vib(o, at, 0.4, 1, 5.8, f * 0.008, at + dur + 0.05);
      line(g.gain, swell(lv));
      noise(at, dur + 0.05, filter('highpass', 2600, 0, breath));
      line(breath.gain, swell(lv * 0.35));
    },
    taiko(at, v) {
      for (const [k, stop, a, tc] of [[1, 2.4, 1, 0.5], [1.52, 1, 0.3, 0.2]]) {
        const g = gain(0, P.drum),
          o = osc('sine', at, at + stop, g);
        o.frequency.setValueAtTime(80 * k, at);
        o.frequency.setTargetAtTime(46 * k, at, 1 / 16);
        decay(g.gain, at, a * v * S, tc, 0.003);
      }
      const g = gain(0, P.drum);
      noise(at, 0.12, g);
      decay(g.gain, at, 0.3 * v * S, 1 / 70);
    },
    kakko(at, v) {
      const g = gain(0, P.kakko),
        n = gain(0, P.kakko);
      line(osc('sine', at, at + 0.16, g).frequency, [[at, 420], [at + 0.14, 300, 1]]);
      decay(g.gain, at, v * S, 0.025);
      noise(at, 0.05, n);
      decay(n.gain, at, 0.8 * v * S, 1 / 260);
    },
    shoko(at, v) {
      for (const [k, a, dk] of [[1, 1, 6], [2.76, 0.6, 9], [5.4, 0.35, 14], [8.93, 0.2, 20]]) {
        const g = gain(0, P.shoko);
        osc('sine', at, at + 1.2, g).frequency.value = 1250 * k;
        decay(g.gain, at, a * v * S, 1 / dk, 0.001);
      }
    },
  };
}
// だんだん速くなる鞨鼓。[始まり, 終わり]
const roll = (B, a, z) => {
  for (let t = a, gap = 0.3; t < z; t += gap, gap = max(0.045, gap * 0.82)) B.kakko(t, 0.1 + (0.12 * (t - a)) / (z - a));
};
const beat = (B, t) => (B.shoko(t, 0.05), B.shoko(t + 0.14, 0.03));

// ── 空の雅楽の譜面。sho＝[時刻, 和音]、hichi・ryu＝[時刻, 長さ, 音] ──
const SCORE = {
  intro: { len: 4.5, sho: [[0, '乞']], ryu: [[1.2, 1.4, 'B5'], [2.6, 0.6, 'A5'], [3.2, 0.8, 'B5'], [4, 0.5, 'C#6']], kakko: [[3, 4.4]] },
  A: {
    len: 23,
    sho: [[0, '一'], [3, '乞'], [6, '凢'], [9, '一'], [11, '工'], [13, '一'], [16, '凢'], [19, '工'], [22, '乞']],
    hichi: [[0, 2.5, 'B4'], [2.5, 1, 'A4'], [3.5, 1.5, 'B4'], [5, 1, 'C#5'], [6, 2.5, 'E5'], [8.5, 1, 'C#5'], [9.5, 1.5, 'B4'], [11, 1, 'A4'], [12, 1, 'F#4'], [13, 1.5, 'A4'], [14.5, 1.5, 'B4'], [16, 2, 'E5'], [18, 1, 'F#5'], [19, 1, 'E5'], [20, 1, 'C#5'], [21, 1, 'B4'], [22, 1, 'A4']],
    taiko: [0, 6, 16],
    shoko: [3, 11, 19],
    kakko: [[4.5, 5.9], [14.5, 15.9], [20.7, 21.9]],
  },
  B: {
    len: 23,
    sho: [[0, '凢'], [3, '一'], [6, '乞'], [9, '工'], [11, '一'], [13, '凢'], [16, '乞'], [19, '一'], [21, '工']],
    hichi: [[0, 2.5, 'E5'], [2.5, 1, 'D5'], [3.5, 1.5, 'C#5'], [5, 1, 'B4'], [6, 2.5, 'A4'], [8.5, 1, 'B4'], [9.5, 1.5, 'C#5'], [11, 1, 'E5'], [12, 1, 'F#5'], [13, 1.5, 'E5'], [14.5, 1.5, 'C#5'], [16, 2, 'B4'], [18, 1, 'A4'], [19, 1, 'F#4'], [20, 1, 'A4'], [21, 2, 'B4']],
    taiko: [0, 6, 16],
    shoko: [3, 11, 19],
    kakko: [[4.5, 5.9], [14.5, 15.9], [20.6, 21.9]],
  },
  C: {
    len: 12,
    sho: [[0, '一'], [2.5, '乞'], [6, '凢'], [9, '乞']],
    hichi: [[0, 2.5, 'A4'], [2.5, 3.5, 'E4']],
    alone: true, // 篳篥に龍笛を重ねない
    ryu: [[6.2, 1.6, 'B5'], [7.8, 0.7, 'A5'], [8.5, 1, 'B5'], [9.5, 0.6, 'C#6'], [10.1, 1.6, 'B5']],
    taiko: [0],
    shoko: [5],
    kakko: [[10.6, 11.9]],
  },
};
const CYCLE = ['A', 'B', 'C', 'B', 'A', 'C'];
function block(B, b, t0) {
  b.sho.forEach(([t, c], i) => B.sho(t0 + t, (b.sho[i + 1]?.[0] ?? b.len) - t + 0.6, c));
  for (const [t, d, n] of b.hichi || []) {
    B.hichi(t0 + t, d, n);
    if (!b.alone) B.ryu(t0 + t + 0.08, d, n.slice(0, -1) + (+n.slice(-1) + 1)); // 1オクターブ上
  }
  for (const [t, d, n] of b.ryu || []) B.ryu(t0 + t, d, n);
  for (const t of b.taiko || []) {
    if (t0 + t - 0.9 > C.currentTime) B.taiko(t0 + t - 0.9, 0.15);
    B.taiko(t0 + t, 0.42);
  }
  for (const t of b.shoko || []) beat(B, t0 + t);
  for (const [a, z] of b.kakko || []) roll(B, t0 + a, t0 + z);
}

// ── 歩く時の越天楽。8秒に1音 ──
const NOTES = [329.63, 369.99, 440, 493.88, 554.37],
  PHRASE = [3, 2, 3, 2, 1, 0, 1, 2, 4, 3, 2, 3, 2, 1, 1, 0],
  CHORDS = ['乞', '乙', '凢', '一'],
  STEP = 8;
function hichiriki(f, at, d) {
  const g = gain(0, M.walk),
    o = osc('sawtooth', at, at + d + 0.1, filter('bandpass', 950, 1.1, g));
  line(o.frequency, [[at, f * 0.9], [at + 0.5, f * 0.9], [at + 1.05, f, 1]]);
  osc('sine', at, at + d + 0.1, gain(6, o.detune)).frequency.value = 5.1;
  line(g.gain, [[at, 1e-4], [at + 0.08, 0.11, 1], [at + 0.34, 0.1], [at + 0.5, 0.012, 1], [at + 0.72, 0.11, 1], [at + max(1.2, d - 1), 0.1], [at + d, 1e-4, 2]]);
}
function low(f, at, d) {
  const g = gain(0, M.walk);
  line(osc('triangle', at, at + d + 0.1, filter('lowpass', 720, 0, g)).frequency, [[at, f * 0.94], [at + 0.55, f, 1]]);
  line(g.gain, [[at, 1e-4], [at + 0.12, 0.026, 1], [at + max(0.7, d - 0.8), 0.022], [at + d, 1e-4, 2]]);
}
function ryuteki(f, at, d) {
  const g = gain(0, M.walk),
    o = osc('sine', at, at + d + 0.1, filter('lowpass', 2400, 0, g));
  line(o.frequency, [[at, f * 1.122], [at + 0.3, f, 2]]);
  line(o.detune, [[at, 0], [at + 2.2, 8, 1]]);
  line(g.gain, [[at, 1e-4], [at + 0.05, 0.055, 1], [at + 0.13, 0.008, 1], [at + 0.24, 0.07, 1], [at + max(0.6, d - 1.6), 0.062], [at + d, 1e-4, 2]]);
}
function suzu(at) {
  const g = gain(0, M.walk),
    f = filter('highpass', 2500, 0, g);
  line(g.gain, [[at, 1e-4], [at + 0.015, 0.02, 1], [at + 0.9, 1e-4, 2]]);
  for (const [hz, d] of [[3729, 0], [4435, 0.03], [3520, 0.07], [4699, 0.11]]) osc('sine', at + d, at + d + 0.9, f).frequency.value = hz;
}
function etenraku(i, at) {
  const f = NOTES[PHRASE[i % PHRASE.length]],
    B = M.B;
  hichiriki(f, at, 5.6);
  ryuteki(f * 2, at + 0.35, 5.2);
  low(f * 0.943874, at + 0.48, 5.04);
  B.sho(at, STEP + 0.8, CHORDS[i % 4]);
  if (at - 0.9 > C.currentTime) B.taiko(at - 0.9, 0.15);
  B.taiko(at, i % 4 ? 0.3 : 0.42);
  beat(B, at + STEP * 0.5);
  if (i % 3 === 2) roll(B, at + STEP * 0.62, at + STEP * 0.62 + 1.4);
  if (i % 8 === 2) suzu(at + 0.25);
  if (i % 8 === 6) suzu(at + 0.2);
}
// 笙の鳴り続ける和音
function drone(to) {
  const g = gain(0.78, to);
  const forever = (type, f, dest) => {
    const o = C.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.connect(dest);
    o.start();
    return o;
  };
  forever('sine', 1 / 9, gain(0.22, g.gain));
  [440, 659.25, 880, 987.77, 1318.51, 1479.98].forEach((f, i) => (forever('sawtooth', f, filter('lowpass', 2600, 0, gain(0.0045, g))).detune.value = [-3, 2, -2, 3, -4, 4][i]));
}

// ── 夜の屋敷の笛。塀から6mまでは普通の大きさ、26mで聞こえなくなる。[名前, 中心x, z, 半分の幅, 奥行き] ──
export const ESTATES = [
  ['冷然院', 727.2, 562.7, 127.2, 127.2],
  ['山吹殿', 1605.9, 935.4, 63.6, 63.6],
  ['六条河原院', 2072.5, 2757.5, 127.2, 127.2],
  ['亭子院', 993.8, 3908.2, 127.2, 63.6],
  ['朱雀院', -106, 1532, 127.2, 254.4],
].map(([name, x, z, hw, hd]) => ({ name, x, z, hw, hd, next: 0, i: 0 }));
const FUE = [659.25, 783.99, 880, 987.77, 1174.66],
  FUE_BEAT = 0.52,
  FUE_TUNE = [[0, 1.5], [1, 1], [2, 1], [3, 1.5], [2, 1], [1, 1], [0, 2], [-1, 1.5], [2, 1], [3, 1], [4, 1.5], [3, 1], [2, 1], [0, 2], [-1, 2.5]]; // -1＝休み
const side = (p, eye) => (2 / Math.PI) * Math.asin(((p.x - eye.x) * cos(eye.yaw) - (p.z - eye.z) * sin(eye.yaw)) / (hypot(p.x - eye.x, p.z - eye.z) || 1));
function flute(E, now, eye) {
  const d = hypot(max(0, abs(eye.x - E.x) - E.hw), max(0, abs(eye.z - E.z) - E.hd)),
    v = eye.walk && U.uNight.value > 0.6 && d < 26 ? (d <= 6 ? 1 : ((26 - d) / 20) ** 2) : 0;
  E.v = v;
  if (!v && !E.g) return;
  if (!E.g) {
    E.pan = C.createStereoPanner();
    E.pan.connect(M.master);
    E.g = gain(0, E.pan);
  }
  E.g.gain.setTargetAtTime(v * 1.1, now, 0.3);
  // 聞こえてくる向き（右が＋）
  E.pan.pan.setTargetAtTime(side(E, eye), now, 0.1);
  if (!v) return;
  if (E.next < now) E.next = now + 0.15;
  while (E.next < now + 1.2) {
    const [k, n] = FUE_TUNE[E.i++ % FUE_TUNE.length],
      at = E.next,
      len = n * FUE_BEAT * 0.82;
    if (k >= 0) {
      const g = gain(0, E.g);
      line(osc('sine', at, at + len + 0.05, filter('lowpass', 2000, 0, g)).frequency, [[at, FUE[k] * 1.08], [at + 0.12, FUE[k], 2]]);
      line(g.gain, [[at, 1e-4], [at + 0.03, 0.09, 1], [at + max(0.2, len - 0.5), 0.075], [at + len, 1e-4, 2]]);
      tally('笛');
    }
    E.next += n * FUE_BEAT;
  }
}

// ── 琵琶弾き。10mまでは普通の大きさ、40mで聞こえなくなる ──
const STRUM = [164.81, 246.94, 329.63, 440],
  BIWA_BEAT = 0.62,
  BIWA = [['S', 1.5], [3, 1], [2, 1], [3, 1], [2, 1], [1, 1], [0, 1], [1, 1], [2, 1], [4, 1.5], [3, 0.5], [2, 1], [3, 1], [2, 1], [1, 1], [1, 1], [0, 2], ['S', 1.5], [0, 0.5], [1, 0.5], [2, 1], [3, 1], [2, 0.5], [1, 0.5], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [3, 1], [2, 2], ['S', 1.5], [2, 1], [3, 1], [2, 1], [1, 1], [0, 1], [1, 1], [0, 3], ['R', 2]], // S＝かき鳴らす、R＝休み
  plucks = new Map();
// 弦をはじく音（弦の長さぶんの雑音を、ならしながら回す）
function pluck(f) {
  if (plucks.has(f)) return plucks.get(f);
  const sr = C.sampleRate,
    n = Math.round(sr * 0.9),
    P = max(2, Math.round(sr / f - 0.5)),
    ring = new Float32Array(P),
    b = C.createBuffer(1, n, sr),
    d = b.getChannelData(0),
    rho = Math.exp(Math.log(0.04) / (f * 0.55));
  let s = (Math.round(f * 100) * 2654435761) >>> 0,
    a = 0,
    c = 0,
    mean = 0;
  const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0), s / 2147483648 - 1);
  for (let i = 0; i < P; i++) ((a = a * 0.6 + r() * 0.4), (c = c * 0.6 + a * 0.4), (ring[i] = c), (mean += c));
  for (let i = 0; i < P; i++) ring[i] -= mean / P;
  for (let k = 0, i = 0; k < n; k++, i = (i + 1) % P) {
    const x = ring[i];
    d[k] = x;
    ring[i] = rho * 0.5 * (x + ring[(i + 1) % P]);
  }
  const w = Math.round(sr * 0.35);
  let e = 0;
  for (let k = 0; k < w; k++) e += d[k] * d[k];
  const g = 0.2 / Math.sqrt(e / w || 1e-9);
  for (let k = 0; k < n; k++) d[k] *= g;
  for (let k = 0; k < Math.round(sr * 0.06); k++) d[k] += 0.5 * sin((2 * Math.PI * 118 * k) / sr) * Math.exp(-k / sr / 0.018);
  const click = Math.round(sr * 0.006);
  for (let k = 0; k < click; k++) d[k] += 0.45 * r() * (1 - k / click);
  for (let k = 0; k < n; k++) d[k] = Math.tanh(d[k] * 1.4) / 1.4;
  plucks.set(f, b);
  return b;
}
const B = { next: 0, i: 0, v: 0 };
function biwa(now, eye) {
  const p = eye.walk && street.biwa(),
    d = p ? hypot(p.x - eye.x, p.z - eye.z) : 1e9,
    v = d < 40 ? (d <= 10 ? 1 : ((40 - d) / 30) ** 2) : 0;
  B.v = v;
  M.duck.gain.setTargetAtTime(1 - 0.7 * v, now, 0.6);
  if (!v && !B.g) return;
  if (!B.g) ((B.pan = C.createStereoPanner()), B.pan.connect(M.master), (B.g = gain(0, B.pan)));
  B.g.gain.setTargetAtTime(v * 1.5, now, 0.25);
  if (!v) return;
  B.pan.pan.setTargetAtTime(side(p, eye), now, 0.1);
  const hit = (f, at, g) => {
    const s = C.createBufferSource();
    s.buffer = pluck(f);
    s.connect(gain(Math.min(1, g * 4), B.g));
    s.start(max(at, now));
  };
  if (B.next < now) B.next = now + 0.1;
  while (B.next < now + 1.2) {
    const i = B.i++,
      at = B.next,
      [k, n] = BIWA[i % BIWA.length];
    if (k === 'S') {
      STRUM.forEach((f, j) => hit(f, at + j * 0.012, 0.055));
      [...STRUM].reverse().forEach((f, j) => hit(f, at + 0.15 + j * 0.012, 0.04));
      hit(STRUM[0], at + 0.5, 0.1);
      hit(STRUM[1], at + 0.5, 0.06);
    } else if (k !== 'R') {
      if (n >= 1.5 || i % 4 === 0) hit(NOTES[k], at - 0.1, 0.045);
      hit(NOTES[k], at, 0.11);
    }
    tally('琵琶');
    B.next += n * BIWA_BEAT;
  }
}

function build() {
  C = audio.ctx;
  M = { master: gain(0, audio.out), on: false, next: 0, i: 0, mode: '' };
  M.duck = gain(1, M.master); // 琵琶が聞こえる間は、ほかの曲を小さくする
  M.zone = gain(1, M.duck);
  M.walk = gain(0, M.zone);
  M.sky = gain(0, M.zone);
  M.B = band(M.walk);
  drone(M.walk);
}
// ── 鉄の童の笛（story/shigusa.js）。吹き続けると、笙・篳篥・鼓が順に加わる。曲と順番は今の版の HEIAN_FUE_SONGS のまま ──
const AIRS = [
  { beat: 0.75, mel: [[0, 2, 'B5'], [2, 1, 'A5'], [3, 1, 'B5'], [4, 2, 'C#6'], [6, 2, 'E6'], [8, 1, 'C#6'], [9, 1, 'B5'], [10, 2, 'A5'], [12, 1, 'F#5'], [13, 1, 'A5'], [14, 2, 'B5'], [16, 3, 'E6'], [19, 1, 'F#6'], [20, 2, 'E6'], [22, 1, 'C#6'], [23, 1, 'B5'], [24, 4, 'A5'], [28, 4, 'B5']], sho: '一乞凢一工凢乞一', taiko: [0, 16], shoko: [8, 24], kakko: [[13, 15.6], [29, 31.6]] },
  { beat: 0.45, mel: [[0, 1, 'E6'], [1, 1, 'C#6'], [2, 1, 'B5'], [3, 1, 'C#6'], [4, 2, 'E6'], [6, 1, 'F#6'], [7, 1, 'E6'], [8, 1, 'C#6'], [9, 1, 'B5'], [10, 2, 'A5'], [12, 1, 'B5'], [13, 1, 'C#6'], [14, 2, 'B5'], [16, 1, 'A5'], [17, 1, 'B5'], [18, 1, 'C#6'], [19, 1, 'E6'], [20, 2, 'F#6'], [22, 1, 'E6'], [23, 1, 'C#6'], [24, 2, 'B5'], [26, 1, 'A5'], [27, 1, 'F#5'], [28, 4, 'A5']], sho: '乞一凢乞一工凢乞', taiko: [0, 8, 16, 24], shoko: [4, 12, 20, 28], kakko: [[6, 7.8], [14, 15.8], [22, 23.8], [30, 31.8]] },
  { beat: 1, mel: [[0, 3, 'F#5'], [3, 1, 'A5'], [4, 4, 'B5'], [8, 2, 'A5'], [10, 2, 'F#5'], [12, 4, 'E5'], [16, 3, 'A5'], [19, 1, 'B5'], [20, 4, 'C#6'], [24, 2, 'B5'], [26, 2, 'A5'], [28, 4, 'B5']], sho: '乙乞一乞', taiko: [0], shoko: [16], kakko: [[30, 31.8]] },
];
let F = null; // 吹いている間 { g, B, song, rep, x, next, stage }
export const fue = {
  start() {
    if (!audio.running()) return;
    C = audio.ctx;
    const g = gain(0.9, audio.out);
    F = { g, B: band(g), song: 0, rep: 0, x: 0, next: C.currentTime + 0.3, stage: 0 };
  },
  // 加わった人の数（1＝笙、2＝篳篥、3＝鼓）
  join(n) {
    if (F) F.stage = n;
  },
  stop() {
    if (!F) return;
    F.g.gain.setTargetAtTime(0, C.currentTime, 0.15);
    const g = F.g;
    setTimeout(() => g.disconnect(), 4000);
    F = null;
  },
};
// ── 鉄の童の踊り（story/shigusa.js）。笛・鼓・拍子木・鉦の短い曲を、1回分ずつ鳴らす。曲は今の版の HEIAN_DANCE_TUNES のまま ──
const TUNES = [{beat:.225,steps:16,drum:[0,3,4,6,8,11,12,14],gong:[0,8],mel:[[0,880],[2,987.77],[4,1174.66],[6,987.77],[8,880],[10,783.99],[12,880],[13,987.77],[14,880]]},{beat:.2,steps:16,drum:[0,2,4,6,8,10,12,14],gong:[0,8],mel:[[0,987.77],[2,1174.66],[4,1318.5],[6,1174.66],[8,987.77],[10,880],[12,987.77],[14,1174.66]]},{beat:.18,steps:18,drum:[0,2,3,5,6,8,9,11,12,14,15,17],gong:[0,9],mel:[[0,880],[3,987.77],[6,1174.66],[9,987.77],[12,880],[15,783.99]]},{beat:.225,steps:16,drum:[0,4,8,12],gong:[0,8],mel:[[0,1174.66],[4,1318.5],[8,987.77],[12,1174.66]]},{beat:.25,steps:16,drum:[0,3,6,8,11,14],gong:[0,8],mel:[[0,880],[2,987.77],[4,1174.66],[6,1318.5],[8,1174.66],[10,987.77],[12,880],[14,987.77]]}];
let hissBuf = null;
let O = null; // 踊りの音の出口。止めると、予約した音ごと消える
const blip = (t, type, f, to, g, d) => {
    const v = gain(0, O),
      o = osc(type, t, t + d + 0.05, v);
    line(o.frequency, to ? [[t, f], [t + d, to, 2]] : [[t, f]]);
    line(v.gain, [[t, 1e-4], [t + 0.005, g, 1], [t + d, 1e-4, 2]]);
  },
  puff = (t, f, q, g, d, type) => {
    const v = gain(0, O),
      s = C.createBufferSource();
    if (!hissBuf) {
      hissBuf = C.createBuffer(1, C.sampleRate, C.sampleRate);
      const d = hissBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    s.buffer = hissBuf;
    s.loop = true;
    s.connect(filter(type, f, q, v));
    line(v.gain, [[t, 1e-4], [t + 0.004, g, 1], [t + d, 1e-4, 2]]);
    s.start(t, Math.random());
    s.stop(t + d + 0.05);
  };
let SET = TUNES,
  G = null; // 鞠の童の曲を鳴らす雅楽の楽器
// 鞠の童の踊りは雅楽（今の版の HEIAN_DANCE_TUNES_MARU。data/dou_mari.bin.gz に入っている）。踊りごとの曲に並べ直す
const gaku = new Map();
const gakuOf = (H) => (gaku.has(H) || gaku.set(H, Object.keys(H.clips).filter((k) => k.startsWith('dance')).map((k) => ((T) => ({ ...T, steps: T.steps || T.len }))(H.tunes[H.clips[k].tune]))), gaku.get(H));
// 加わった人の楽器（今の版の heianDanceJoinPlay）：笛が節を重ね、笙が長く響き、鼓が拍を打つ
function hayashi(T) {
  const B = T.beat,
    N = T.steps || T.len,
    t = C.currentTime + 0.03;
  if (T.sho) {
    G ??= band(O);
    for (const [x, n, k] of T.mel) G.ryu(t + x * B, n * B, k);
    if (JOINED > 1) G.sho(t, N * B + 0.3, '乞');
  } else {
    T.mel.forEach(([x, f], k) => {
      const a = t + x * B,
        e = t + (T.mel[k + 1]?.[0] ?? N) * B,
        v = gain(0, O),
        o = osc('triangle', a, e + 0.05, v),
        w = gain(8, o.detune);
      osc('sine', a, e + 0.05, w).frequency.value = 5.5;
      line(o.frequency, [[a, f * 2.08], [a + 0.05, f * 2, 2]]);
      line(v.gain, [[a, 1e-4], [a + 0.03, 0.028, 1], [Math.max(a + 0.05, e - 0.06), 0.026, 1], [e, 1e-4, 2]]);
    });
    if (JOINED > 1)
      for (const f of [880, 1318.5, 1760]) {
        const v = gain(0, O),
          e = t + N * B;
        osc('triangle', t, e + 0.05, v).frequency.value = f;
        line(v.gain, [[t, 1e-4], [t + 0.6, 0.011, 1], [e - 0.4, 0.011, 1], [e, 1e-4, 1]]);
      }
  }
  if (JOINED > 2) for (let k = 0; k < N; k += 2) blip(t + k * B, 'sine', k % 8 ? 330 : 240, k % 8 ? 210 : 130, k % 8 ? 0.05 : 0.09, 0.16);
}
function gagaku(T) {
  G ??= band(O);
  const b = T.beat,
    t = C.currentTime + 0.03;
  for (const [x, n, k] of T.mel) G.ryu(t + x * b, n * b, k);
  T.sho.forEach(([x, c], i) => G.sho(t + x * b, ((T.sho[i + 1]?.[0] ?? T.len) - x) * b + 0.3, c));
  for (const x of T.taiko || []) G.taiko(t + x * b, 0.45);
  for (const x of T.shoko || []) G.shoko(t + x * b, 0.05);
  if (T.kakko) roll(G, t + T.kakko[0] * b, t + T.kakko[1] * b);
  tally('鞠の童の踊り');
}
let JOINED = 0; // 踊りに加わった楽器の数（1＝笛、2＝笙、3＝鼓）
export const odori = {
  join: (n) => (JOINED = n),
  tunes: (H) => (SET = H ? gakuOf(H) : TUNES),
  play(i) {
    if (!audio.running()) return;
    C = audio.ctx;
    O ??= gain(0.9, audio.out);
    if (JOINED) hayashi(SET[i]);
    if (SET[i].sho) return gagaku(SET[i]);
    const T = SET[i],
      B = T.beat,
      t0 = C.currentTime + 0.02;
    for (let k = 0; k < T.steps; k++) {
      const t = t0 + k * B;
      if (T.drum.includes(k)) blip(t, 'sine', k % 4 ? 150 : 120, 70, k % 4 ? 0.09 : 0.15, 0.2);
      else if (T.click ? T.click.includes(k) : true) for (let r = 0; r < 3; r++) puff(t + r * 0.022, 3200, 0.6, 0.045, 0.035, 'highpass');
      if (T.gong.includes(k)) for (const f of [2093, 2637]) blip(t + 0.01, 'triangle', f, 0, 0.02, 0.35);
    }
    for (const k of T.clap || []) for (const f of [900, 1500]) puff(t0 + k * B, f, 1.2, 0.09, 0.09, 'bandpass'); // 土蜘蛛は爪を打つ
    if (T.low) for (const k of T.drum) blip(t0 + k * B, 'sine', 82, 46, 0.12, 0.3);
    T.mel.forEach(([k, f], n) => {
      const t = t0 + k * B,
        e = t0 + (T.mel[n + 1]?.[0] ?? T.steps) * B,
        v = gain(0, O),
        o = osc('sine', t, e + 0.05, v),
        w = gain(9, o.detune);
      osc('sine', t, e + 0.05, w).frequency.value = 6;
      line(o.frequency, [[t, f * 1.06], [t + 0.05, f, 2]]);
      line(v.gain, [[t, 1e-4], [t + 0.03, 0.05, 1], [Math.max(t + 0.05, e - 0.06), 0.045, 1], [e, 1e-4, 2]]);
    });
    tally(T.low ? '土蜘蛛の踊り' : '鉄の童の踊り');
  },
  stop() {
    if (!O) return;
    const g = O;
    g.gain.setTargetAtTime(0, C.currentTime, 0.12);
    setTimeout(() => g.disconnect(), 1500);
    O = G = null;
  },
};
// 1拍ずつ、先の0.6秒ぶんを予約する
function blow(now) {
  while (F.next < now + 0.6) {
    const S = AIRS[F.song],
      b = S.beat,
      x = F.x,
      t = F.next,
      step = 32 / S.sho.length;
    for (const [q, n, k] of S.mel) if (q === x) F.B.ryu(t, n * b, k), F.stage > 1 && F.B.hichi(t, n * b, k === 'E5' ? 'E4' : k.replace(/\d/, (v) => v - 1));
    if (F.stage > 0 && x % step === 0) F.B.sho(t, step * b + 0.4, S.sho[x / step]);
    if (F.stage > 2) {
      if (S.taiko.includes(x)) F.B.taiko(t, 0.5);
      if (S.shoko.includes(x)) F.B.shoko(t, 0.05);
      for (const [a, z] of S.kakko) if (a === x) roll(F.B, t, t + (z - a) * b);
    }
    F.next += b;
    tally('鉄の童の笛');
    if (++F.x === 32) (F.x = 0), ++F.rep === 2 && ((F.rep = 0), (F.song = (F.song + 1) % AIRS.length));
  }
}
// 200ms ごと。先の1.2秒ぶんを予約しておく
export function tick(eye) {
  if (!audio.running()) return;
  if (F) blow(C.currentTime);
  if (!M) {
    if (!sw.on) return;
    build();
  }
  const now = C.currentTime,
    mode = eye.fly ? 'sky' : 'walk',
    fresh = sw.on && !M.on;
  if (sw.on !== M.on || mode !== M.mode) {
    M.master.gain.cancelScheduledValues(now);
    M.master.gain.setTargetAtTime(sw.on ? LEVEL[mode] : 0, now, sw.on ? 0.6 : 0.15);
    M.on = sw.on;
  }
  if (mode !== M.mode || fresh) {
    M.walk.gain.setTargetAtTime(mode === 'walk' ? 1 : 0, now, 0.7);
    M.sky.gain.setTargetAtTime(mode === 'sky' ? 1 : 0, now, 0.7);
    // 空の雅楽は前奏から、越天楽は続きから
    M.next = now + 0.35;
    M.i = mode === 'sky' ? -1 : fresh ? 0 : M.at || 0;
    M.mode = mode;
  }
  if (!M.on) return;
  M.zone.gain.setTargetAtTime(F || O ? 0 : eye.walk ? quiet(eye.x, eye.z) : 1, now, 0.7);
  for (const E of ESTATES) flute(E, now, eye);
  biwa(now, eye);
  if (M.next < now) M.next = now + 0.3;
  while (M.next < now + 1.2) {
    if (mode === 'sky') {
      const b = SCORE[M.i < 0 ? 'intro' : CYCLE[M.i % CYCLE.length]];
      block((M.SB ??= band(M.sky)), b, M.next);
      M.next += b.len;
      tally('空');
    } else {
      etenraku(M.i, M.next);
      M.next += STEP;
      M.at = M.i + 1;
      tally('越天楽');
    }
    M.i++;
  }
}
export const info = () => ({ on: sw.on, mode: M?.mode, biwa: +B.v.toFixed(2), master: M && +M.master.gain.value.toFixed(3), zone: M && +M.zone.gain.value.toFixed(3), i: M?.i, count: { ...count }, fue: ESTATES.filter((e) => e.v).map((e) => [e.name, +e.v.toFixed(2)]) });
