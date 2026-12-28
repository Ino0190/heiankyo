import { hypot, min, max, abs, clamp } from '../core/core.js';
import { U } from './air.js';
import * as audio from './audio.js';
import * as bus from '../core/bus.js';
import * as clock from './clock.js';
import * as water from '../world/water.js';
import { roads } from '../world/land.js';
import { floorAt } from '../world/solid.js';
import { walkAt } from '../people/day.js';
import { clockOf } from '../people/body.js';
import { crowd, carts } from '../people/life.js';
import * as cast from '../people/cast.js';
import * as street from '../people/street.js';
/* 音：足音・人の声のざわめき・川と堀・雨と雷・牛車・蹴鞠。音のファイルは無く、全部その場で合成する。
   音の作り（周波数・長さ・大きさ）と聞こえる距離は、今の版の heianSfx… のまま（距離は m に直した）
   ほかのファイルは、鳴らしたい所で bus.emit('sfx', { k: 名前, x, z }) と知らせるだけ。名前は下の SFX
   入り切りのボタンと音の出口は audio.js、曲は music.js */
const LEVEL = 0.6,
  VOICES = 32, // 同時に鳴る数
  rnd = Math.random;
let A = null, // { ctx, out, noise }
  live = 0,
  T = 0;
const count = {}; // 検査用：鳴らした回数

