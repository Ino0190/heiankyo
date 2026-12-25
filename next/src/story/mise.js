import * as clock from '../environment/clock.js';
import * as bus from '../core/bus.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
/* 市の売り買いと贈り物。売り子に話しかけて、米か布で品と替える。釣った魚は、魚を売る店が引き取る。名前のある人には、持ち物を1日に1度贈れる。
   値と言葉は、今の版の HEIAN_BAG_PRICE・HEIAN_BAG_TALK のまま。贈れるのは PRICE にある品と魚・貝などだけで、頼みごとの品は出さない */
const PRICE = { 菜: ['米', 1], 餅: ['米', 1], 塩: ['米', 1], 干魚: ['米', 1], 生魚: ['米', 1], 海藻: ['米', 1], 菓子: ['米', 1], 土器: ['米', 1], 醤: ['米', 1], 針: ['米', 1], 油: ['米', 2], 櫛: ['米', 2], 紙: ['米', 2], 筆: ['米', 2], 墨: ['米', 2], 薬: ['米', 2], 糸: ['米', 2], 綿: ['米', 3], 沓: ['米', 3], 布: ['米', 3], 染: ['布', 1], 絹: ['布', 2], 香: ['布', 2], 綾: ['布', 3], 錦: ['布', 4], 鞍: ['布', 5], 太刀: ['布', 6] },
  FISH = ['鮎', '鮒', 'ハヤ'],
  FOOD = new Set(['米', '菜', '餅', '塩', '干魚', '生魚', '海藻', '菓子', '醤', '栗', ...FISH]),
  CLOTH = new Set(['布', '染', '絹', '綾', '錦', '綿', '糸', '沓']),
  GIFT = new Set([...Object.keys(PRICE), ...FOOD, ...CLOTH, '蛤の貝', '桜貝', '子安貝', '銭']);
const SAY = {
  shop: ['何にするかね', '見ていきな。米でも布でもよいぞ', 'よい品だろう'],
  sold: ['まいど', '助かるよ', 'よい買い物だ'],
  food: ['まあ、ありがたい。今夜の膳がにぎやかになる', 'これはうれしい。家の者と分けよう'],
  cloth: ['布を？　これで衣が繕える', 'なんと、こんな良い物を'],
  other: ['われに？　大事に使わせてもらう', 'ほう、珍しい物を'],
  kid: ['わあ、いいの？', 'うれしい、鉄の童！'],
  no: ['今日はもう十分いただいた', '気持ちだけで十分だ'],
  hamaguriF: ['まあ、きれいな蛤。貝合わせの片割れを探さなくては', '内側に絵を描いてもらいましょう。うれしいこと'],
  hamaguri: ['蛤の殻か。貝合わせに使う物だな', '女房衆に持っていけば喜ぶぞ'],
  sakuraKid: ['桜貝だ！ 桜の花びらみたい', 'わあ、うすい紅色。宝物にする！'],
  sakura: ['桜貝か。浜の物がよう流れてきたものだ', '小さいが、よい色だ'],
  koyasu: ['子安貝！ 南の海の貝だ。これは珍しい', '竹取の翁の話に出てくる、あの燕の子安貝か'],
  zeni: ['寛平の銭か。市でもめったに見ん', '銭か。米のほうが使い道はあるが、ありがたく'],
};
const KEY = 'heian2-gift';
let S = { day: 0, who: [], ...JSON.parse(localStorage.getItem(KEY) || '{}') };
const has = (n, k = 1) => (quest.items()[n] || 0) >= k,
  cnt = (n, k) => n + (k > 1 ? k : '');
function deals(w) {
  const o = [];
  if (w === '米') o.push([['布', 1], ['米', 3]]);
  else if (PRICE[w]) o.push([PRICE[w], [w, 1]]);
  if (w === '干魚' || w === '生魚') for (const f of FISH) if (has(f)) o.push([[f, 1], ['米', f === '鮎' ? 2 : 1]]);
  if (has('銭') && PRICE[w]?.[0] === '米' && PRICE[w][1] <= 2) o.push([['銭', 1], [w, 1]]);
  if (has('子安貝')) o.push([['子安貝', 1], ['布', 2]]);
  return o;
}
const bag = () => {
  const l = Object.entries(quest.items()).filter(([n, k]) => k > 0 && GIFT.has(n));
  return '（持ち物：' + (l.map(([n, k]) => n + k).join('・') || 'なし') + '）';
};
const say = (p, t, c) => talk.begin(p, { id: 'mise', only: true, title: p.name, start: 's', nodes: { s: { t, c } } });
function shop(p, w, t = SAY.shop) {
  const line = [].concat(t)[Math.floor(Math.random() * [].concat(t).length)];
  say(p, line + '\n' + bag(), [
    ...deals(w)
      .filter(([g]) => has(...g))
      .map(([g, r]) => [
        r[0] === w ? `${cnt(...r)}を買う（${g[0]}${g[1]}）` : `${g[0]}を渡す（${r[0]}${r[1]}）`,
        () => {
          for (let i = 0; i < g[1]; i++) quest.give(g[0], -1, true);
          for (let i = 0; i < r[1]; i++) quest.give(r[0], 1, true);
          bus.emit('sfx', { k: 'mise' });
          bus.emit('notice', { t: `${cnt(...r)}を手に入れた` });
          shop(p, w, SAY.sold);
        },
      ]),
    ['またな', '$end'],
  ]);
}
function gift(p) {
  const it = Object.entries(quest.items()).filter(([n, k]) => k > 0 && GIFT.has(n)).sort((a, b) => b[1] - a[1]);
  say(p, '何を贈ろうか', [...it.slice(0, 5).map(([n]) => [`${n}を贈る`, () => handOver(p, n)]), ['やめておく', '$end']]);
}
function handOver(p, n) {
  quest.give(n, -1, true);
  S.who.push(p.id);
  localStorage.setItem(KEY, JSON.stringify(S));
  const f = /女|母|姫|尼|刀自/.test((p.who || '') + p.name),
    kid = /童|丸/.test((p.who || '') + p.name),
    t = n === '蛤の貝' ? (f ? SAY.hamaguriF : SAY.hamaguri) : n === '桜貝' ? (kid ? SAY.sakuraKid : SAY.sakura) : n === '子安貝' ? SAY.koyasu : n === '銭' ? SAY.zeni : kid ? SAY.kid : FOOD.has(n) ? SAY.food : CLOTH.has(n) ? SAY.cloth : SAY.other;
  bus.emit('sfx', { k: 'mise' });
  bus.emit('notice', { t: `${n}を贈った` });
  bus.emit('note', { t: `${p.name}に${n}を贈った。` });
  say(p, t, [['またな', '$end']]);
}
export function load() {
  talk.offer((p) => {
    const w = p.who === '売り子' && [].concat(p.ware || [])[0];
    if (w && (PRICE[w] || w === '米')) return { label: '品を見せてもらう', node: () => shop(p, w) };
    if (!p.id || p.setpiece) return null;
    if (S.day !== clock.now().day) S = { day: clock.now().day, who: [] };
    return !S.who.includes(p.id) && Object.keys(quest.items()).some((n) => GIFT.has(n)) ? { label: '持ち物から贈る', node: () => gift(p) } : null;
  });
}
export const info = () => ({ ...S });
