import { THREE, hypot, round } from '../core/core.js';
import { $ } from '../core/core.js';
import { TALK } from '../core/ledger.js';
import { U } from '../environment/air.js';
import * as quest from './quest.js';
import * as cast from '../people/cast.js';
import * as kao from './kao.js';
import * as bus from '../core/bus.js';
import { call, callJa } from '../core/yobina.js';
/* 話す：近づくと名前が出て、押す（E・クリック）と会話の窓。吹き出し（say）もここ。
   相手は cast.js の near（名前のある人）から選ぶ。人の一覧は別に作らない。
   置き物の場面の人（cast.js の外で描く人）だけ add() で足す。{ id, name, pos(): Vector3, setpiece?, hidden?() } */
const extra = [];
export const add = (p) => extra.push(p);
// ほかの相手（物語の人・通行人）を出す関数。{ key, hid?, id?, who, tags, name, body, pos(), hidden() } の配列を返す
const sources = [];
export const source = (f) => sources.push(f);
// 部屋の中（story/yado.js）で話せる人を出す関数。部屋にいる間は、この人たちだけが相手になる
const rooms = [];
const inside = () => rooms.flatMap((f) => f());
export const indoor = (f) => rooms.push(f); // 部屋の中にいる人（rojo.js・odou.js）
let other = {}; // { roles(役)→役の一覧, remark(相手)→ひとこと }
export const helpers = (o) => (other = o);
// 会話の始めに足す選択肢（宿を借りる、など）。f(相手) → { label, node } か、何も返さない。node の選択肢の行き先は、関数・'$start'（始めに戻る）・'$end'
// 名前のある人の、ふだんの会話（story/hito.js）。[会話を作る, もう話しすぎか, 話した数を足す, 別れの言葉]
let usual = null;
export const fallback = (...f) => (usual = f);
export const remarkOf = (p) => other.remark?.(p);
let town = {}; // 名前のない人の会話（story/machi.js）。{ chat(相手), first(相手, 会話)→始めに出す節, more(会話, 節, 相手)→足す選択肢 }
export const townsfolk = (o) => (town = o);
const offers = [];
export const offer = (f) => offers.push(f);
const seen = new Map(); // id → near の1人（このコマの位置）
const fromCast = (n) => {
  let o = seen.get(n.p.id);
  if (!o) seen.set(n.p.id, (o = { id: n.p.id, name: n.p.name, v: new THREE.Vector3(), pos: () => o.v, hidden: () => !o.live }));
  o.v.set(n.now.x, n.y, n.now.z);
  o.doing = n.now.doing;
  o.live = true;
  return o;
};
let L = null,
  near = null,
  open = null; // { who, d, node }
export const ready = (lines) => (L = lines);
export const isOpen = () => !!open;
export const partner = () => open?.p;
let rest = false; // ほかの画面（釣りなど）が開いている間は、話しかけない
export const pause = (v) => (rest = v);

const ui = document.createElement('div');
ui.innerHTML = `<button id="talkBtn" hidden></button><section id="talkBox" hidden aria-live="polite"><img alt="" hidden><h2></h2><p></p><small></small><div class="fig"></div><div class="cs"></div></section><div id="bubbles"></div>`;
document.body.append(ui);
const btn = $('talkBtn'),
  box = $('talkBox'),
  bubbles = $('bubbles');
btn.onclick = () => start(near);
addEventListener('keydown', (e) => {
  if (e.code === 'KeyE' && near && !open && e.target.tagName !== 'INPUT') start(near);
  if (e.code === 'Escape' && open) close();
});