const sw = audio.button({
  id: 'soundBtn',
  label: '音',
  key: 'heian2-sound',
  right: 118,
  icon: `<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z" fill="currentColor"/><path class="on" d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/><path class="off" d="M16 9.5l5 5M21 9.5l-5 5"/>`,
});
// 鳴らせるか。初めて鳴らせる時に、出口と雑音のもとを作る
function ready() {
  if (!audio.running()) return false;
  const ctx = audio.ctx;
  if (!A) {
    if (!sw.on) return false;
    const out = ctx.createGain(),
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate),
      d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
    out.gain.value = LEVEL;
    out.connect(audio.out);
    A = { ctx, out, noise, lv: LEVEL };
  }
  const lv = sw.on ? (ear?.room ? LEVEL * 0.55 : LEVEL) : 0; // 部屋の中では、外の音を小さく
  if (A.lv !== lv) {
    A.lv = lv;
    A.out.gain.setTargetAtTime(lv, ctx.currentTime, 0.1);
  }
  return sw.on;
}
// ── 音の部品 ──
const hum = (src, t) => {
  if (live >= VOICES) return null;
  live++;
  src.onended = () => live--;
  return max(t, A.ctx.currentTime + 0.025);
};
const env = (g, t, attack, d) => {
  const p = A.ctx.createGain();
  p.gain.setValueAtTime(1e-4, t);
  p.gain.linearRampToValueAtTime(g, t + attack);
  p.gain.exponentialRampToValueAtTime(1e-4, t + d);
  return p;
};
function hiss(t, { type = 'bandpass', f = 1000, q = 1, g = 0.1, d = 0.1, attack = 0.004, sweep = null }) {
  const s = A.ctx.createBufferSource();
  if ((t = hum(s, t)) == null) return;
  const fl = A.ctx.createBiquadFilter();
  s.buffer = A.noise;
  s.loop = true;
  fl.type = type;
  fl.Q.value = q;
  if (sweep) (fl.frequency.setValueAtTime(sweep[0], t), fl.frequency.exponentialRampToValueAtTime(sweep[1], t + d));
  else fl.frequency.value = f;
  s.connect(fl).connect(env(g, t, attack, d)).connect(A.out);
  s.start(t, rnd() * 1.5);
  s.stop(t + d + 0.05);
}
function tone(t, { type = 'sine', f = 440, g = 0.05, d = 0.2, attack = 0.005, glide = null }) {
  const o = A.ctx.createOscillator();
  if ((t = hum(o, t)) == null) return;
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + d);
  o.connect(env(g, t, attack, d)).connect(A.out);
  o.start(t);
  o.stop(t + d + 0.05);
}
const tin = (t, g) => {
  tone(t, { type: 'triangle', f: 1650 * (0.96 + rnd() * 0.08), g, d: 0.09 });
  tone(t + 0.004, { f: 2470 * (0.97 + rnd() * 0.06), g: g * 0.6, d: 0.07 });
};
const STEP = {
  sand: { f: 1150, q: 0.8, g: 0.16, d: 0.09 },
  grass: { type: 'lowpass', f: 650, q: 0.7, g: 0.13, d: 0.13 },
  wood: { f: 420, q: 1.3, g: 0.09, d: 0.07, thump: 165 },
  stone: { type: 'highpass', f: 2300, q: 0.7, g: 0.08, d: 0.05, click: true },
  water: { f: 900, q: 1.5, g: 0.15, d: 0.2, splash: true },
};
function step(t, kind, big) {
  const S = STEP[kind],
    k = big ? 1.6 : 1,
    r = 0.9 + rnd() * 0.2;
  hiss(t, { ...S, f: S.f * r, g: S.g * k, d: S.d * (big ? 1.2 : 1) });
  if (S.thump) tone(t, { f: S.thump * r, g: 0.06 * k, d: 0.12, glide: S.thump * 0.7 });
  if (S.click) hiss(t + 0.012, { type: 'highpass', f: 4200, q: 0.5, g: 0.05 * k, d: 0.025 });
  if (S.splash) hiss(t + 0.02, { q: 2, g: 0.08 * k, d: 0.22, sweep: [2200, 500] });
  // 鉄の足
  tone(t, { type: 'triangle', f: 430 * r, glide: 300 * r, g: 0.05, d: 0.07, attack: 0.002 });
  tin(t + 0.006, big ? 0.03 : 0.022);
}
// ── 名前で鳴らす音。[聞こえ始めの近さ, 聞こえなくなる遠さ, 鳴らし方(時刻, 大きさ)] ──
const SFX = {
  // 物にぶつかる（今の版の heianSfxCrash）
  butsukaru: [10, 60, (t) => {
    tone(t, { f: 120, glide: 36, g: 0.24, d: 0.34, attack: 0.004 });
    hiss(t, { type: 'lowpass', f: 1100, q: 0.8, g: 0.22, d: 0.24, sweep: [1100, 140] });
    tin(t + 0.015, 0.035);
    tin(t + 0.07, 0.018);
    for (let i = 0; i < 5; i++) tone(t + 0.5 + i * 0.3, { f: 1250 - i * 40, glide: 1700 - i * 40, g: 0.028 * (1 - i * 0.12), d: 0.17, attack: 0.012 });
  }],
  'kemari.kick': [10, 60, (t, v) => {
    const f = 230 + rnd() * 50;
    tone(t, { type: 'triangle', f, glide: f * 0.65, g: 0.08 * v, d: 0.12 });
    hiss(t, { f: 850, q: 2, g: 0.05 * v, d: 0.07 });
  }],
  'kemari.mine': [10, 60, (t) => {
    tone(t, { type: 'triangle', f: 260, glide: 170, g: 0.08, d: 0.12 });
    hiss(t, { f: 900, q: 2, g: 0.05, d: 0.07 });
    tin(t + 0.01, 0.01);
  }],
  'kemari.drop': [10, 60, (t, v) => {
    tone(t, { f: 140, glide: 90, g: 0.05 * v, d: 0.14 });
    hiss(t, { type: 'lowpass', f: 500, q: 0.7, g: 0.03 * v, d: 0.08 });
  }],
  // おおっ、という何人かの声
  oh: [10, 60, (t, v) => {
    for (let i = 0, n = 5 + ((rnd() * 3) | 0); i < n; i++) {
      const at = t + rnd() * 0.22,
        f = 105 + rnd() * 80,
        d = 0.55 + rnd() * 0.3,
        o = A.ctx.createOscillator(),
        g = A.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 0.92, at);
      o.frequency.linearRampToValueAtTime(f * 1.18, at + d * 0.35);
      o.frequency.linearRampToValueAtTime(f * 0.85, at + d);
      g.gain.setValueAtTime(1e-4, at);
      g.gain.linearRampToValueAtTime(0.022 * v, at + 0.08);
      g.gain.setValueAtTime(0.02 * v, at + d * 0.55);
      g.gain.exponentialRampToValueAtTime(1e-4, at + d);
      o.connect(g);
      for (const [F, Q, k] of [[500, 4, 1], [850, 6, 0.6]]) {
        const b = A.ctx.createBiquadFilter(),
          kg = A.ctx.createGain();
        b.type = 'bandpass';
        b.frequency.value = F * (0.95 + rnd() * 0.1);
        b.Q.value = Q;
        kg.gain.value = k;
        g.connect(b).connect(kg).connect(A.out);
      }
      o.start(at);
      o.stop(at + d + 0.05);
    }
    hiss(t, { f: 700, g: 0.012 * v, d: 0.7, attack: 0.12 });
  }],
  splash: [6, 30, (t, v) => {
    hiss(t, { ...STEP.water, g: 0.12 * v });
    hiss(t + 0.02, { q: 2, g: 0.07 * v, d: 0.25, sweep: [2200, 500] });
  }],
  moo: [15, 90, (t, v) => {
    tone(t, { type: 'sawtooth', f: 150, glide: 112, g: 0.02 * v, d: 1.25, attack: 0.18 });
    tone(t, { type: 'triangle', f: 76, glide: 58, g: 0.03 * v, d: 1.3, attack: 0.2 });
  }],
  // 牛車の車輪：転がる・がたつく・きしむ
  roll: [4, 32, (t, v) => hiss(t, { type: 'lowpass', f: 170 + rnd() * 60, q: 0.8, g: 0.04 * v, d: 0.16, attack: 0.03 })],
  gata: [4, 32, (t, v) => {
    tone(t, { type: 'triangle', f: 110, glide: 70, g: 0.07 * v, d: 0.12 });
    hiss(t, { f: 600, q: 1.5, g: 0.05 * v, d: 0.08 });
    tone(t + 0.07, { type: 'triangle', f: 95, glide: 65, g: 0.04 * v, d: 0.1 });
  }],
  creak: [4, 60, (t, v) => {
    const f = 480 + rnd() * 120;
    tone(t, { type: 'sawtooth', f, glide: f * 0.8, g: 0.009 * v, d: 0.35, attack: 0.08 });
  }],
  // 夕占：櫛の歯を三度鳴らす
  kushi: [10, 60, (t) => {
    for (let k = 0; k < 3; k++) for (let i = 0; i < 13; i++) tone(t + k * 0.95 + i * 0.022, { type: 'triangle', f: 1500 + i * 95 + rnd() * 60, glide: 1300 + i * 80, g: 0.028, d: 0.035, attack: 0.001 });
  }],
  // 亀卜：甲がじりじり焼ける・ひびが走る・水がはねる
  jiri: [10, 60, (t) => hiss(t, { type: 'highpass', f: 2600, q: 0.6, g: 0.025, d: 0.26, attack: 0.04 })],
  hibi: [10, 60, (t) => {
    hiss(t, { type: 'highpass', f: 3400, q: 0.7, g: 0.16, d: 0.03, attack: 0.001 });
    tone(t, { type: 'triangle', f: 900, glide: 340, g: 0.1, d: 0.07, attack: 0.001 });
    hiss(t + 0.05, { type: 'highpass', f: 4200, q: 0.7, g: 0.07, d: 0.025, attack: 0.001 });
  }],
  juu: [10, 60, (t) => hiss(t, { type: 'bandpass', f: 3600, q: 0.5, g: 0.06, d: 0.7, attack: 0.02 })],
  // 楼上：衣ずれ・朝の小鳥・夜の風
  kinu: [10, 60, (t) => {
    for (let i = 0; i < 3; i++) hiss(t + i * 0.5, { type: 'bandpass', f: 1900 - i * 200, q: 0.8, g: 0.035, d: 0.4, attack: 0.14 });
  }],
  kotori: [10, 60, (t) => {
    const f = 3300 + rnd() * 900;
    for (let i = 0, n = 2 + ((rnd() * 3) | 0); i < n; i++) tone(t + i * 0.11, { f: f * (i % 2 ? 0.88 : 1), glide: f * 0.7, g: 0.02, d: 0.09, attack: 0.01 });
  }],
  kaze: [10, 60, (t) => hiss(t, { type: 'lowpass', f: 420, q: 0.6, g: 0.06, d: 3.4, attack: 1.4, sweep: [240, 520] })],
  // 棹：水を押して、しずくが落ちる
  sao: [8, 40, (t, v) => {
    hiss(t, { type: 'bandpass', f: 520, q: 0.7, g: 0.05 * v, d: 0.6, attack: 0.18, sweep: [380, 900] });
    for (let i = 0; i < 4; i++) tone(t + 0.5 + i * 0.09 + rnd() * 0.05, { f: 900 + rnd() * 700, glide: 1500 + rnd() * 500, g: 0.008 * v, d: 0.05 });
  }],
  // 弓：引く時のきしみ、弦の鳴り、的の板、垜の土
  'yumi.hiku': [5, 40, (t) => {
    for (let i = 0; i < 6; i++) tone(t + i * 0.2 + rnd() * 0.05, { type: 'sawtooth', f: 150 + i * 14, glide: 130 + i * 14, g: 0.006, d: 0.09 });
  }],
  'yumi.tsuru': [8, 60, (t, v) => {
    tone(t, { type: 'triangle', f: 210, glide: 95, g: 0.09 * v, d: 0.22 });
    hiss(t, { type: 'highpass', f: 2500, q: 0.7, g: 0.05 * v, d: 0.06 });
    hiss(t + 0.03, { q: 1.2, g: 0.03 * v, d: 0.3, sweep: [2600, 900] });
  }],
  'yumi.mato': [20, 90, (t, v) => {
    hiss(t, { f: 1500, q: 4, g: 0.2 * v, d: 0.05 });
    tone(t, { type: 'triangle', f: 330, glide: 180, g: 0.08 * v, d: 0.09 });
  }],
  'yumi.tsuchi': [20, 90, (t, v) => hiss(t, { type: 'lowpass', f: 500, q: 0.8, g: 0.16 * v, d: 0.09 })],
  // 独楽：放つ音と、ぶつかる音
  'koma.go': [5, 30, (t) => {
    hiss(t, { f: 1300, q: 1.4, g: 0.055, d: 0.09 });
    tone(t, { type: 'triangle', f: 330, glide: 520, g: 0.035, d: 0.15 });
  }],
  'koma.hit': [5, 40, (t, v) => {
    tone(t, { type: 'triangle', f: 900 + rnd() * 200, glide: 620, g: 0.09 * v, d: 0.06 });
    hiss(t, { f: 2100, q: 2, g: 0.07 * v, d: 0.04 });
  }],
  // しぐさ：鉄の腰がきしむお辞儀、手を振る、手を合わせる
  'act.bow': [5, 30, (t) => {
    for (const [a, f0, f1] of [[0.05, 520, 380], [1.2, 380, 520]]) (tone(t + a, { type: 'sawtooth', f: f0, glide: f1, g: 0.03, d: 0.32, attack: 0.06 }), hiss(t + a, { f: 1600, q: 6, g: 0.05, d: 0.3, attack: 0.05 }));
    tin(t + 0.5, 0.03);
  }],
  // 列の官人が、近い列から順に腰を折る衣ずれ。v＝秒の広がり
  'act.nami': [2, 60, (t, v) => {
    const n = 26;
    for (let i = 0; i < n; i++) {
      const a = 0.12 + (i / n) * v + rnd() * 0.08,
        g = 0.05 * (1 - (0.65 * i) / n),
        f = 1100 + rnd() * 900;
      hiss(t + a, { f, q: 1.2, g, d: 0.34, attack: 0.06 });
      if (i % 2) hiss(t + a + 1.1 + rnd() * 0.15, { f: f * 1.6, q: 1.2, g: g * 0.6, d: 0.3, attack: 0.05 });
    }
  }],
  'act.wave': [5, 30, (t) => {
    for (let i = 0; i < 6; i++) tin(t + 0.3 + i * 0.25, 0.012);
  }],
  'act.pray': [5, 30, (t) => {
    for (const [a, f] of [[0.5, 3520], [0.53, 4435], [0.58, 3729]]) tone(t + a, { f, g: 0.014, d: 1.1 });
  }],
  // 双六：筒を振って賽を転がす、石を置く
  sugo: [12, 60, (t, v) => {
    for (let j = 0; j < 9; j++) hiss(t + j * 0.15 + rnd() * 0.05, { f: 1700 + rnd() * 900, q: 3, g: 0.06 * v, d: 0.035 });
    for (let j = 0; j < 3; j++) (hiss(t + 1.6 + j * 0.09, { f: 950 + rnd() * 300, q: 2.2, g: 0.14 * v * (1 - j * 0.25), d: 0.05 }), tone(t + 1.6 + j * 0.09, { type: 'triangle', f: 420 + rnd() * 80, g: 0.035 * v, d: 0.06 }));
  }],
  'sugo.ishi': [8, 40, (t, v) => {
    hiss(t, { f: 1100, q: 3, g: 0.12 * v, d: 0.04 });
    tone(t, { type: 'triangle', f: 520, glide: 380, g: 0.05 * v, d: 0.06 });
  }],
  // 偏つぎが当たった
  'hen.ok': [5, 40, (t) => {
    for (const [a, f] of [[0, 1174.66], [0.09, 1568]]) tone(t + a, { type: 'triangle', f, g: 0.04, d: 0.3 });
  }],
  // 俵を下ろす
  niage: [5, 60, (t) => {
    hiss(t, { type: 'lowpass', f: 420, q: 0.8, g: 0.2, d: 0.16 });
    hiss(t + 0.03, { f: 2600, q: 0.8, g: 0.05, d: 0.12 });
    tone(t, { f: 95, glide: 55, g: 0.14, d: 0.16 });
  }],
  // 品を受け渡す
  mise: [5, 30, (t) => {
    for (let i = 0; i < 3; i++) hiss(t + i * 0.07, { f: 1900 - i * 300, q: 1.2, g: 0.045, d: 0.05 });
  }],
  // 門をたたいて、きしんで開く
  mon: [10, 60, (t) => {
    for (let i = 0; i < 3; i++) (tone(t + i * 0.17, { type: 'triangle', f: 150, glide: 80, g: 0.12, d: 0.12 }), hiss(t + i * 0.17, { type: 'lowpass', f: 700, q: 0.7, g: 0.08, d: 0.06 }));
    tone(t + 0.75, { type: 'sawtooth', f: 210, glide: 150, g: 0.012, d: 0.7, attack: 0.15 });
  }],
  // 凧：紙が風にはためく
  tako: [10, 60, (t) => {
    for (let i = 0; i < 6; i++) hiss(t + i * 0.09, { type: 'bandpass', f: 1200 + rnd() * 500, q: 0.9, g: 0.03, d: 0.07, attack: 0.01 });
  }],
  // 百鬼夜行：車の軋みに似た音と、ささやき
  yako: [25, 160, (t, v) => {
    const f = 95 + rnd() * 70;
    tone(t, { type: 'sawtooth', f, glide: f * 1.35, g: 0.035 * v, d: 0.7, attack: 0.2 });
    hiss(t, { f: 700 + rnd() * 500, q: 7, g: 0.07 * v, d: 0.8, attack: 0.25 });
    for (let i = 0; i < 5; i++) hiss(t + 0.2 + i * 0.13 + rnd() * 0.05, { f: 3000 + rnd() * 1500, q: 2, g: 0.02 * v, d: 0.1, attack: 0.03 });
  }],
  // 浮いて走る：足の裏の風
  'uku.on': [5, 30, (t) => {
    hiss(t, { q: 0.9, g: 0.09, d: 0.7, attack: 0.15, sweep: [240, 1100] });
    tone(t, { type: 'triangle', f: 90, glide: 210, g: 0.05, d: 0.6, attack: 0.1 });
  }],
  'uku.off': [5, 30, (t) => {
    hiss(t, { q: 0.9, g: 0.07, d: 0.5, attack: 0.03, sweep: [1000, 200] });
    tin(t + 0.42, 0.03);
  }],
  uku: [5, 30, (t, v) => {
    hiss(t, { f: 520 + v * 700, q: 0.8, g: 0.035 * v + 0.012, d: 0.6, attack: 0.2 });
    tone(t, { type: 'triangle', f: 150 + v * 70, g: 0.012 * v + 0.006, d: 0.6, attack: 0.2 });
  }],
  // 土蜘蛛：脚が壁に付く・跳ぶ・降りる・糸を引く・六輪で走る
  'kumo.ashi': [6, 20, (t, v) => {
    tone(t, { f: 1900, glide: 1200, g: 0.03 * v, d: 0.04, attack: 0.001 });
    hiss(t, { f: 2600, q: 1.4, g: 0.05 * v, d: 0.03, attack: 0.001 });
  }],
  'kumo.haneru': [5, 30, (t) => {
    tone(t, { f: 130, glide: 340, g: 0.08, d: 0.2, attack: 0.004 });
    hiss(t, { q: 0.9, g: 0.07, d: 0.2, attack: 0.004, sweep: [900, 2600] });
  }],
  'kumo.ochiru': [5, 30, (t, v) => {
    tone(t, { f: 120, glide: 60, g: 0.06 + 0.08 * v, d: 0.18, attack: 0.002 });
    hiss(t, { f: 1300, q: 0.8, g: 0.06 * v, d: 0.09, attack: 0.002 });
  }],
  'kumo.ito': [5, 30, (t) => hiss(t, { q: 5, g: 0.05, d: 0.7, attack: 0.03, sweep: [3200, 1500] })],
  'kumo.on': [5, 30, (t) => {
    tone(t, { f: 90, glide: 210, g: 0.08, d: 0.5, attack: 0.02 });
    hiss(t, { q: 0.8, g: 0.08, d: 0.5, attack: 0.03, sweep: [300, 1100] });
  }],
  'kumo.hashiru': [6, 40, (t, v) => {
    hiss(t, { f: 240 + 380 * v, q: 0.9, g: 0.09 * v, d: 0.42, attack: 0.08 });
    tone(t, { f: 70 + 60 * v, g: 0.035 * v, d: 0.4, attack: 0.08 });
  }],
  // 鞠の童：息を噴く・息が切れた・降りる、風船の鞠を蹴る・はずむ
  'mari.fuku': [5, 30, (t) => {
    hiss(t, { q: 0.8, g: 0.1, d: 0.42, attack: 0.02, sweep: [420, 1700] });
    tone(t, { f: 180, glide: 420, g: 0.06, d: 0.22, attack: 0.01 });
  }],
  'mari.iki': [5, 30, (t) => hiss(t, { f: 900, q: 0.8, g: 0.04, d: 0.4, attack: 0.08 })],
  'mari.kara': [5, 30, (t) => {
    hiss(t, { f: 500, q: 3, g: 0.05, d: 0.18, attack: 0.02 });
    tone(t, { f: 230, glide: 120, g: 0.03, d: 0.2, attack: 0.02 });
  }],
  'mari.ochiru': [5, 30, (t, v) => {
    tone(t, { f: 210, glide: 95, g: 0.05 + 0.05 * v, d: 0.16, attack: 0.004 });
    tone(t + 0.15, { f: 170, glide: 100, g: 0.03 * v, d: 0.12, attack: 0.004 });
  }],
  'mari.keru': [5, 40, (t) => {
    tone(t, { f: 330, glide: 140, g: 0.13, d: 0.17, attack: 0.002 });
    hiss(t, { f: 1500, q: 0.8, g: 0.07, d: 0.05, attack: 0.002 });
  }],
  'mari.hazumu': [6, 40, (t, v) => tone(t, { f: 260, glide: 120, g: 0.09 * v, d: 0.14, attack: 0.003 })],
  // 楼上：鼠が鳴く、雫が落ちる、鳥が鳴きながら飛び立つ
  nezumi: [5, 30, (t) => {
    for (let i = 0; i < 3; i++) tone(t + i * 0.09, { f: 3200 + i * 240, glide: 2600, g: 0.016, d: 0.06, attack: 0.004 });
  }],
  shizuku: [6, 30, (t, v) => {
    tone(t, { f: 1500, glide: 620, g: 0.02 * v, d: 0.09, attack: 0.002 });
    tone(t + 0.03, { f: 900, glide: 1300, g: 0.01 * v, d: 0.07 });
  }],
  // 鳥が飛び立つ羽音
  habataki: [8, 40, (t, v) => {
    for (let i = 0; i < 7; i++) hiss(t + i * 0.075, { f: 1500 + rnd() * 500, q: 1.1, g: 0.05 * v * (1 - i * 0.1), d: 0.06, attack: 0.012 });
  }],
  // 落ちている物を拾う
  hirou: [5, 30, (t) => {
    tin(t, 0.03);
    tone(t + 0.05, { f: 1320, g: 0.04, d: 0.25 });
  }],
  // 写す：目のしぼりが閉じて開く
  utsusu: [5, 30, (t) => {
    for (const a of [0, 0.11]) (hiss(t + a, { type: 'highpass', f: 3800, q: 0.7, g: 0.08, d: 0.03 }), tin(t + a, 0.015));
  }],
  // 背中のねじを巻く（宿で休んだ夜）
  neji: [10, 60, (t) => {
    for (let i = 0; i < 9; i++) tin(t + 0.15 + i * 0.34, 0.03);
  }],
};
// ── 知らせを受けて鳴らす ──
let ear = { x: 0, z: 0 };
const far = (d, a, b) => (d >= b ? 0 : d <= a ? 1 : ((b - d) / (b - a)) ** 2);
bus.on('sfx', ({ k, x = ear.x, z = ear.z, v = 1 }) => {
  const s = SFX[k];
  if (!s) return console.warn('知らない音', k);
  const w = v * far(hypot(x - ear.x, z - ear.z), s[0], s[1]);
  if (w < 0.03) return;
  count[k] = (count[k] || 0) + 1;
  if (ready()) s[2](A.ctx.currentTime + 0.01, w);
});

