import * as stage from '../player/play-camera.js';
import { THREE, sin, cos, hypot, min, max, floor, clamp, lerp, col, PI, abs } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import { scene } from '../presentation/scatter.js';
import { bodies, nearShape, variants, standY } from '../people/body.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
import { act as pose, mari as balloon } from '../player/sugata.js';
import { wallAt } from '../world/solid.js';
import { openAt } from '../world/water.js';
/* 蹴鞠：西朝集堂の東で、昼の間、官人6人が鞠を回している。輪に入ると、こちらへ来た鞠を、落ちてくる時に合わせて蹴り返す。
   場所・時刻・回し方・間合い・台詞は、今の版の蹴鞠（HEIAN_KEMARI・heianKemariRingStep）のまま。長さは m に直した
   見物の官人（頼みごと「鞠の会」の入口）は town.js の MORE */
const COURT_X = -39, COURT_Z = 526,
  R = [5, 4.2], // 6人の輪
  SLOT = [6, 5], // こちらが入る所
  HOURS = [9, 16.5],
  DRAW = 160,
  NEAR = 12;
// early＝蹴れる始まり（鞠の道のりの割合）、grace＝遅れてよい秒、sweet＝「よい」になる秒
const X = { early: 0.82, grace: 0.55, sweet: 0.16, toMe: 0.4, toMeDur: 1.7, drop: 2.4, hitAt: 0.2, leave: 3.4 };
const TALK = {
  join: ['おう、入れ入れ。落とすでないぞ', '鉄の童も蹴るか。よし、輪に入れ'],
  good: ['見事！', 'よう蹴った', 'ありゃ、上手いのう', 'なかなかうまいではないか'],
  drop: ['あっ', '惜しい', '鉄の足でも落とすか'],
  early: '早い早い。落ちてくるのを待て',
  late: '鞠が落ちてきたところで蹴るのだ',
  leave: ['またおいで', '楽しかったぞ'],
  count: { 10: '十まで続いたぞ', 20: '二十！　今日は調子がよい', 30: '三十！　これは珍しい' },
};
let CX=COURT_X, CZ=COURT_Z;
const GATHER = { count:4, radius:4.4, hours:[7,17.5], speed:1.7, max:14 };
const ROBE = [0x8f2f2a, 0x24405f, 7692359, 5860176, 7753839, 9071935],
  ME = ROBE.length; // K.h・K.to の「自分」
const rnd = Math.random,
  pick = (a) => a[floor(rnd() * a.length)];

const ui = document.createElement('div');
ui.innerHTML = `<style>
#kemariBtn,#kemariBring{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(248px + env(safe-area-inset-bottom));min-height:48px;padding:0 22px;background:#2f6a8f;border-radius:24px;font-size:18px;box-shadow:0 2px 12px rgba(0,0,0,.35)}
#kemariBox{position:fixed;left:50%;transform:translateX(-50%);top:calc(76px + env(safe-area-inset-top));width:min(360px,calc(100% - 24px));padding:10px 16px 14px;background:rgba(30,18,14,.88);border-radius:8px;z-index:5;pointer-events:none}
#kemariBox.now{outline:3px solid #ffd27a}#kemariBox div{display:flex;justify-content:space-between;align-items:baseline;min-height:34px;font-size:18px}
#kemariBox b{font-size:24px;color:#f2e4b4}#kemariBox p{position:relative;height:12px;margin:6px 0 0;border-radius:4px;background:rgba(255,255,255,.16)}
#kemariBox p *{position:absolute;top:0;bottom:0}#kemariBox i{background:rgba(110,190,120,.35)}#kemariBox u{background:#6ebe78}#kemariBox s{width:16px;height:16px;top:-2px!important;margin-left:-8px;border-radius:50%;background:#fff}
#kemariKeys{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(14px + env(safe-area-inset-bottom));width:min(420px,calc(100% - 24px));display:flex;gap:8px;z-index:5}
#kemariKeys button{flex:1;min-height:60px;font-size:18px;background:rgba(30,18,14,.88)}#kemariKeys button:first-child{flex:2.4;font-size:22px;background:#2f6a8f;touch-action:none}
#kemariBox[hidden],#kemariKeys[hidden],#kemariKeys button[hidden],#kemariBring[hidden]{display:none}
@media (max-width:600px){#kemariBtn,#kemariBring{left:calc(50% - 65px);padding:0 16px;font-size:16px;white-space:nowrap}}
</style><button id="kemariBtn" hidden>輪に入って蹴る</button><button id="kemariBring" hidden>鞠を出して輪を作る</button><section id="kemariBox" hidden aria-label="蹴鞠"><div><b aria-live="polite"></b><span></span></div><p><i></i><u></u><s></s></p></section><div id="kemariKeys" hidden><button>蹴る</button><button>輪を出る</button></div>`;
document.body.append(ui);
const $ = (q) => ui.querySelector(q),
  btn = $('#kemariBtn'),
  bringBtn = $('#kemariBring'),
  box = $('#kemariBox'),
  keys = $('#kemariKeys'),
  count = $('#kemariBox b'),
  cue = $('#kemariBox span'),
  meter = $('#kemariBox p'),
  [zone, sweet, dot] = meter.children,
  [kickBtn, outBtn] = keys.children;

