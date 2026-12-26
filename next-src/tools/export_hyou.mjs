/* 小さな表を、今の版から書き出す：都の年表と節目の日・門衛が守る所と言葉・門の楼上の説明（data/hyou.json）
   使い方: node tools/export_hyou.mjs <今の版のフォルダ> data
   今の版の index.html に書いてある表（const 名前=…）を、そのまま読む。文や日付はここで変えない */
import fs from 'node:fs';
const [now, out] = process.argv.slice(2),
  s = fs.readFileSync(`${now}/CadKit/index.html`, 'utf8');
function read(name) {
  const k = [`const ${name}=`, `,${name}=`].map((q) => [s.indexOf(q), q.length]).find((q) => q[0] >= 0);
  if (!k) throw new Error(`今の版に ${name} がありません`);
  let d = 0,
    q = null,
    j = k[0] + k[1];
  const i = j;
  for (; ; j++) {
    const c = s[j];
    if (q) c === '\\' ? j++ : c === q && (q = null);
    else if ('"\'`'.includes(c)) q = c;
    else if ('[{('.includes(c)) d++;
    else if (']})'.includes(c)) d--;
    else if (c === ';' && !d) break;
  }
  return new Function(`return ${s.slice(i, j)}`)();
}
const r = {
  nenpyo: read('HEIAN_TIMELINE'),
  fushi: read('HEIAN_JUMPS'),
  last: +/HEIAN_JUMP_MAX_Y=(\d+)/.exec(s)[1], // この年より先へは進まない（町の話がまだ無い）
  mon: read('HEIAN_QUEST_ZONES').map((q) => ({ gate: q.gate, who: q.who, t: q.t, at: [q.minX, q.minZ, q.maxX, q.maxZ].map((v) => v / 10) })),
  rou: read('HEIAN_GATE_DECK').card,
};
fs.writeFileSync(`${out}/hyou.json`, JSON.stringify(r));
console.log('年表', r.nenpyo.length, '節目', r.fushi.length, '守る所', r.mon.length, '楼', Object.keys(r.rou));
