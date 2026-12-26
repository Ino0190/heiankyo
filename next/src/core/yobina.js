/* 呼び名：町の人は、いまの姿で呼ぶ。鞠の童の時は「鉄の童」を「鞠の童」に、土蜘蛛の時は「土蜘蛛」に、体の言い回しも言い替える。
   表は今の版の HEIAN_CALL・HEIAN_ROBOT_SWAP（data/dou_mari.bin.gz・dou_kumo.bin.gz に入っている）。どの姿でもない時は、文をそのまま返す */
import { en, tr } from './eigo.js';
let who = 'tin',
  word = '',
  swap = null;
const RE = /鉄の(童子|童|子|者|旦那|人形)/g,
  MORE = { '鉄の足でも落とすか': '鞠が、鞠を落としたか', 'ゼンマイ': '息', '鉄の足': '丸い足' };
// k＝tin・mari・kumo
export function use(k, table) {
  who = k;
  word = k === 'mari' ? '鞠' : k === 'kumo' ? '土蜘蛛' : '';
  swap = table;
}
export function callJa(t) {
  if (!word || typeof t !== 'string') return t;
  if (swap?.[t]) return swap[t].ja ?? swap[t];
  if (who === 'kumo') return t.replace(RE, word).replaceAll('鉄の君', word); // 「童」は付けない（今の版の heianRobotCallJa）
  for (const k in MORE) t = t.replaceAll(k, MORE[k]);
  return t.replace(RE, (m, k) => word + 'の' + k).replaceAll('鉄の君', word + 'の君');
}
// 英語の呼び名（今の版の heianRobotCallEn）。鞠の童は Balloon Girl、土蜘蛛は Tsuchigumo
const EN = /\b([Ii])ron (Child|child|Kid|kid|Boy|boy|one|One|sir|Sir|thing|mister)\b|Tetsu-no-Warawa/g;
const callEn = (t) =>
  t.replace(EN, (m, i, k) =>
    who === 'kumo' ? 'Tsuchigumo' : k === undefined ? 'Mari-no-Warawa' : (i === 'I' ? 'Balloon ' : 'balloon ') + (/^(child|kid|boy)$/i.test(k) ? (k[0] < 'a' ? 'Girl' : 'girl') : k),
  );
// 画面に出す文。英語の時は訳してから、呼び名を替える
export function call(t) {
  if (!en || typeof t !== 'string') return callJa(t);
  return word && swap?.[t]?.en ? callEn(swap[t].en) : word ? callEn(tr(t)) : tr(t);
}
export const kind = () => who;