let P = null,
  court = null,
  guests = null,
  pickup = null,
  ball = null,
  K = null, // 鞠の動き { kind: self|pass|drop, h＝蹴る人, to＝受ける人, t0, dur, hi＝上がる高さ, … }
  t = 0,
  J = null, // 輪に入っている間だけ { on: walk|in, x, z, rally, best, mine }
  eyeNow = null,
  footAt = -9;
const place = (i) => (i === ME ? J : P[i]);
// 蹴る足の先。自分は、足もとが画面に入るように少し前で受ける
const footOf = (p, me) => {
  const dx = CX - p.x,
    dz = CZ - p.z,
    l = hypot(dx, dz) || 1,
    k = (me ? 1.1 : 0.6) / l;
  return { x: p.x + dx * k, z: p.z + dz * k };
};
function roster(count, palette) {
  return palette.slice(0,count).map((color,i)=>{
    const m=bodies(nearShape('官',i%variants('官')),1), k=col(color);
    m.geometry.attributes.iW.set([0,1,0,0]);
    m.geometry.attributes.iC.set([k.r,k.g,k.b,4]);
    const p={m,x:0,z:0,v:new THREE.Vector3()};
    p.say={pos:()=>p.v,hidden:()=>!m.visible};
    return p;
  });
}
function build() {
  if (!court) {
    court=roster(ROBE.length,ROBE);
    court.forEach((p,i)=>{
      const a=i*PI/3;
      p.x=COURT_X+cos(a)*R[0];
      p.z=COURT_Z+sin(a)*R[1];
    });
  }
  P=court;
  if(ball)return;
  ball = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), new THREE.MeshLambertMaterial({ color: 14207397 }));
  ball.castShadow = true;
  scene.add(ball);
}
const pickupOpen = h => h>=GATHER.hours[0] && h<GATHER.hours[1];
const canBring=(eye,h)=>!!(eye?.walk&&!eye.room&&!eye.ride&&!eye.fly&&!balloon()&&!talk.isOpen()&&
  pickupOpen(h)&&abs(eye.x)<560&&eye.z>-695&&eye.z<685&&!document.body.matches('.playing,.riding,.indoors'));