// ── ずっと鳴っている音（ざわめき・水・雨）。大きさだけを変える ──
const loop = (buf, offset = 1.5) => {
  const s = A.ctx.createBufferSource();
  s.buffer = buf;
  s.loop = true;
  s.start(0, rnd() * offset);
  return s;
};
const filter = (type, f, q) => {
  const b = A.ctx.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  return b;
};
const gain = (v) => {
  const g = A.ctx.createGain();
  g.gain.value = v;
  return g;
};
const sway = (param, list) => {
  for (const [hz, depth] of list) {
    const o = A.ctx.createOscillator();
    o.frequency.value = hz;
    o.connect(gain(depth)).connect(param);
    o.start();
  }
};
function beds() {
  const murmur = { master: gain(0), next: 0 };
  murmur.master.connect(A.out);
  murmur.voices = [340, 560, 820, 1250].map((f) => {
    const b = filter('bandpass', f, 3.2),
      g = gain(0);
    loop(A.noise).connect(b).connect(g).connect(murmur.master);
    return { b, g, f, next: 0 };
  });
  const w = { master: gain(0), lp: filter('lowpass', 1600, 0.4), low: gain(0.9), mid: gain(0.4) },
    src = loop(A.noise);
  src.connect(w.lp).connect(w.low).connect(w.master);
  src.connect(filter('bandpass', 900, 0.9)).connect(w.mid).connect(w.master);
  w.master.connect(A.out);
  sway(w.lp.frequency, [[0.13, 420], [0.37, 230]]);
  sway(w.mid.gain, [[0.9, 0.14], [2.3, 0.07]]);
  Object.assign(A, { murmur, water: w });
}
// 雨：短い粒の音をたくさん重ねた5秒を、くり返す。初めて降った時に作る
function rainBuffer() {
  const sr = A.ctx.sampleRate,
    N = sr * 5,
    buf = A.ctx.createBuffer(2, N, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let k = 0; k < 3250; k++) {
      const t0 = (rnd() * N) | 0,
        w = (2 * Math.PI * 900 * 6.5 ** rnd()) / sr,
        tau = sr * (0.7 + rnd() * 2.3) * 0.001,
        a = min(4, -Math.log(1 - rnd() * 0.985)),
        ph = rnd() * 6.283;
      for (let j = 0, L = min(N, (tau * 6) | 0); j < L; j++) d[(t0 + j) % N] += a * Math.exp(-j / tau) * Math.sin(ph + w * j);
    }
    let lp = 0,
      eg = 0,
      eb = 0;
    const bed = new Float32Array(N);
    for (let i = 0; i < N; i++) ((lp += 0.07 * (rnd() * 2 - 1 - lp)), (bed[i] = lp), (eb += lp * lp), (eg += d[i] * d[i]));
    const kb = 0.55 * Math.sqrt(eg / eb);
    let e = 0;
    for (let i = 0; i < N; i++) ((d[i] += bed[i] * kb), (e += d[i] * d[i]));
    const k = 0.22 / Math.sqrt(e / N);
    for (let i = 0; i < N; i++) d[i] = Math.tanh(d[i] * k * 1.2) / 1.2;
  }
  return buf;
}
// 雨の強さ。雪は音がしない
const rainK = () => {
  const x = clock.now();
  if (x.weather !== 'rain' || x.snow) return 0;
  return x.thunder || x.yudachi ? 1 : x.wet >= 3 ? 0.85 : x.kind === 'drizzle' ? 0.4 : x.kind === 'shower' ? 0.7 : 0.6;
};
function thunder(t, vol) {
  const s = loop(A.noise),
    lp = filter('lowpass', 300, 0.7),
    g = gain(1e-4);
  lp.frequency.setValueAtTime(300, t);
  lp.frequency.exponentialRampToValueAtTime(70, t + 3.4);
  g.gain.setValueAtTime(1e-4, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.1);
  let at = t + 0.1,
    v = vol;
  for (let i = 0; i < 7; i++) g.gain.linearRampToValueAtTime((v *= 0.8) * (0.45 + rnd() * 0.7), (at += 0.25 + rnd() * 0.5));
  g.gain.exponentialRampToValueAtTime(1e-4, at + 1.3);
  s.connect(lp).connect(g).connect(A.out);
  s.stop(at + 1.5);
}

