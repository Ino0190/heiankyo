import { saves } from '../core/save.js';
import * as bus from '../core/bus.js';
import * as quest from './quest.js';
import * as clock from '../environment/clock.js';
/* 礼の品：頼みごとを終えると、頼んだ人から品をもらう（L.reiGifts。品と言葉は今の版のまま）。飾る・贈る・渡す持ち物とは別に、思い出として残る
   これまでに終えた頼みごとのぶんも、読み込んだ時にまとめて受け取る */
const KEY = 'heian2-rei',
  got = JSON.parse(saves.getItem(KEY) || '{}');
let G = {};
function gift(id, quiet) {
  const g = G[id];
  if (!g?.ja || got[id]) return false;
  got[id] = clock.now().day;
  saves.setItem(KEY, JSON.stringify(got));
  if (!quiet) bus.emit('notice', { t: `礼に${g.ja}をもらった` });
  bus.emit('note', { who: g.from || undefined, t: `${g.from ? g.from + 'から' : ''}「${quest.nameOf(id) || id}」の礼に${g.ja}をもらった` + (g.note ? `。「${g.note}」` : '') });
  return true;
}
export function load(L) {
  G = L.reiGifts || {};
  const n = Object.keys(G).filter((id) => quest.done(id) && gift(id, true)).length;
  if (n) bus.emit('notice', { t: `これまでの礼の品が${n}つ、手もとにある` });
}
bus.on('quest.set', ({ key }) => G[key] && quest.done(key) && gift(key));
export const list = () => Object.keys(got).filter((id) => G[id]).map((id) => ({ name: G[id].ja, from: G[id].from, note: G[id].note }));
export const info = () => ({ all: Object.keys(G).length, got: Object.keys(got) });