function bring() {
  if(J||pickup||!canBring(eyeNow,clock.now().hour))return;
  const eye=eyeNow;
  const blocked=(x,z)=>wallAt(x,z)||openAt(x,z)||abs(standY(x,z)-standY(eye.x,eye.z))>.4;
  const around=(x,z,a,d)=>[x+sin(a)*d,z+cos(a)*d];
  const routes=[];
  let center=null;
  for(let k=0;k<8&&!center;k++){
    const a=eye.yaw+PI+k*PI/4;
    const [x,z]=around(eye.x,eye.z,a,4.8);
    if(blocked(x,z)||Array.from({length:16},(_,i)=>around(x,z,i*PI/8,4.7)).some(([px,pz])=>blocked(px,pz)))continue;
    routes.length=0;
    for(let i=0;i<GATHER.count;i++){
      const h=a+PI/4+i*PI/2;
      const [tx,tz]=around(x,z,h,GATHER.radius);
      const far=[16,14,12,10].find(d=>{
        for(let r=GATHER.radius;r<=d;r+=.75)if(blocked(...around(x,z,h,r)))return false;
        return !blocked(...around(x,z,h,d));
      });
      if(!far)break;
      const [sx,sz]=around(x,z,h,far);
      routes.push({tx,tz,sx,sz});
    }
    if(routes.length===GATHER.count)center=[x,z];
  }
  if(!center){bus.emit('notice',{t:'もう少し広い所で鞠を出そう'});return;}
  if(!ball)build();
  court.forEach(p=>p.m.visible=false);
  guests??=roster(GATHER.count,[0x6b5a7a,0x5b6f4b,0x7a5c3c,0x4f5f6b]);
  P=guests;
  [CX,CZ]=center;
  P.forEach((p,i)=>{
    Object.assign(p,routes[i],{x:routes[i].sx,z:routes[i].sz});
  });
  pickup={phase:'gather',since:t};
  K=null;
  J={on:'gather',x:eye.x,z:eye.z,rally:0,best:0,mine:0,fb:'官人が集まっています',fbAt:t};
  footAt=-9;
  document.body.classList.add('playing');
  talk.pause(true);
}
function walkGuests(dt) {
  const out=pickup.phase==='leave';
  let ready=true;
  for(const p of P){
    const dx=(out?p.sx:p.tx)-p.x,dz=(out?p.sz:p.tz)-p.z,dist=hypot(dx,dz);
    const speed=GATHER.speed,step=min(dist,dt*speed);
    if(dist>.02){p.x+=dx/dist*step;p.z+=dz/dist*step;ready=false;}
    p.v.set(p.x,standY(p.x,p.z),p.z);
    const yaw=dist>.02?Math.atan2(dx,dz):Math.atan2(CX-p.x,CZ-p.z);
    p.m.setMatrixAt(0,M.compose(p.v,Q.setFromAxisAngle(UP,yaw),ONE));
    p.m.instanceMatrix.needsUpdate=true;
    p.m.frustumCulled=false;
    const a=p.m.geometry.attributes;
    a.iW.array[0]=dist>.02?speed:0;
    a.iC.array[3]=3;
    a.iW.needsUpdate=a.iC.needsUpdate=true;
    p.m.visible=true;
  }
  if (!ready && t-pickup.since<GATHER.max)return;
  if(out) {
    P.forEach(p=>p.m.visible=false);
    pickup=null;
    CX=COURT_X;CZ=COURT_Z;P=court;K=null;
    return;
  }
  pickup.phase='play';
  J.on='in';
  P.forEach(p=>{
    p.x=p.tx;p.z=p.tz;
    const a=p.m.geometry.attributes;
    a.iW.array[0]=0;a.iC.array[3]=4;
    a.iW.needsUpdate=a.iC.needsUpdate=true;
  });
  K={kind:'serve',h:ME,to:ME,t0:t,dur:1,n:0,k:0,hi:0};
  say(0,'おや、鞠か。どれ、まろも');
}
const sfx = (k, p, v) => bus.emit('sfx', { k, x: p.x, z: p.z, v });
const say = (i, text) => talk.bubble(P[i].say, text);