// ── いまいる所の音 ──
const pixel = (x, z, ch) => {
  const c = ((x + 2560) / 2.5) | 0,
    r = ((z + 1280) / 2.5) | 0;
  return c >= 0 && r >= 0 && c < roads.w && r < roads.h ? roads.data[(r * roads.w + c) * 4 + ch] : 0;
};
const surface = (x, z) => {
  if (floorAt(x, z) > 0.05) return water.holes.some((r) => x > r[0] - 3 && x < r[1] + 3 && z > r[2] && z < r[3]) ? 'wood' : 'stone'; // 橋の板か、基壇の石
  return pixel(x, z, 2) > 200 ? 'water' : pixel(x, z, 0) < 90 && pixel(x, z, 1) > 150 ? 'grass' : 'sand';
};
// 内裏に近いほど静か
export const quiet = (x, z) => {
  if (abs(x) > 563 || abs(z) > 690) return 1;
  const s = clamp((hypot(x - 172.5, z + 115) - 130) / 320, 0, 1);
  return 0.6 - 0.35 * (1 - s * s * (3 - 2 * s));
};
const rate = { near: 0, water: 0 };
function people(x, z) {
  let n = 0;
  const t = U.uT.value;
  for (const k in crowd)
    for (const o of crowd[k]) {
      if (abs(o.x - x) > 90 || abs(o.z - z) > 90 || o.away) continue;
      const p = walkAt(o, o.cart != null ? clockOf(o) : t);
      if (hypot(p.x - x, p.z - z) < 25) n++;
    }
  for (const p of cast.near) if (p.d < 25) n++;
  return n;
}
function waterAt(x, z) {
  // [堀・大宮川・側溝までの近さで決まる大きさ, 鴨川なら true]
  let g = 0;
  for (const [x0, x1, z0, z1] of water.holes) {
    const w = x1 - x0,
      d = hypot(max(x0 - x, 0, x - x1), max(z0 - z, 0, z - z1)),
      [R, v] = w > 5 ? [30, 0.055] : w > 2.6 ? [20, 0.045] : [8, 0.02];
    if (d < R) g = max(g, (1 - d / R) ** 2 * v);
  }
  let river = 0;
  if (x > 2170)
    find: for (let r = 0; r <= 80; r += 8)
      for (let i = 0; i < 12; i++) {
        const px = x + r * Math.cos(i * 0.5236);
        if (px > 2200 && pixel(px, z + r * Math.sin(i * 0.5236), 2) > 200) {
          river = (1 - r / 88) ** 2 * 0.11;
          break find;
        }
      }
  return river > g ? [river, true] : [g, false];
}
let last = null,
  walked = 0,
  slow = 0,
  flash = 0;