const pick = (t) => (Array.isArray(t) ? t[Math.floor(Math.random() * t.length)] : t) ?? '…';
function start(p) {
  if (!p || !L) return;
  if (p.open) return p.open(); // 会話の始め方を自分で持つ相手（waka.js）
  let d = p.spot ? quest.dialogForSpot(L, p.spot, hourNow()) : p.dialog ? L.dialogs.find((q) => q.id === p.dialog) : p.id ? quest.dialogFor(L, p.id, { hour: hourNow() }, p.setpiece) : null;
  if (!d && !p.setpiece && (p.hid || !p.id)) {
    d = p.plain ? null : quest.dialogForOther(L, { hid: p.hid, who: other.roles(p.who), tags: p.tags, key: p.key, life: p.life }, hourNow());
    if (!d && !p.plain) d = town.chat?.(p) || null;
    if (!d) {
      const t = other.remark(p);
      d = { id: 'say:' + p.key, title: p.name, start: 's', nodes: { s: { t: t || 'またな', end: true } } };
    }
  }
  if (!d && p.id && !p.setpiece && !p.mute) d = usual?.[0](p) || null;
  if (!d) {
    // 会話の無い人は、今の版と同じく、その人の lines[していること] から1つ話す
    const ls = L.people.find((q) => q.id === p.id)?.lines?.[p.doing];
    if (!ls?.length) {
      quest.note('会話も台詞も無い', p.id + ' ' + (p.doing || ''));
      bubble(p, '……');
      return;
    }
    d = { id: 'lines:' + p.id, title: p.name, start: 's', nodes: { s: { t: ls, end: true } } };
  }
  begin(p, d);
}
// 決まった会話を始める
export function begin(p, d) {
  bus.emit('talk.start', { id: p.body ? null : p.id, setpiece: p.setpiece, body: p.body, pos: p.pos() }); // 名前のある人は、話している間は立ち止まってこちらを向く（people/cast.js。ほかの人は people/body.js）
  if (p.id || p.key) bus.emit('deed', { k: 'talk', v: p.id || p.key });
  if (p.id) bus.emit('deed', { k: 'char', v: p.id });
  open = { p, d };
  box.hidden = false;
  btn.hidden = true;
  const face = box.querySelector('img'),
    url = d.only ? null : kao.of(p);
  face.hidden = !url;
  if (url) face.src = url;
  box.querySelector('h2').textContent = (p.called || d.title || p.name) + (d.house ? `（${d.house}）` : '');
  show((!d.only && town.first?.(p, d)) || d.start || 's');
}
function show(id) {
  const { d, p } = open;
  let n = typeof id === 'object' ? id : d.nodes[id];
  if (n?.count && usual?.[2](p)) n = { t: usual[3](), c: [['ではまた', '$end']] };
  if (!n) {
    quest.note('無い節', d.id + '.' + id);
    return close();
  }
  const r = quest.said(pick(n.t), p); // 文か、{ t 文, note 帳面に書く続き, fig 絵 }
  box.querySelector('p').textContent = call(r.t ?? r);
  box.querySelector('.fig').replaceChildren(...(r.fig ? [r.fig] : []));
  box.querySelector('small').textContent = n.sub ? call(n.sub) : '';
  if (!d.only && !n.quiet && !p.setpiece?.mute) bus.emit('note', { who: p.called || d.title || p.name, id: p.id, t: callJa(r.t ?? r) + (r.note || '') });
  if (n.set) quest.set(n.set);
  quest.gate(n.gate);
  quest.give(n.give);
  quest.give(n.take, -1);
  const cs = box.querySelector('.cs');
  cs.replaceChildren();
  const choice = (label, go) => {
    const b = document.createElement('button');
    b.textContent = call(label);
    b.onclick = () => (go === '$end' ? close() : go?.make ? show(go.make()) : typeof go === 'function' ? (close(), go()) : show(go === '$start' ? d.start || 's' : go));
    cs.append(b);
  };
  const plus = id === (d.start || 's') && !d.only && !d.noExtra ? offers.map((f) => f(p)).filter(Boolean).map((o) => [o.label, o.node]) : []; // only＝よその選択肢を足さない会話（店・独楽など）
  // 足す選択肢は、「ほかの話」や別れの前に入れる
  const base = n.c || [],
    out = new Set(), // 同じ言葉で同じ先へ行く選択肢は、1つだけ出す
    back = base.findIndex((c) => c[0] === 'ほかの話'),
    cut = back >= 0 ? back : Math.max(base.length - 1, 0);
  for (const c of [...base.slice(0, cut), ...(n.more?.() || []), ...((!d.only && !d.noExtra && town.more?.(d, id, p)) || []), ...plus, ...base.slice(cut)]) {
    if (c[2]?.if != null) {
      const ok = quest.cond(c[2].if, { hour: hourNow(), who: p.id });
      if (ok !== true) continue;
    }
    const same = c[0] + '→' + c[1];
    if (typeof c[1] === 'string' && out.has(same)) continue;
    out.add(same);
    if (typeof c[1] === 'string' && c[1][0] !== '$' && !d.nodes[c[1]]) {
      quest.note('行き先の無い選択肢', d.id + '→' + c[1]);
      continue;
    }
    choice(c[0], c[1]);
  }
  if (n.end || !cs.childElementCount) choice('閉じる', '$end');
  cs.firstElementChild?.focus({ preventScroll: true });
  box.scrollTop = 0;
}
function close() {
  open = null;
  bus.emit('talk.end', {}); // 予定の場所へ戻す（people/cast.js）
  box.hidden = true;
}

