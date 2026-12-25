/* 呼び名：町の人は、いまの姿で呼ぶ。鞠の童の時は「鉄の童」を「鞠の童」に、体の言い回しも言い替える。
   表は今の版の HEIAN_CALL・HEIAN_ROBOT_SWAP（data/dou_mari.bin.gz に入っている）。どの姿でもない時は、文をそのまま返す */
let word = '',
  swap = null;
const RE = /鉄の(童子|童|子|者|旦那|人形)/g,
  MORE = { '鉄の足でも落とすか': '鞠が、鞠を落としたか', 'ゼンマイ': '息', '鉄の足': '丸い足' };
export function use(w, table) {
  word = w;
  swap = table;
}
export function call(t) {
  if (!word || typeof t !== 'string') return t;
  if (swap?.[t]) return swap[t].ja ?? swap[t];
  for (const k in MORE) t = t.replaceAll(k, MORE[k]);
  return t.replace(RE, (m, k) => word + 'の' + k).replaceAll('鉄の君', word + 'の君');
}
export const kind = () => (word ? 'mari' : 'tin');