const wheels = new Map();
export function tick(now, dt, eye) {
  T = now;
  ear = eye;
  // 足音：歩いた道のりで1歩ずつ。飛んだ時（場所のボタン）は鳴らさない
  const at = eye.room || eye, // 部屋の中では、部屋の中の位置
    d = last ? hypot(at.x - last.x, at.z - last.z) : 0;
  last = { x: at.x, z: at.z };
  if (eye.walk && !eye.ride && !eye.hover && !eye.step && d > 0.001 && d < 2) {
    const run = d / max(dt, 0.001) > 7;
    walked += d / (run ? 3 : 1.55);
    if (walked >= 1) {
      walked %= 1;
      const s = eye.room ? (eye.room.y > 0.3 ? 'wood' : eye.room.floor) : surface(eye.x, eye.z);
      count['step.' + s] = (count['step.' + s] || 0) + 1;
      if (ready()) step(A.ctx.currentTime + 0.005, s, run);
    }
  } else if (d === 0) walked = 0.5;
  if (!ready()) return;
  if (!A.murmur) beds();
  const ct = A.ctx.currentTime;
  if (rate.near > 0)
    for (const v of A.murmur.voices)
      if (ct >= v.next) {
        v.next = ct + 0.1 + rnd() * 0.15;
        v.g.gain.setTargetAtTime(rnd() < 0.35 ? 0 : 0.3 + rnd() * 0.7, ct, 0.04);
        v.b.frequency.setTargetAtTime(v.f * (0.85 + rnd() * 0.3), ct, 0.05);
      }
  // 牛車：近い3台
  if (eye.walk)
    for (const c of [...carts, ...street.wheels()]) {
      if (abs(c.x - eye.x) > 60 || abs(c.z - eye.z) > 80) continue;
      const p = c.walk ? walkAt(c, clockOf(c)) : c;
      if (hypot(p.x - eye.x, p.z - eye.z) > 32) continue;
      if ((c.pace ?? 1) < 0.25) continue; // 止まっている車は鳴らない
      let w = wheels.get(c);
      if (!w) wheels.set(c, (w = { roll: 0, gata: rnd() * 2, creak: rnd() * 3 }));
      for (const [k, a, b, v] of [['roll', 0.11, 0.05, 1], ['gata', 1.5, 3.5, 1], ['creak', 2, 3, 0.9]])
        if ((w[k] -= dt) <= 0) ((w[k] = a + rnd() * b), bus.emit('sfx', { k, x: p.x, z: p.z, v }));
    }
  if (now < slow) return;
  slow = now + 400;
  const n = eye.walk ? people(eye.x, eye.z) : 0,
    [wv, river] = eye.walk ? waterAt(eye.x, eye.z) : [0, false],
    k = rainK();
  rate.people = n;
  rate.near = min(1, Math.sqrt(n / 30)) * 0.09 * quiet(eye.x, eye.z);
  rate.water = wv;
  rate.river = river;
  rate.rain = k * 0.11;
  A.murmur.master.gain.setTargetAtTime(rate.near, ct, 0.6);
  A.water.master.gain.setTargetAtTime(wv, ct, 0.5);
  A.water.lp.frequency.setTargetAtTime(river ? 1250 : 2500, ct, 0.6);
  A.water.mid.gain.setTargetAtTime(river ? 0.3 : 0.55, ct, 0.6);
  if (k && !A.rain) {
    const g = gain(0),
      mod = gain(1),
      s = loop(rainBuffer(), 4);
    s.connect(mod).connect(g).connect(A.out);
    sway(mod.gain, [[0.17, 0.14], [0.61, 0.05]]);
    A.rain = { g, s };
  }
  if (A.rain) (A.rain.g.gain.setTargetAtTime(rate.rain, ct, 0.9), A.rain.s.playbackRate.setTargetAtTime(0.92 + 0.14 * k, ct, 0.8));
  // 雷（雷の鳴る日の、降っている間だけ）
  if (k && clock.now().thunder) {
    if (!flash) flash = now + 3000 + rnd() * 5000;
    else if (now > flash) {
      const lag = 0.4 + rnd() * 3.6;
      flash = now + 7000 + rnd() * 16000;
      count.thunder = (count.thunder || 0) + 1;
      thunder(ct + lag, 0.6 / (1 + lag * 0.45));
    }
  } else flash = 0;
}

export const info = () => ({ on: sw.on, state: audio.ctx?.state || null, out: A && +A.out.gain.value.toFixed(3), live, count: { ...count }, ...rate, surface: last && surface(last.x, last.z) });
