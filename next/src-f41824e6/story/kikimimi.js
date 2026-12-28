import { THREE, hypot } from '../core/core.js';
import { standY } from '../people/body.js';
import * as quest from './quest.js';
import * as clock from '../environment/clock.js';
import * as talk from './talk.js';
/* 聞き耳：その姿でないと聞けない所（L.spots の4か所）。土蜘蛛は築地に張り付いて、鞠の童は空に浮いて、道真公をめぐる話のもとを見聞きする
   近づくと、ふつうの「話す」の代わりに、その所の言葉（築地に張り付いて聞く…）が出る。中身は会話の spot のまま */
let list = [];
export function load(L) {
  list = (L.spots || []).map((s) => {
    const v = new THREE.Vector3(s.x * 0.1, 0, s.z * 0.1);
    return {
      s, key: 'spot:' + s.id, spot: s.id, name: s.who, label: s.label, r: (s.r || 40) * 0.1, tags: new Set(['any']), up: 1.4,
      pos: () => ((v.y = standY(v.x, v.z)), v),
      hidden: () => false,
    };
  });
  talk.source(() => near);
}
let near = [];
export function tick(eye) {
  const h = clock.now().hour;
  near = list.filter((p) => hypot(p.s.x * 0.1 - eye.x, p.s.z * 0.1 - eye.z) < p.r + 3 && quest.timeOK(p.s, h) && quest.cond(p.s.if, { hour: h, who: p.key }) === true);
}
export const info = () => near.map((p) => p.spot);
export const all = () => list;