// ── 鞠を回す ──
function step() {
  if(K?.kind==='serve')return;
  const inR = J?.on === 'in';
  if (K && !inR && (K.h === ME || K.to === ME)) K = null;
  K ||= { h: 0, to: 0, kind: 'self', t0: t, dur: 0.9, n: 1, k: 2, prev: -1, hi: 2 };
  for (let guard = 0; guard < 30; guard++) {
    if (K.kind === 'pass' && K.to === ME) {
      if (t <= K.t0 + K.dur + X.grace) break;
      const f = footOf(J, true),
        a = rnd() * PI * 2;
      J.rally = 0;
      sfx('kemari.drop', f);
      say(floor(rnd() * P.length), J.early === K.t0 ? TALK.early : rnd() < 0.5 ? TALK.late : pick(TALK.drop));
      Object.assign(K, { kind: 'drop', h: ME, t0: t, dur: X.drop, from: f, rest: { x: f.x + cos(a) * 0.9, z: f.z + sin(a) * 0.9 } });
      break;
    }
    if (t <= K.t0 + K.dur) break;
    const t0 = K.t0 + K.dur;
    if (t - t0 < 0.3) sfx('kemari.kick', ball.position);
    if (K.kind === 'drop') {
      // いちばん近い人が拾って、また始める
      const d = P.map((p) => hypot(p.x - K.rest.x, p.z - K.rest.z)),
        j = d.indexOf(min(...d));
      Object.assign(K, { h: j, to: j, kind: 'self', t0, dur: 0.9, n: 1, k: 1 + floor(rnd() * 2), prev: -1, hi: 1.8, from: null });
      continue;
    }
    if (K.kind === 'pass') Object.assign(K, { prev: K.h, h: K.to, n: 0, k: 1 + floor(rnd() * 3) });
    K.n++;
    if (inR) best(++J.rally);
    if (K.n <= K.k) Object.assign(K, { kind: 'self', to: K.h, t0, dur: 0.8 + rnd() * 0.25, hi: 1.6 + rnd(), from: null });
    else {
      let j = K.h;
      if (inR && K.prev !== ME && rnd() < X.toMe) j = ME;
      else while (j === K.h || j === K.prev) j = floor(rnd() * P.length);
      Object.assign(K, { kind: 'pass', to: j, t0, dur: (j === ME ? X.toMeDur : 1.5) + rnd() * 0.4, hi: 3 + rnd() * 1.5, from: null });
    }
  }
}
function draw() {
  const ph = clamp((t - K.t0) / K.dur, 0, 1),
    b = ball.position;
  if(K.kind==='serve'){
    const f=footOf(J,true);
    b.set(f.x,standY(f.x,f.z)+.18,f.z);
  } else if (K.kind === 'drop') {
    const u = t - K.t0,
      m = min(1, u / 1.2),
      o = min(1, u / 1.1),
      x = lerp(K.from.x, K.rest.x, m),
      z = lerp(K.from.z, K.rest.z, m);
    b.set(x, standY(x, z) + 0.18 + abs(sin(o * PI * 2)) * 0.3 * (1 - o), z);
  } else {
    const a = K.from || footOf(place(K.h), K.h === ME),
      c = footOf(place(K.to), K.to === ME),
      x = lerp(a.x, c.x, ph),
      z = lerp(a.z, c.z, ph),
      late = K.kind === 'pass' && K.to === ME ? max(0, t - K.t0 - K.dur) : 0;
    b.set(x, standY(x, z) + 0.4 + sin(PI * ph) * K.hi - min(0.22, late), z);
  }
  P.forEach((p, i) => {
    const self = K.kind === 'self',
      up = i === K.h && K.kind !== 'drop' && ph < 0.35 ? sin((PI * ph) / 0.35) : 0,
      go = up * (self ? 0.4 : 0.8) + (!self && K.kind === 'pass' && i === K.to && ph > 0.6 ? sin((min(1, (ph - 0.6) / 0.4) * PI) / 2) * 0.5 : 0),
      dx = CX - p.x,
      dz = CZ - p.z,
      l = hypot(dx, dz),
      x = p.x + (dx / l) * go,
      z = p.z + (dz / l) * go;
    p.v.set(x, standY(x, z), z);
    p.m.setMatrixAt(0, M.compose(p.v, Q.setFromAxisAngle(UP, Math.atan2(b.x - x, b.z - z)), ONE));
    p.m.instanceMatrix.needsUpdate = true;
    p.m.computeBoundingSphere();
    p.m.geometry.attributes.iW.array[3] = up * (self ? 0.8 : 1.15);
    p.m.geometry.attributes.iW.needsUpdate = true;
  });

}
const M = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  UP = new THREE.Vector3(0, 1, 0),
  ONE = new THREE.Vector3(1, 1, 1);

