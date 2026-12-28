// 童の体：鉄の童と鞠の童の形と動きを書き出す。今の版のフォルダには何も書かない
// EXPORT_CLIPS=dance0,fueLoop のように名前を渡すと、書き出し済みの体に、その動きだけを入れ直す
// 使い方: node tools/export_dou.mjs <今の版のフォルダ> <next-src/data> <tin か maru-a か spider>  → data/dou_tin.bin.gz・data/dou_mari.bin.gz・data/dou_kumo.bin.gz
// 仕組み: 今の版を動かし、歩く・踊る・お辞儀などの姿勢を1コマずつ取らせて、部品ごとの動き（3行4列）を読む
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { chromium } from 'playwright-core';
const ROBOT = process.argv[4] || 'tin', // tin＝鉄の童、maru-a＝鞠の童、spider＝土蜘蛛
  [root, out] = process.argv.slice(2, 4).map((p) => path.resolve(p));
fs.mkdirSync(out, { recursive: true });
const T = { '.html': 'text/html;charset=utf-8', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.css': 'text/css' };
const server = http.createServer((q, r) => {
  if (q.method === 'PUT') {
    const f = path.join(out, path.basename(decodeURIComponent(q.url))),
      s = fs.createWriteStream(f, { flags: f.endsWith('.bin') ? 'a' : 'w' });
    q.pipe(s);
    return s.on('finish', () => r.end('ok'));
  }
  let p = path.join(root, path.normalize(decodeURIComponent(q.url.split('?')[0])));
  if (p.endsWith(path.sep)) p += 'index.html';
  if (!p.startsWith(root) || !fs.existsSync(p)) {
    r.writeHead(404);
    return r.end();
  }
  if (p.endsWith(path.join('CadKit', 'index.html'))) {
    // 中の変数に触れるように、描画の入口に1行だけ足して渡す（ファイルは変えない）
    // 公開用（詰めた形）と手元の元の形（function animate(){ のあと改行・requestAnimationFrame は次の行）の両方に合わせる
    const html = fs.readFileSync(p, 'utf8'),
      key = ['function animate(){requestAnimationFrame(animate);', 'function animate(){\n requestAnimationFrame(animate);', 'function animate(){\n  requestAnimationFrame(animate);'].find((k) => html.includes(k));
    if (!key) throw new Error('animate() の書き方が変わっています。export.mjs の key を今の書き方に合わせてください');
    r.writeHead(200, { 'content-type': T['.html'] });
    return r.end(
      html.replace(
        key,
        () =>
          'window.__X=c=>eval(c);{const rr=renderer.render.bind(renderer);renderer.render=(s,c)=>{if(!window.__noR)rr(s,c)}}function animate(){if(window.__hold)return;requestAnimationFrame(animate);',
      ),
    );
  }
  r.writeHead(200, { 'content-type': T[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(r);
});
await new Promise((r) => server.listen(+process.env.EXPORT_PORT || 0, r));
const base = `http://localhost:${server.address().port}`,
  exe =
    process.env.CHROME ||
    [
      '/usr/bin/google-chrome',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
    ].find((f) => fs.existsSync(f));
// EXPORT_PROFILE に Chrome の保存先を渡すと、生成した建物を2回目から使い回せる（番地が変わると使えないので EXPORT_PORT も同じにする）
const b = await chromium.launchPersistentContext(process.env.EXPORT_PROFILE || '', {
  viewport: { width: 1280, height: 720 },
  executablePath: exe,
  args: [
    '--mute-audio',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--disable-gpu-watchdog',
    `--js-flags=--max-old-space-size=${process.env.EXPORT_HEAP || 4096} --expose-gc`, // 焼き込みが合わない（今の版の形を直した）ときはページで生成し直すので EXPORT_HEAP=16000 などにする
  ],
});
const ctx = b,
  p = await ctx.newPage();
p.setDefaultTimeout(0);
p.on('pageerror', (e) => console.log('今の版のエラー', String(e).slice(0, 300)));
if (process.env.EXPORT_LOG) p.on('console', (m) => /HEIAN_|CADKIT_/.test(m.text()) && console.log('  ', m.text().slice(0, 160)));
p.on('crash', () => {
  console.log('メモリ不足で落ちました。ほかのアプリを閉じて、もう一度動かしてください');
  process.exit(1);
}); // 幅が狭いと今の版がスマホ用の処理に入り、終わらない
// 公開版は three.js などを同梱しているので外へは読みに行かない。手元の元の版は配布元から読むので、EXPORT_CDN=1 のときだけ通す
if (!process.env.EXPORT_CDN)
  await ctx.route(
    (u) => u.hostname !== 'localhost' && /^http/.test(u.protocol),
    (r) => r.abort(),
  );
await ctx.addInitScript(() => {
  // 建物を作り直した時、自動操作のブラウザだと今の版の検査が起動を止めるので、ふつうのブラウザとして開く（export.mjs と同じ）
  Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
  localStorage.setItem('heian-quality', 'high');
  window.__noR = true;
});
console.log('今の版を起動しています（1〜3分）');
const ONLY = (process.env.EXPORT_CLIPS || '').split(',').filter(Boolean); // 書き出し済みの体に、この名前の動きだけを入れ直す
let f;
if (ONLY.length) {
  // 動きだけの時は、都を建てずに、今の版の中のロボットだけを作る（メモリが少なくてすむ）
  await p.goto(base + '/CadKit/index.html');
  f = p.mainFrame();
  await p.waitForTimeout(5000);
  console.log('ロボットだけを作る', await f.evaluate(async (id) => {
    if (id === 'tin') await __X('ensureOCCT')(); // 鉄の童は、形の計算から作る
    else await __X(id === 'spider' ? 'heianRobotLoadSpiderFile' : 'heianRobotLoadMaruFile')();
    window.__id = id;
    return __X('(d=>{const p=heianRobotPayloadOf(d),r=createHeianTinRobotRuntime(p?{baked:p,robot:d.id}:{forceOCCT:true,robot:d.id});return[!!p,r&&r.robotId]+""})(heianRobotDef(window.__id))');
  }, ROBOT));
} else {
await p.goto(base + '/heiankyo/index.html?robot=' + (ROBOT === 'spider' ? 'tin' : ROBOT));
for (let i = 0; await p.evaluate(() => document.getElementById('walkButton')?.disabled ?? true); i++) {
  await p.waitForTimeout(3000);
  if (i % 10 === 9) console.log('  待っています', await p.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 160)));
}
f = p.frames().find((f) => /CadKit/.test(f.url()));
await p.evaluate(() => document.getElementById('walkButton').click());
for (let i = 0; i < 30; i++) {
  await p.waitForTimeout(2000);
  const left = await f.evaluate(() => {
    __X('heianEdgeJobs').length = 0;
    return __X('heianLaterJobs.length');
  });
  if (!left && i > 5) break;
} // 後から置かれる小物や塀を待つ
// 土蜘蛛は、初めから選んで開くと起動が終わらないことがあるので、鉄の童で開いてから替える
if (ROBOT === 'spider')
  console.log('土蜘蛛に替える', await f.evaluate(async () => {
    const a = await __X('heianRobotLoadSpiderFile')();
    for (let i = 0; i < 30; i++) {
      const r = await __X('heianRobotSwap')('spider');
      if (r.ok) return JSON.stringify([a, r]);
      window.__why = r;
      await new Promise((q) => setTimeout(q, 1000));
    }
    return JSON.stringify([a, window.__why]);
  }));
}
await f.evaluate(() => {
  window.__hold = true;
});
await p.waitForTimeout(3000);
const r = await f.evaluate(async (only) => {
  const X = (q) => __X(q),
    T = X('THREE'),
    rt = X('heianTinRobotRuntime'),
    J = X('joints'),
    maru = /^maru/.test(rt.robotId),
    kumo = rt.robotId === 'spider';
  rt.setVisible(true);
  // 曲がる部品（胴・腕・脚）は、今の版では頂点ごとに曲げている。曲げ方は、部品に沿った t（0〜1）だけで決まるので、
  // t を6か所に分けた動きを取っておき、描く時に間をつなぐ（people/dou.js）
  X('(window.__bs=new Map(),applyBendDeform=(b,bs)=>{window.__bs.set(b,bs)},clearBendDeform=()=>{})');
  const K = 6,
    B = rt.robotBodies.filter((b) => !b.robotHidden),
    rest = B.map((b) => {
      const g = b.mesh.geometry;
      return { p: Float32Array.from(g.userData.bendRest?.p || g.attributes.position.array), n: Float32Array.from(g.userData.bendRest?.n || g.attributes.normal.array) };
    }),
    bend = B.map((b) => {
      for (const j of J) for (const q of j.soft || []) if (q.bend && q.idxs.includes(b.colorIdx)) return { a: new T.Vector3(...q.bend.a), d: new T.Vector3(...q.bend.b).sub(new T.Vector3(...q.bend.a)) };
      return null;
    }),
    slot = [];
  let slots = 0;
  bend.forEach((q) => (slot.push(slots), (slots += q ? K : 1)));
  // 同じ t の面にある3点と、面の向きから、その t の動きを求める
  const probe = bend.map((q) => {
    if (!q) return null;
    const w = q.d.clone().normalize(),
      u = new T.Vector3(1, 0, 0).cross(w).lengthSq() > 0.01 ? new T.Vector3(1, 0, 0).cross(w).normalize() : new T.Vector3(0, 0, 1).cross(w).normalize(),
      v = w.clone().cross(u),
      rp = [],
      rn = [],
      base = [];
    for (let k = 0; k < K; k++) {
      const c = q.a.clone().addScaledVector(q.d, k / (K - 1));
      for (const o of [c, c.clone().add(u), c.clone().add(v)]) rp.push(...o.toArray()), rn.push(...w.toArray());
      base.push(new T.Matrix4().makeBasis(u, v, w).setPosition(c).invert());
    }
    return { rp: new Float32Array(rp), rn: new Float32Array(rn), P: new Float32Array(rp.length), N: new Float32Array(rn.length), base };
  });
  const row = (e) => [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]];
  const pose = (a) => {
    for (const j of J) j.angle = a[j.name] || 0;
    window.__bs.clear();
    X('applyPose')();
  };
  let bentN = 0;
  const mat = (b, i) => {
    const q = probe[i],
      bs = window.__bs.get(b);
    if (!q) return row(b.mesh.matrix.elements);
    if (!bs) return Array.from({ length: K }, () => row(b.mesh.matrix.elements)).flat();
    bentN++;
    X('bendDeformArray')(q.rp, q.P, q.rn, q.N, bs);
    return Array.from({ length: K }, (_, k) => {
      const g = (o) => new T.Vector3().fromArray(q.P, k * 9 + o * 3),
        c = g(0),
        w = new T.Vector3().fromArray(q.N, k * 9);
      return row(new T.Matrix4().makeBasis(g(1).sub(c), g(2).sub(c), w).setPosition(c).multiply(q.base[k]).elements);
    }).flat();
  };
  const frames = [],
    shot = (a, lift = 0) => {
      if (only && !only.includes(Object.keys(clips).pop())) return frames.push(0);
      pose(a);
      const vis = B.map((b) => b.mesh.visible);
      frames.push(B.flatMap((b, i) => {
        if (!vis[i]) return Array(probe[i] ? 12 * K : 12).fill(0);
        const m = mat(b, i);
        for (let k = 7; k < m.length; k += 12) m[k] += lift;
        return m;
      }));
    },
    clips = {},
    mix = (a, b, u) => {
      const o = {};
      for (const n of new Set([...Object.keys(a), ...Object.keys(b)])) o[n] = (a[n] || 0) + ((b[n] || 0) - (a[n] || 0)) * u;
      return o;
    },
    ease = (u) => u * u * (3 - 2 * u);
  const keyed = (name, D, extra = {}) => {
    const fps = 12,
      n = Math.max(2, Math.round(D.dur * fps) + 1),
      at = frames.length;
    clips[name] = { at, n, dur: D.dur, hold: D.hold || 0, spin: D.spin || 0, ...extra };
    for (let i = 0; i < n; i++) {
      const t = (i / (n - 1)) * D.dur,
        K = D.keys;
      let k = 0;
      while (k < K.length - 2 && t >= K[k + 1][0]) k++;
      const [t0, a0, l0] = K[k],
        [t1, a1, l1] = K[k + 1],
        u = ease(Math.min(1, Math.max(0, (t - t0) / (t1 - t0 || 1)))),
        a = mix(a0, a1, u);
      if (D.stretchK) for (const q in a) if (/伸縮$/.test(q)) a[q] *= D.stretchK;
      shot(a, l0 + (l1 - l0) * u);
    }
  };
  shot({});
  clips.idle = { at: 0, n: 1, dur: 1 };
  // 歩き・スキップ：段ごとの角度を、1周32コマに開く
  const still = (name, a) => {
    clips[name] = { at: frames.length, n: 1, dur: 1 };
    shot(a);
  };
  // くり返す動き：終わりの0.8秒で、始めの姿へ寄せる
  const around = (name, L, f) => {
    const n = Math.round(L * 12);
    clips[name] = { at: frames.length, n, dur: L, loop: true };
    for (let i = 0; i < n; i++) {
      const t = (i / n) * L,
        u = Math.max(0, (t - L + 0.8) / 0.8);
      shot(u ? mix(f(t), f(t - L), ease(u)) : f(t));
    }
  };
  const kumoClips = () => {
    // 土蜘蛛：歩き（壁と屋根で使う。歩幅は今の版の startGait の倍率）
    const S = rt.gaitSteps,
      up = { 脚上げ: 1.65, 脚振り: 1.7, 膝: 1.4, 本体振り: 1.35, 本体かしげ: 1.35 },
      A = S.map((q) => Object.fromEntries(Object.entries(q.angles || {}).map(([n, v]) => [n, v * (Object.entries(up).find((u) => n.endsWith(u[0]))?.[1] || 1)]))),
      n = 24;
    clips.walk = { at: frames.length, n, dur: 0.82, loop: true };
    for (let i = 0; i < n; i++) {
      const t = (i / n) * A.length,
        k = Math.floor(t);
      shot(mix(A[k], A[(k + 1) % A.length], t - k));
    }
    // 六輪で走る姿（車輪は描く時に回す）
    const D = X('HEIAN_SPIDER_DRIVE'),
      d = {};
    for (const [q, v] of Object.entries(rt.driveSteps[0].angles)) d[q] = q === 'ルート上下' ? 0 : /脚上げ$/.test(q) ? D.legUp : /膝$/.test(q) ? D.knee : /サス$/.test(q) ? D.sus : v;
    still('drive', d);
    still('hang', { ...X('heianSpiderLegAngles')(30, -22, 2), 顔上下: 6, 右腕開き: 18, 左腕開き: 18, 右肘: -40, 左肘: -40 }); // 糸で降りる
    still('blink', { 目閉じ: 5 });
    still('smile', { 目笑い: 5 });
    // しぐさ：今の版の式に、時刻を渡して読む
    const acts = (name, dur, f, extra = {}, fps = 12) => {
      const m = Math.round(dur * fps) + 1;
      clips[name] = { at: frames.length, n: m, dur, hold: 0, spin: 0, ...extra };
      for (let i = 0; i < m; i++) shot(f((i / (m - 1)) * dur) || {});
    };
    for (const k of ['jump', 'pray', 'bow', 'wave', 'sit', 'fue', 'peace']) {
      const def = X('heianRobotActDef')(rt, k);
      if (!def) continue;
      acts(k, def.dur, (t) => {
        rt.action = { name: k, def, t0: 0, k: 1 };
        rt.posePin = { t };
        const a = X('heianSpiderActionAngles')(rt, { t, heading: 0 });
        rt.action = rt.posePin = null;
        return a;
      }, { hold: def.hold || 0 });
    }
    // 踊り：爪を鳴らす・手首を回す動きは、heianSpiderActionAngles のほうで足している。速いので、細かく取る
    acts('dance0', 8, (t) => {
      const keep = X('heianRobotDance'),
        def = X('heianDanceMoveDef')(X('heianDanceMoves')()[0]);
      window.__dt = t;
      X('(heianRobotDance={spiderPin:Math.min(window.__dt,7.9999)},0)');
      rt.action = { name: 'dance', def, t0: 0, k: 1 };
      const a = X('heianSpiderActionAngles')(rt, { t, heading: 0 });
      rt.action = null;
      window.__keep = keep;
      X('(heianRobotDance=window.__keep,0)');
      return a;
    }, { tune: 0 }, 24);
    // 笛を吹いている間：左右と前後のゆれ・指の動き。始めと終わりをつないで、くり返せるようにする
    around('fueLoop', 6.4, (t) => {
      const def = { ...X('heianRobotActDef')(rt, 'fue'), dur: (t + 64) * 2 };
      rt.action = { name: 'fue', def, t0: 0, k: 1 };
      rt.posePin = { t: t + 64 };
      const a = X('heianSpiderActionAngles')(rt, { t: t + 64, heading: 0 });
      rt.action = rt.posePin = null;
      return a;
    });
    // 立っている時の身ぶり
    const vis = rt.moving;
    ['step', 'look', 'expression', 'twist', 'squat'].forEach((kind, i) => {
      const dur = kind === 'step' ? 2.6 : 2;
      acts('rest' + i, dur, (t) => {
        rt.moving = false;
        rt.action = rt.stopDrive = null;
        rt.idleGesture = { kind, t0: 100 - Math.min(t, dur * 0.999), dur };
        rt.idleNext = 1e9;
        return X('heianSpiderIdleAngles')(rt, 100);
      });
    });
    rt.idleGesture = null;
    rt.moving = vis;
  };
  if (kumo) kumoClips();
  else for (const [name, S0] of [['walk', rt.gaitStepsFine || rt.gaitSteps], ['run', rt.skipSteps]]) {
    const S = maru ? X('heianMaruLightSteps')(name === 'run' ? 'skip' : 'walk', S0) : S0,
      dur = S.map((q) => q.dur || 0.1),
      sum = dur.reduce((a, b) => a + b, 0),
      at = frames.length,
      n = 32;
    for (let i = 0; i < n; i++) {
      let t = (i / n) * sum,
        k = 0;
      while (k < S.length - 1 && t >= dur[k]) t -= dur[k++];
      shot(mix(S[k].angles || {}, S[(k + 1) % S.length].angles || {}, t / dur[k]));
    }
    clips[name] = { at, n, dur: +sum.toFixed(3), loop: true };
  }
  if (!kumo) {
  still('hover', maru ? X('HEIAN_MARU_HOVER_POSE') : X('HEIAN_HOVER_POSE'));
  still('fly', X('HEIAN_FLY_POSE'));
  still('blink', { 目閉じ: 5 });
  for (const k of ['jump', 'pray', 'bow', 'wave', 'sit', 'fue', 'kemari', 'peace', 'lift', 'crash', 'climb']) keyed(k, X('heianRobotActDef')(rt, k));
  // 笛を吹いている間のゆれ（今の版の heianRobotActionState の式）
  around('fueLoop', 12.982, (t) => {
    const D = X('heianRobotActDef')(rt, 'fue'),
      a = { ...D.keys[1][1] },
      add = (n, v) => (a[n] = (a[n] || 0) + v),
      S = Math.sin,
      br = S(t * 1.96);
    add('胴左右', S(t * 2.42) * 4);
    add('胴ひねり', S(t * 2.42 + 1) * 4);
    add('腰前屈', (br * 0.5 + 0.5) * 5);
    add('首前後', br * 1.5);
    add('首左右', S(t * 2.42 + 0.5) * 1.5);
    add('左肘曲げ', S(t * 9.1) * 1.6);
    add('右肘曲げ', S(t * 7.3 + 1) * 1.6);
    if (D.stretchK) for (const q in a) if (/伸縮$/.test(q)) a[q] *= D.stretchK;
    return a;
  });
  const moves = X('heianDanceMoves')();
  moves.forEach((m, i) => keyed('dance' + i, X('heianDanceMoveDef')(m), { tune: m.tune ?? i, fan: X('heianDanceMoveDef')(m).fan || null }));
  }
  pose({});
  if (only) return { id: rt.robotId, slots, clips, frames, part: true };
  // 形
  const geo = B.map((b, i) => {
      const g = b.mesh.geometry,
        c = g.attributes.color?.array,
        m = b.mesh.material.color.toArray(),
        P = rest[i].p,
        ix = g.index ? Array.from(g.index.array) : Array.from({ length: P.length / 3 }, (_, k) => k),
        col = new Uint8Array(P.length);
      for (let k = 0; k < P.length; k++) {
        const v = (c ? c[k] : 1) * m[k % 3];
        col[k] = Math.round(Math.sqrt(Math.min(1, Math.max(0, v))) * 255);
      }
      const e = b.mesh.material.emissive;
      const q = bend[i],
        at = Array.from({ length: P.length / 3 }, (_, k) => slot[i] + (q ? Math.min(1, Math.max(0, new T.Vector3(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]).sub(q.a).dot(q.d) / q.d.lengthSq())) * (K - 1) : 0));
      return { at, slot: slot[i], keys: q ? K : 1, name: b.name, n: P.length / 3, p: Array.from(P), q: Array.from(rest[i].n), c: Array.from(col), ix, glow: e ? e.getHex() : 0, rough: b.mesh.material.roughness, metal: b.mesh.material.metalness, tone: b.mesh.userData.tone?.kind || '', opt: b.mesh.userData.tone?.opt || null };
    }),
    box = new T.Box3();
  B.forEach((b) => b.mesh.visible && (b.mesh.updateMatrixWorld(true), box.expandByObject(b.mesh)));
  const H = window.__heianRobotBounds?.();
  const low = [1e9, -1e9];
  B.forEach((b, i) => {
    if (!b.mesh.visible) return;
    const e = b.mesh.matrix.elements, p = rest[i].p;
    for (let k = 0; k < p.length; k += 3) {
      const y = e[1] * p[k] + e[5] * p[k + 1] + e[9] * p[k + 2] + e[13];
      low[0] = Math.min(low[0], y);
      low[1] = Math.max(low[1], y);
    }
  });
  return { id: rt.robotId, slots, clips, frames, geo, H, low, bentN, tunes: maru ? X('HEIAN_DANCE_TUNES_MARU') : kumo ? X('HEIAN_DANCE_TUNES_SPIDER') : null, swap: maru ? X('HEIAN_ROBOT_SWAP').maru : kumo ? X('HEIAN_ROBOT_SWAP').spider : null, wheels: kumo ? rt.wheelRigs.map((w) => ({ key: w.key, p: [w.spin.p].flat().length === 3 ? [...w.spin.p] : w.spin.p.toArray(), d: Array.isArray(w.spin.d) ? w.spin.d : w.spin.d.toArray() })) : null, re: String(X('HEIAN_CALL_RE_JA')) };
}, ONLY.length ? ONLY : null);
if (r.part) patch(r);
else
// 詰める：頭に説明（JSON）、続けて 番地・色・頂点・法線・コマ
{
  // 同じ頂点（場所・向き・色が同じ）は1つにまとめる。形は変わらない
  const lim = r.geo.reduce((a, g) => g.p.reduce((b, v) => Math.max(b, Math.abs(v)), a), 0);
  for (const g of r.geo) {
    const seen = new Map(),
      to = [],
      p = [],
      q = [],
      c = [],
      at = [];
    for (let i = 0; i < g.n; i++) {
      const P = [0, 1, 2].map((k) => g.p[i * 3 + k]),
        Q = [0, 1, 2].map((k) => g.q[i * 3 + k]),
        C = [0, 1, 2].map((k) => g.c[i * 3 + k]),
        key = [...P.map((v) => Math.round((v / lim) * 32767)), ...Q.map((v) => Math.round(v * 40)), ...C].join();
      let j = seen.get(key);
      if (j == null) seen.set(key, (j = p.length / 3)), p.push(...P), q.push(...Q), c.push(...C), at.push(g.at[i]);
      to.push(j);
    }
    Object.assign(g, { n: p.length / 3, p, q, c, at, ix: g.ix.map((i) => to[i]).filter((v, i, a) => ((i = i - (i % 3)), a[i] !== a[i + 1] && a[i + 1] !== a[i + 2] && a[i] !== a[i + 2])) });
  }
  const nv = r.geo.reduce((s, g) => s + g.n, 0),
    ni = r.geo.reduce((s, g) => s + g.ix.length, 0),
    m = lim,
    pos = new Int16Array(nv * 3),
    nor = new Int8Array(nv * 3),
    col = new Uint8Array(nv * 3),
    bone = new Uint16Array(nv),
    idx = new Uint32Array(ni);
  let v = 0,
    k = 0;
  r.geo.forEach((g, b) => {
    for (let i = 0; i < g.n * 3; i++) (pos[v * 3 + i] = Math.round((g.p[i] / m) * 32767)), (nor[v * 3 + i] = Math.round(g.q[i] * 127)), (col[v * 3 + i] = g.c[i]);
    for (let i = 0; i < g.n; i++) bone[v + i] = Math.round(g.at[i] * 256);
    for (const i of g.ix) idx[k++] = i + v;
    v += g.n;
  });
  const fr = new Float32Array(r.frames.flat()),
    head = Buffer.from(JSON.stringify({ id: r.id, unit: m, nv, ni, slots: r.slots, bones: r.geo.map((g) => ({ name: g.name, n: g.n, slot: g.slot, keys: g.keys, glow: g.glow, rough: g.rough, metal: g.metal, tone: g.tone, ...(r.id === 'spider' && g.opt && { opt: g.opt }) })), clips: r.clips, frames: r.frames.length, low: r.low, height: r.H?.height, tunes: r.tunes, swap: r.swap, wheels: r.wheels })),
    pad = Buffer.alloc((4 - (head.length % 4)) % 4, 32),
    body = Buffer.concat([Buffer.from(new Uint32Array([head.length + pad.length]).buffer), head, pad, ...[idx, fr, pos, bone].map((a) => Buffer.from(a.buffer)), Buffer.from(nor.buffer), Buffer.from(col.buffer)]),
    name = r.id === 'tin' ? 'dou_tin' : r.id === 'spider' ? 'dou_kumo' : 'dou_mari';
  fs.writeFileSync(path.join(out, name + '.bin.gz'), zlib.gzipSync(body, { level: 9 }));
  console.log(name, '頂点', nv, '三角形', ni / 3, 'コマ', r.frames.length, '曲げた部品', r.bentN, '高さ', r.H, r.low, JSON.stringify(Object.fromEntries(Object.entries(r.clips).map(([k, c]) => [k, [c.n, c.dur]]))), r.re, r.geo.filter((g) => g.glow).map((g) => g.name + g.glow.toString(16)).join(' '));
}
function patch(r) {
  const name = r.id === 'tin' ? 'dou_tin' : r.id === 'spider' ? 'dou_kumo' : 'dou_mari',
    file = path.join(out, name + '.bin.gz'),
    a = zlib.gunzipSync(fs.readFileSync(file)),
    hl = a.readUInt32LE(0),
    H = JSON.parse(a.subarray(4, 4 + hl).toString()),
    S = H.slots * 48,
    f0 = 4 + hl + H.ni * 4,
    list = [];
  if (r.slots !== H.slots) throw new Error('部品の数が違います。EXPORT_CLIPS なしで書き出し直してください');
  for (let i = 0; i < H.frames; i++) list.push(a.subarray(f0 + i * S, f0 + (i + 1) * S));
  const tail = a.subarray(f0 + H.frames * S);
  for (const k of ONLY) {
    const c = r.clips[k],
      old = H.clips[k];
    if (!c) throw new Error(k + ' という動きはありません');
    if (old) {
      list.splice(old.at, old.n);
      for (const q of Object.values(H.clips)) if (q.at > old.at) q.at -= old.n;
    }
    H.clips[k] = { ...c, at: list.length };
    for (let i = 0; i < c.n; i++) list.push(Buffer.from(new Float32Array(r.frames[c.at + i]).buffer));
    console.log(name, k, 'コマ', c.n, '秒', c.dur);
  }
  H.frames = list.length;
  const head = Buffer.from(JSON.stringify(H)),
    pad = Buffer.alloc((4 - (head.length % 4)) % 4, 32);
  fs.writeFileSync(file, zlib.gzipSync(Buffer.concat([Buffer.from(new Uint32Array([head.length + pad.length]).buffer), head, pad, a.subarray(4 + hl, f0), ...list, tail]), { level: 9 }));
}
await b.close();
server.close();
process.exit(0);
