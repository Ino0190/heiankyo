// 手元で開く: node tools/serve.mjs → http://localhost:8080
// /legacy/〜 は今の版の台詞・人物・頼みごとのファイル（読むだけ。写さない）。場所は環境変数 HEIAN_LEGACY、無ければ ../平安京/terrain か ../heiankyo/terrain（このリポジトリ）
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'),
  legacy = path.resolve(process.env.HEIAN_LEGACY || ['平安京', 'heiankyo'].map((d) => path.join(root, '..', d, 'terrain')).find((d) => fs.existsSync(d)) || '.'),
  T = { '.html': 'text/html;charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
export const server = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]),
    lg = ['/legacy/', '/heiankyo/terrain/'].find((s) => u.startsWith(s)),
    [base, rest] = lg ? [legacy, u.slice(lg.length)] : [root, u];
  let p = path.join(base, path.normalize(rest));
  if (p.endsWith(path.sep)) p += 'index.html';
  if (!p.startsWith(base) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) {
    r.writeHead(404);
    return r.end();
  }
  r.writeHead(200, { 'content-type': T[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(p).pipe(r);
});
if (process.argv[1] === fileURLToPath(import.meta.url)) server.listen(8080, '127.0.0.1', () => console.log('http://localhost:8080'));