// ── 輪に入る・蹴る・出る ──
function best(n) {
  J.best = max(J.best, n);
  if (quest.get('kemari_kai') >= 1 && n > quest.get('km_best')) quest.set('km_best=' + n); // 若成に習い始めてからの数が、頼みごとの条件になる
  if (TALK.count[n]) say(K.to === ME ? floor(rnd() * P.length) : K.to, TALK.count[n]);
  if (n === 10 && !quest.get('km_nuno')) (quest.set('km_nuno=1'), quest.give('布')); // 初めて十続いた礼（今の版と同じ）
}
function join() {
  if (J || pickup || !eyeNow) return;
  const a0 = Math.atan2((eyeNow.z - CZ) / SLOT[1], (eyeNow.x - CX) / SLOT[0]),
    a = PI / 6 + Math.round((a0 - PI / 6) / (PI / 3)) * (PI / 3); // 人と人の間で、いちばん近い所
  J = { on: 'walk', x: CX + cos(a) * SLOT[0], z: CZ + sin(a) * SLOT[1], rally: 0, best: 0, mine: 0, fb: '', fbAt: -9 };
  document.body.classList.add('playing');
  talk.pause(true);
}
function leave() {
  if (J.on === 'in') say(floor(rnd() * P.length), pick(TALK.leave));
  if (J.best) bus.emit('deed', { k: 'kemari', top: J.best });
  if (J.best) bus.emit('note', { t: `蹴鞠の輪に入った。いちばん続いたのは${J.best}度。` });
  J = null;
  box.hidden = keys.hidden = true;
  stage.end('kemari');
  document.body.classList.remove('playing');
  talk.pause(false);
  if(pickup){
    pickup.phase='leave';
    pickup.since=t;
    ball.visible=false;
  }
}
function kick() {
  if (J?.on !== 'in' || J.kick) return;
  footAt = t;
  J.kickYaw = Math.atan2(ball.position.x-eyeNow.x,ball.position.z-eyeNow.z);
  if(K.kind==='serve'){
    const {x,z}=ball.position;
    J.kick={j:0,from:{x,z},good:true,msg:'どうぞ'};
    return;
  }
  const end = K.t0 + K.dur,
    note = (s) => Object.assign(J, { fb: s, fbAt: t });
  if (K.kind !== 'pass' || K.to !== ME) return;
  if (t < K.t0 + K.dur * X.early) {
    J.early = K.t0;
    return note('早い！');
  }
  const good = abs(t - end) < X.sweet;
  let j = floor(rnd() * P.length);
  if (j === K.h) j = (j + 1) % P.length;
  const from = {x:ball.position.x, z:ball.position.z};
  J.kick = { j, from, good, msg:good ? 'よい！' : t < end ? '少し早い' : '少し遅い' };
}
function contact() {
  const {j, from, good, msg} = J.kick;
  J.kick = null;
  const b = ball.position;
  Object.assign(K, { kind:'pass', prev: K.h, h: ME, to: j, t0: t, dur: 1.5 + rnd() * 0.4, hi: 3 + rnd() * 1.5, from });
  J.mine++;
  sfx('kemari.mine', b);
  const hit = TALK.count[J.rally + 1];
  if (hit || (good && rnd() < 0.75)) sfx('oh', b, hit ? 1 : 0.75);
  Object.assign(J, {fb:msg, fbAt:t});
  best(++J.rally);
  if (good && !TALK.count[J.rally] && rnd() < 0.6) say(j, pick(TALK.good));
}
btn.onclick = join;
bringBtn.onclick = bring;
kickBtn.onpointerdown = kick;
outBtn.onclick = () => J && leave();
addEventListener(
  'keydown',
  (e) => {
    if (e.target.tagName === 'INPUT') return;
    if(e.code==='KeyK'&&!e.repeat&&!bringBtn.hidden){
      e.preventDefault();e.stopImmediatePropagation();
      bring();
      return;
    }
    if (J && ['Space', 'Enter', 'KeyF'].includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) kick();
    } else if (J && e.code === 'Escape') leave();
    else if (!J && e.code === 'KeyF' && !btn.hidden) join();
    else return;
    e.stopPropagation();
  },
  true,
);
function panel() {
  box.hidden = keys.hidden = kickBtn.hidden = false;
  const come = K.kind === 'pass' && K.to === ME,
    f = (t - K.t0) / K.dur,
    now = come && f >= X.early,
    span = 1.35,
    pc = (v) => (clamp(v / span, 0, 1) * 100).toFixed(1) + '%',
    put = (e, a, b) => ((e.style.left = pc(a)), (e.style.width = pc(b - a)));
  count.textContent = J.rally ? J.rally + ' 続いた！' : J.best ? '最高 ' + J.best : '';
  cue.textContent = K.kind==='serve' ? '最初の鞠を蹴る' : t - J.fbAt < 1.1 ? J.fb : K.kind === 'drop' ? '落とした…' : now ? '今！' : come ? '来るぞ' : '';
  box.classList.toggle('now', now);
  meter.style.visibility = come ? '' : 'hidden';
  if (come) {
    put(zone, X.early, 1 + X.grace / K.dur);
    put(sweet, 1 - X.sweet / K.dur, 1 + X.sweet / K.dur);
    dot.style.left = pc(f);
  }
}
export function tick(dt, eye) {
  eyeNow = eye;
  const h = clock.now().hour;
  bringBtn.hidden=!!(J||pickup||!canBring(eye,h)||hypot(eye.x-COURT_X,eye.z-COURT_Z)<NEAR);
  if(pickup){
    t+=min(dt,.1);
    btn.hidden=true;
    if(J&&(!eye.walk||eye.room||eye.ride||eye.fly||!pickupOpen(h)||hypot(eye.x-J.x,eye.z-J.z)>X.leave))leave();
    if(pickup.phase!=='play'){
      walkGuests(dt);
      if(pickup?.phase==='gather'){
        box.hidden=keys.hidden=false;
        kickBtn.hidden=true;
        box.classList.toggle('now',false);
        count.textContent='蹴鞠';
        cue.textContent='官人が集まっています';
        meter.style.visibility='hidden';
      }
      if(pickup?.phase!=='play')return;
    }
  }
  const d = hypot(eye.x - CX, eye.z - CZ),
    on = !!pickup || d < (eye.fly || eye.y != null ? 700 : DRAW) && h >= HOURS[0] && h < HOURS[1];
  if (!on || (J && !eye.walk)) {
    if (J) leave();
    if (P) for (const p of P) p.m.visible = false;
    if (ball) ball.visible = false;
    btn.hidden = true;
    if (!on) return;
  }
  if (!P) build();
  for (const p of P) p.m.visible = true;
  ball.visible = true;
  if(!pickup)t += min(dt, 0.1);
  if (J?.on === 'walk') {
    const dx = J.x - eye.x,
      dz = J.z - eye.z,
      l = hypot(dx, dz),
      s = min(l, dt * 5);
    if (l > 0.02) ((eye.x += (dx / l) * s), (eye.z += (dz / l) * s));
    else {
      J.on = 'in';
      say(floor(rnd() * P.length), pick(TALK.join));
    }
  } else if (J && hypot(eye.x - J.x, eye.z - J.z) > X.leave) {leave();if(pickup)return;} // 歩いて離れたら、輪を出る
  if (J?.kick && t-footAt >= .22) contact();
  if (!J?.kick) step();
  draw();
  if (J) {
    // 目で鞠を追う
    const b = ball.position,
      dx = b.x - eye.x,
      dz = b.z - eye.z,
      far = hypot(dx, dz),
      k = min(1, dt * 4),
      turn = Math.atan2(-dx, -dz) - eye.yaw;
    if (far > 1.6) eye.yaw += Math.atan2(sin(turn), cos(turn)) * k;
    eye.pitch += (clamp(Math.atan2(b.y - standY(eye.x, eye.z) - 1.6, far), -0.55, 0.32) - eye.pitch) * k;
    if (J.on === 'in') {
      stage.play('kemari', b.x, b.y, b.z, box);
      const action = t-footAt;
      pose({clip:action<.62?'kemari':'idle', t:action, yaw:action<.62?J.kickYaw:Math.atan2(dx,dz), fix:true});
      panel();
    }
  }
  btn.hidden = !!J || !eye.walk || d > NEAR || talk.isOpen();
}
quest.word('kemariIn', () => J?.on === 'in'); // 町の声の条件：輪に入って蹴っている間
export const info = () => ({ pickup:pickup?.phase, guests:pickup?P.length:0, on: J?.on, rally: J?.rally, best: J?.best, mine: J?.mine, kind: K?.kind, toMe: K?.kind === 'pass' && K.to === ME, left: K && K.t0 + K.dur - t, ball: ball?.position.toArray() });
