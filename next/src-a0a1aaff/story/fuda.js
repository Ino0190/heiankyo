import { THREE } from '../core/core.js';
import * as clock from '../environment/clock.js';
import { scene } from '../presentation/scatter.js';
import { standY } from '../people/body.js';
import * as talk from './talk.js';
/* 市司の高札：東西の市の役所の前に立つ、市で商う品の書き付け。近くで「読む」と品書きが開く（今の版の heianMarketBoardOpen。品目と文はそのまま）
   札の柱と板は、建物のタイルに入っている。ここは、板の上の字だけを足す */
const EAST = ['絹', '糸', '綿', '布', '櫛', '針', '紙', '筆', '墨', '薬', '油', '米', '塩', '干魚', '海藻', '菓子', '沓', '染', '香', '太刀', '菜', '餅'],
  WEST = ['錦', '綾', '絹', '布', '櫛', '針', '沓', '鞍', '油', '米', '塩', '醤', '干魚', '生魚', '海藻', '土器', '薬', '菜', '餅'],
  NOTE = '延喜式の品目は東市51種・西市33種。札に出すのは店の札に使う代表の品（原文の品名は要確認）。承和9年（842）には、錦綾・絹・調布など17品目を西市だけで扱わせた官符があり、その後は月の前半を東市・後半を西市で開く定めになった。';
// x・z・y（板のまん中）は、タイルに入っている札の頂点から読んだ値
const BOARDS = [
  { word: 'east', label: '東市', other: '西市', mine: EAST, theirs: WEST, x: 676.46, z: 3196.96, y: -17.08 },
  { word: 'west', label: '西市', other: '東市', mine: WEST, theirs: EAST, x: -656.46, z: 3196.96, y: -22.07 },
];
const el = (t, x, c) => Object.assign(document.createElement(t), x != null ? { textContent: x } : {}, c ? { className: c } : {});
const style = el(
  'style',
  `#fuda{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(600px,calc(100% - 24px));max-height:82vh;overflow:auto;padding:18px 20px 16px;background:#faf6ec;color:#2b241c;border-radius:6px;z-index:7;font-size:17px;line-height:1.7;box-shadow:0 6px 30px rgba(0,0,0,.4)}
#fuda h2{font-size:20px;color:#7a5634;margin-bottom:4px}#fuda h3{font-size:17px;margin:12px 0 6px}#fuda ul{display:flex;flex-wrap:wrap;gap:6px;list-style:none;margin:0;padding:0}#fuda li{padding:2px 13px;background:rgba(122,86,52,.1);border:1px solid rgba(96,76,52,.22);border-radius:4px}#fuda small{display:block;font-size:15px;color:#6b5a44;margin-top:10px}#fuda button{position:sticky;bottom:0;margin-top:14px;min-height:46px;padding:0 22px;background:#7a5634;color:#fff;font-size:17px}`,
);
document.head.append(style);
let box = null;
export const isOpen = () => !!box;
export function close() {
  box?.remove();
  box = null;
  talk.pause(false);
}
export function open(b) {
  close();
  talk.pause(true);
  box = el('section');
  box.id = 'fuda';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', b.label + 'の品書き');
  const list = (a) => {
      const u = el('ul');
      u.append(...a.map((t) => el('li', t)));
      return u;
    },
    east = !!clock.on('east'),
    now = (b.word === 'east') === east;
  const x = el('button', '閉じる');
  x.onclick = close;
  box.append(
    el('h2', b.label + '市司の高札'),
    el('p', `今日は${east ? '東市' : '西市'}の開く日。${now ? 'この市が開いている。' : 'この市は閉じている（月の前半は東市・後半は西市）。'}`),
    el('h3', b.label + 'だけで商う品（専売）'),
    list(b.mine.filter((g) => !b.theirs.includes(g))),
    el('h3', '東西どちらでも商う品'),
    list(b.mine.filter((g) => b.theirs.includes(g))),
    el('small', `${b.other}にだけある品は、${b.other}で買う。`),
    el('small', NOTE),
    x,
  );
  document.body.append(box);
  x.focus({ preventScroll: true });
}
addEventListener('keydown', (e) => e.code === 'Escape' && box && close());
// 札の字（今の版の heianMarketBoardTexture）
function face(label) {
  const cv = document.createElement('canvas');
  Object.assign(cv, { width: 296, height: 216 });
  const c = cv.getContext('2d');
  c.fillStyle = '#e8d8ae';
  c.fillRect(0, 0, 296, 216);
  for (let i = 0; i < 14; i++) {
    c.strokeStyle = `rgba(110,80,45,${0.05 + (i % 4) * 0.03})`;
    c.lineWidth = 1 + (i % 3);
    c.beginPath();
    c.moveTo(10 + i * 21, 0);
    c.lineTo(14 + i * 21, 216);
    c.stroke();
  }
  Object.assign(c, { strokeStyle: 'rgba(60,40,20,.55)', lineWidth: 5 });
  c.strokeRect(6, 6, 284, 204);
  Object.assign(c, { fillStyle: '#231a12', textAlign: 'center' });
  const F = '"HG正楷書体-PRO","HGS正楷書体","KaiTi","STKaiti","Kaiti SC","Hiragino Mincho ProN","Yu Mincho",serif';
  for (const [px, t, y] of [['bold 92px ', label, 96], ['bold 52px ', '品書', 160], ['22px ', '市司', 196]]) (c.font = px + F), c.fillText(t, 148, y);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
let made = false;
const folk = [];
export function tick(eye) {
  const n = BOARDS.find((b) => Math.hypot(b.x - eye.x, b.z - eye.z) < 120);
  if (!n) return;
  if (!made) {
    made = true;
    for (const b of BOARDS) {
      const y = standY(b.x, b.z + 1.2),
        m = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 2.7), new THREE.MeshLambertMaterial({ map: face(b.label), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }));
      b.m = m;
      m.position.set(b.x, b.y, b.z + 0.155);
      scene.add(m);
      const v = new THREE.Vector3(b.x, y, b.z + 1.2);
      folk.push({ key: 'fuda' + b.word, name: '市司の高札', verb: '読む', pos: () => v, hidden: () => false, open: () => open(b) });
    }
  }
  if (box && Math.hypot(n.x - eye.x, n.z - eye.z) > 14) close();
}
talk.source(() => folk);
export const info = () => ({ open: !!box, at: BOARDS.map((b) => [b.x, b.z, b.m?.position.y]) });
