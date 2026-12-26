/* 知らせの受け渡し。ある機能が「こうなった」と知らせ、ほかの機能がそれを受けて自分の仕事をする。
   知らせる側は、だれが受けるかを知らない（土蜘蛛は「跳んだ」と知らせるだけで、音・住人・砂煙・カメラはそれぞれが受ける）。
   ほかの機能の中の状態を直接書き換えたくなったら、代わりにここで知らせる。

   知らせの一覧（足したらここにも書く）
   hour        { h }           時刻が変わった（environment/light.js）
   talk.start  { id, setpiece, body, pos } 話し始めた（story/talk.js）。body＝名前のある人のほか（通行人・場面の人・物語の人）の、形を置いた場所
   talk.end    { id }          話し終えた（story/talk.js）
   scene.take  { who }         置き物の場面がこの人を使う。いつもの場所には出さない（story/setpiece.js）
   scene.free  { who }         場面が終わった。いつもの場所に戻す（story/setpiece.js）
   quest.set   { key, value }  頼みごとの進み具合が変わった（story/quest.js）
   quest.gate  { id }          門の許しが出た（story/quest.js）
   quest.item  { name, n }     品をもらった・渡した（story/quest.js）
   sfx         { k, x, z, v }  音を鳴らす。k は environment/sound.js の SFX の名前、x,z は鳴る所、v は大きさ（省くと、その場で普通の大きさ）
   note        { who, id, t }  聞いた言葉・したことを、聞き書き帳に書く（who が無ければ鉄の童がしたこと。story/talk.js ほか → story/kikigaki.js）
   heard       { t, who }     町の声が聞こえた（story/voices.js → 噂を集める story/kikigaki.js）
   deed        { k, v }       したことを数える（v があれば種類。各遊び → story/jisseki.js）
   iku         { name, spawn, look } 幕の間に、その場所へ移る（story/monban.js → story/chizu.js）
   tomaru      {}              門衛に止められた（story/monban.js → 歩いて行く途中なら、そこで終わる）
   butsukaru   { x, z }        走っていて、物に正面からぶつかった（player/controls.js → player/butsukaru.js）
   notice      { t }           画面の上に短く出す（story/carry.js → story/questlist.js） */
const ears = new Map();
export function on(type, fn) {
  if (!ears.has(type)) ears.set(type, []);
  ears.get(type).push(fn);
}
export function emit(type, data = {}) {
  for (const fn of ears.get(type) || []) fn(data);
}
