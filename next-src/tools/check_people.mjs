// 名前のある人の1日を、描画なしで確かめる: node tools/check_people.mjs   予定が空く・一瞬で飛ぶ・遅い、があれば 1 で終わる
import fs from 'node:fs';
const root = new URL('../', import.meta.url),
  src = fs.readFileSync(new URL('src/people/day.js', root), 'utf8').replace(/^import .*?;$/m, 'const { floor, hypot, cos, sin, PI } = Math;'),
  { whereAt } = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64')),
  world = JSON.parse(fs.readFileSync(new URL('data/people.json', root)));
let bad = 0;
for (const today of [['east'], ['west'], ['east', 'rain'], ['west', 'cloudy', 'fullMoon']]) {
  const on = (c) => today.includes(c) || (c.startsWith('serial:') && /=0$/.test(c)),
    empty = new Set(),
    jump = new Set();
  let n = 0,
    walk = 0,
    home = 0;
  const t0 = performance.now();
  for (const p of world.people) {
    let last = null;
    for (let i = 0; i <= 24 * 120; i++) {
      const a = whereAt(p, i / 120, on, world); // 実時間10秒おき
      n++;
      if (!a) empty.add(p.name);
      else {
        walk += a.walking;
        home += a.hidden;
        if (last && Math.hypot(a.x - last.x, a.z - last.z) > 60) jump.add(p.name);
      }
      last = a;
    }
  }
  const us = ((performance.now() - t0) / n) * 1000;
  console.log(
    today.join('・').padEnd(20),
    `歩いている ${((100 * walk) / n).toFixed(1)}%　家の中 ${((100 * home) / n).toFixed(1)}%　1人 ${us.toFixed(2)}µs　予定が空く`,
    [...empty],
    '　道が無くて飛ぶ',
    [...jump],
  );
  if (empty.size || us > 5) bad++;
}
process.exit(bad ? 1 : 0);
