/* 毎フレームの仕事の一覧。何を・何msおきに・どの条件で動かすかは、ここに登録した物だけで決まる。
   新しい機能が毎フレーム何かをしたいときは、main.js の一覧に every() で1行足す（各ファイルの中で間引きを書かない）。
   どの仕事に何msかかっているかは heian.ticks() で見られる（前と後で比べる）。 */
const jobs = [];
// name: 名前（ticks() に出る）、ms: 何msおきに動かすか（0 = 毎フレーム）、fn(f): 仕事、when(): false の間は動かさない
export function every(name, ms, fn, when = null) {
  jobs.push({ name, ms, fn, when, last: -1e9, n: 0, sum: 0, max: 0 });
}
// 1つの仕事がつまずいても、ほかの仕事と描画は続ける。つまずいた仕事の名と中身は、同じ物につき1度だけ知らせる
const told = new Map();
export function tell(name, e) {
  const k = name + '：' + (e?.message ?? e),
    n = told.get(k) || 0;
  told.set(k, n + 1);
  if (!n) console.error('仕事がつまずきました：' + name, e);
}
export const troubles = () => Object.fromEntries(told); // つまずいた仕事と、その回数
// f = { now, dt, eye, cam, zoom, far }。main.js の frame() が1回ずつ呼ぶ
// only: この名前の仕事だけ動かす（部屋の中にいる間）
export function run(f, only) {
  for (const j of jobs) {
    if (only && !only.has(j.name)) continue;
    if (j.when && !j.when()) continue;
    if (f.now - j.last < j.ms) continue;
    j.last = f.now;
    const t = performance.now();
    try {
      j.fn(f);
    } catch (e) {
      tell(j.name, e);
    }
    const c = performance.now() - t;
    j.n++;
    j.sum += c;
    if (c > j.max) j.max = c;
  }
}
// この名前の仕事のほかを動かす、という指定（見どころめぐり）
export const except = (names) => new Set(jobs.map((j) => j.name).filter((n) => !names.includes(n)));
// 仕事ごとの、動いた回数・1回の平均ms・いちばん長かったms
export const report = () => jobs.map((j) => ({ name: j.name, every: j.ms, runs: j.n, avg: +(j.sum / (j.n || 1)).toFixed(3), max: +j.max.toFixed(2) }));