export { close };
// 置き物の場面にいる人へ、離れた所からでも話しかける（手ほどき）
export function withId(id) {
  const p = extra.find((q) => q.id === id && !q.hidden?.());
  if (p && !open && p.pos().distanceTo(U.uEye.value) < 9) start(p);
  return !!open;
}
// 出ている吹き出しを消す（部屋の出入り）
export const hush = () => {
  for (const b of live.splice(0)) b.el.remove();
};
// 吹き出し：人の頭の上に出す。同時に TALK.bubbles まで、TALK.bubbleSec 秒で消える
const live = [];
export function bubble(p, text, name) {
  const old = live.findIndex((b) => b.p === p); // 同じ人の前の言葉は、消してから
  if (old >= 0) live.splice(old, 1)[0].el.remove();
  if (live.length >= TALK.bubbles) live.shift().el.remove();
  const el = document.createElement('div');
  el.className = 'bubble';
  el.textContent = call(text);
  if (name) el.prepend(Object.assign(document.createElement('b'), { textContent: name }));
  bubbles.append(el);
  live.push({ p, el, w: el.offsetWidth / 2 + 6, until: performance.now() + TALK.bubbleSec * 1000 });
}

let hourNow = () => 12;
export const clock = (f) => (hourNow = f);
const V = new THREE.Vector3();
export function tick(now, eye, cam) {
  const at = eye.room || eye;
  let best = null,
    bd = rest ? 0 : TALK.reach;
  for (const o of seen.values()) o.live = false;
  const cands = eye.room ? inside() : [...cast.near.filter((n) => n.d < TALK.reach * 3).map(fromCast), ...extra];
  for (const p of cands) {
    if (p.hidden?.()) continue;
    const q = p.pos(),
      d = hypot(q.x - at.x, q.z - at.z);
    if (d < bd) (best = p), (bd = d);
  }
  if (!best && !eye.room) // 名前のある人がいなければ、物語の人、通行人の順
    for (const f of sources) {
      for (const p of f()) {
        if (p.hidden?.()) continue;
        const q = p.pos(),
          d = hypot(q.x - eye.x, q.z - eye.z) - (p.r || 0); // r＝広い所そのものが相手の時の、その広さ（kikimimi.js）
        if (d < bd) (best = p), (bd = d);
      }
      if (best) break;
    }
  if (best !== near) {
    near = best;
    btn.textContent = near ? near.label || (near.verb || '話す') + '　' + near.name : ''; // label＝場所が相手の時の、することの言葉
  }
  btn.hidden = !near || !!open || !L;
  if (open && open.p.pos().distanceTo(V.set(at.x, open.p.pos().y, at.z)) > TALK.reach * 2.5 + (open.p.r || 0)) close(); // 離れたら閉じる
  for (let i = live.length - 1; i >= 0; i--) {
    const b = live[i];
    if (now > b.until || b.p.hidden?.()) {
      b.el.remove();
      live.splice(i, 1);
      continue;
    }
    V.copy(b.p.pos()).y += b.p.up ?? 2.0; // up＝頭の上の高さ（座っている人・童は低い）
    V.project(cam);
    const off = V.z > 1 || Math.abs(V.x) > 1.1 || Math.abs(V.y) > 1.1;
    b.el.hidden = off;
    if (!off) b.el.style.transform = `translate(${round(Math.max(b.w, Math.min(innerWidth - b.w, (V.x * 0.5 + 0.5) * innerWidth)))}px,${round((-V.y * 0.5 + 0.5) * innerHeight)}px) translate(-50%,-100%)`;
  }
}
