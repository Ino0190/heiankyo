import * as clock from '../environment/clock.js';
import * as quest from './quest.js';
/* 占い：陰陽師の六壬の式盤と、僧・祝・陰陽師に頼む「わたしの世の今日」
   盤の立て方（cast）・盤の絵（board）・読みの文は、今の版の heianRikujinCast・heianRikujinFigure・heianRikujinText・heianDialogFn.omenYo のまま
   式盤は、都の日と刻から立つ。「わたしの世の今日」は、遊んでいる人の今日の日付から読む */
const JD1 = 2049817, // 通しの1日目のユリウス日（hyakki.js と同じ）
  B = '子丑寅卯辰巳午未申酉戌亥',
  KAN = '甲乙丙丁戊己庚辛壬癸';
// prettier-ignore
const RJ={B:"子丑寅卯辰巳午未申酉戌亥",S:"甲乙丙丁戊己庚辛壬癸",BE:[4,2,0,0,2,1,1,2,3,3,2,4],KI:[2,4,5,7,5,7,8,10,11,1],SHO:["神后","大吉","功曹","太衝","天罡","太一","勝光","小吉","伝送","従魁","河魁","登明"],DAYN:[1,0,11,11,1,0,1,6,5,5],NIGHTN:[7,8,9,9,7,8,7,2,3,3],GEN:["貴人","騰蛇","朱雀","六合","勾陳","青龍","天空","白虎","太常","玄武","太陰","天后"],GOOD:new Set([0,3,5,8,10,11]),XING:{0:3,3:0,2:5,5:8,8:2,1:10,10:7,7:1},SAY:["目上の人の助けがある","思いがけぬ知らせに驚く","文や言葉で揉める","人と和して事が成る","事が滞る","財と喜びが来る","約束が空になる","病や道中の障りに気をつけよ","飲み食いや祝いごとがある","失せ物・盗みに気をつけよ","ひそかな助けがある","女の方からの恵みがある"]},
  HOW={元首:["上が下を剋す課が一つ","目上や表から事が起こる。筋の通った運び"],重審:["下が上を賊す課が一つ","下や内から事が起こる。よく確かめて進めよ"],知一:["いくつかの課から、日と同じ陰陽で一つを選ぶ","迷う道が一つに定まる。身近な人との間の事"],渉害:["決めがたく、先の課を取る。この盤では簡略","入り組んで手間がかかる。急がぬこと"],遥剋:["剋す課が無く、遠く日と剋し合う上神を取る","遠方の事・まだ遠い先の事。かかわりは浅い"],昴星:["剋し合いが無く、酉（昴）の位から取る","動きが無い時。隠れた事・待つ事"],伏吟:["天盤と地盤が重なり、盤が動かない","事が動かない。留まる・待つ。旅は見合わせよ"],返吟:["天盤が地盤の真向かいへ回る","行き来が多い。行っては戻る・覆る事"]};
function cast(jd,hour){const R=RJ,i=((jd+49)%60+60)%60,s=i%10,b=i%12;let J=jd+32044,g=Math.floor(J/146097),dg=J%146097,c=Math.floor((Math.floor(dg/36524)+1)*3/4),dc=dg-c*36524,bb=Math.floor(dc/1461),db=dc%1461,a=Math.floor((Math.floor(db/365)+1)*3/4),da=db-a*365,m=Math.floor((da*5+308)/153)-2,dd=da-Math.floor((m+4)*153/5)+122,mo=(m+2)%12+1;const md=mo*100+dd+1,T=[[120,0],[219,11],[321,10],[420,9],[521,8],[621,7],[723,6],[823,5],[923,4],[1023,3],[1122,2],[1222,1]];let yue=1;for(const[t,v]of T)if(md>=t)yue=v;const hb=Math.floor((hour+1)%24/2),off=((yue-hb)%12+12)%12,U=x=>(x+off)%12,ji=R.KI[s],sE=Math.floor(s/2),kill=(x,y)=>(x+2)%5===y;const K=[{lo:-1,le:sE,up:U(ji)},{lo:U(ji),le:R.BE[U(ji)],up:U(U(ji))},{lo:b,le:R.BE[b],up:U(b)},{lo:U(b),le:R.BE[U(b)],up:U(U(b))}];const uniq=l=>l.filter((q,k)=>l.findIndex(o=>o.up===q.up)===k),hiyo=l=>{if(l.length===1)return[l[0].up,""];const f=l.filter(q=>q.up%2===s%2);return f.length===1?[f[0].up,"比用"]:[(f[0]||l[0]).up,"渉害"]};let c0,c1,c2,how;if(off===0){c0=s%2===0?ji:b;how="伏吟";const xi=x=>R.XING[x]??(x+6)%12;c1=xi(c0);c2=xi(c1)}else{const zoku=uniq(K.filter(q=>kill(q.le,R.BE[q.up]))),koku=uniq(K.filter(q=>kill(R.BE[q.up],q.le))),cand=zoku.length?zoku:koku;if(cand.length){const[h,w]=hiyo(cand);c0=h;how=w==="比用"?"知一":w||(zoku.length?"重審":"元首")}else if(off===6){c0=[2,11,8,5][b%4];c1=U(b);c2=U(ji);how="返吟"}else{const far=uniq(K.slice(1).filter(q=>kill(R.BE[q.up],sE))),far2=uniq(K.slice(1).filter(q=>kill(sE,R.BE[q.up]))),fl=far.length?far:far2;if(fl.length){const[h]=hiyo(fl);c0=h;how="遥剋"}else if(s%2===0){c0=U(9);c1=U(b);c2=U(ji);how="昴星"}else{c0=(9-off+12)%12;c1=U(ji);c2=U(b);how="昴星"}}if(c1==null){c1=U(c0);c2=U(c1)}}const dayT=hour>=5&&hour<17,nb=(dayT?R.DAYN:R.NIGHTN)[s],ne=(nb-off+12)%12,dir3=ne===11||ne<=4?1:-1,gen=x=>((x-nb)*dir3%12+12)%12;return{eto:R.S[s]+R.B[b],yue,hb,off,ji,b,s,K,sanden:[c0,c1,c2],how,gen,dayT,nb,dir:dir3}}
function board(r){const R=RJ,NS="http://www.w3.org/2000/svg",W=240,C=W/2,mk=(t,a={})=>{const e=document.createElementNS(NS,t);for(const k in a)e.setAttribute(k,a[k]);return e};const wrap=document.createElement("div");wrap.className="shikiban";const svg=mk("svg",{viewBox:`0 0 ${W} ${W}`,role:"img","aria-label":"六壬の式盤"});wrap.appendChild(svg);{const defs=mk("defs"),f=mk("filter",{id:"rjWashi",x:0,y:0,width:"100%",height:"100%"});f.append(mk("feTurbulence",{type:"fractalNoise",baseFrequency:".9 .25",numOctaves:3,seed:7,result:"n"}),mk("feColorMatrix",{in:"n",type:"matrix",values:"0 0 0 0 .42  0 0 0 0 .3  0 0 0 0 .16  0 0 0 -.9 .55"}),mk("feComposite",{in2:"SourceGraphic",operator:"in"}),mk("feBlend",{in:"SourceGraphic",mode:"multiply"}));const g=mk("filter",{id:"rjInk"});g.append(mk("feTurbulence",{type:"fractalNoise",baseFrequency:1.6,numOctaves:1,seed:3,result:"t"}),mk("feDisplacementMap",{in:"SourceGraphic",in2:"t",scale:.9}));defs.append(f,g);svg.appendChild(defs)}svg.append(mk("rect",{x:4,y:4,width:W-8,height:W-8,rx:3,fill:"#e6d6b4",stroke:"#5a3d22","stroke-width":2.4,filter:"url(#rjWashi)"}),mk("circle",{cx:C,cy:C,r:86,fill:"#d8c19a",stroke:"#5a3d22","stroke-width":1.6,filter:"url(#rjWashi)"}),mk("circle",{cx:C,cy:C,r:60,fill:"#c8a978",stroke:"#7b2a1e","stroke-width":1.1,filter:"url(#rjWashi)"}),mk("circle",{cx:C,cy:C,r:14,fill:"#7b2a1e",filter:"url(#rjInk)"}));for(let k=0;k<12;k++){const a=(k+.5)*Math.PI/6,x0=C+60*Math.sin(a),y0=C-60*Math.cos(a),x1=C+86*Math.sin(a),y1=C-86*Math.cos(a);svg.appendChild(mk("line",{x1:x0,y1:y0,x2:x1,y2:y1,stroke:"#5a3d22","stroke-width":.6,opacity:.55}))}const ang=p=>(p-6)*Math.PI/6,P=(p,rad)=>[C+rad*Math.sin(ang(p)),C-rad*Math.cos(ang(p))];for(let e=0;e<12;e++){const[x,y]=P(e,103),t=mk("text",{x,y:y+5,"text-anchor":"middle","font-size":15,fill:"#1e140c",class:"rj-brush",filter:"url(#rjInk)"});t.textContent=R.B[e];svg.appendChild(t)}const ten=[],gen=[];for(let j=0;j<12;j++){const t=mk("text",{"text-anchor":"middle","font-size":15,fill:"#8a2a1a",class:"rj-brush",filter:"url(#rjInk)"});t.textContent=R.B[j];svg.appendChild(t);ten.push(t);const g=mk("text",{"text-anchor":"middle","font-size":10,fill:"#1e140c",class:"rj-brush"});g.textContent=R.GEN[r.gen(j)];svg.appendChild(g);gen.push(g)}const tags=r.sanden.map((x,k)=>{const g=mk("g",{opacity:0});g.append(mk("circle",{r:9,fill:"#f4e6c4",stroke:"#c0392b","stroke-width":2}));const t=mk("text",{"text-anchor":"middle",y:4,"font-size":11,fill:"#c0392b","font-weight":"bold"});t.textContent="初中末"[k];t.setAttribute("class","rj-brush");g.appendChild(t);svg.appendChild(g);return{g,x}});wrap.appendChild(legend(r));const place=rot=>{for(let j=0;j<12;j++){const p=j-rot;const[x,y]=P(p,74),[gx,gy]=P(p,40);ten[j].setAttribute("x",x);ten[j].setAttribute("y",y+5);gen[j].setAttribute("x",gx);gen[j].setAttribute("y",gy+4)}tags.forEach((q,k)=>{const dup=tags.slice(0,k).filter(o=>o.x===q.x).length,a=ang(q.x-rot)+(dup?dup%2?.32:-.32:0),rr=86+(dup?4:0);q.g.setAttribute("transform",`translate(${C+rr*Math.sin(a)} ${C-rr*Math.cos(a)})`)})};const goal=r.off+12,t0=performance.now(),D=1800;place(0);const step=now=>{const k=Math.min(1,(now-t0)/D),e=1-Math.pow(1-k,3);place(goal*e);if(k<1&&wrap.isConnected!==false)requestAnimationFrame(step);else{place(r.off);tags.forEach((q,i)=>setTimeout(()=>q.g.setAttribute("opacity",1),200+i*350))}};requestAnimationFrame(step);return wrap}
const css = document.createElement('style');
css.textContent = `.shikiban{display:grid;grid-template-columns:minmax(170px,240px) 1fr;gap:14px;align-items:center;margin:0 0 14px}.shikiban svg{width:100%;height:auto}.shikiban text{font-family:"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif}
.shikiban dl{display:grid;gap:8px;font-size:15px;line-height:1.5}.shikiban dt{color:#e8b48c}.shikiban dt.yoi{color:#b9d49a}.shikiban dd{margin:0}
#talkBox:has(.shikiban){max-height:80vh}
@media (max-width:520px){.shikiban{grid-template-columns:1fr;justify-items:center}.shikiban svg{max-width:230px}}`;
document.head.append(css);
function legend(r) {
  const dl = document.createElement('dl'),
    el = (t, x, c) => Object.assign(document.createElement(t), { textContent: x, className: c || '' });
  ['初伝・事の起こり', '中伝・なりゆき', '末伝・結末'].forEach((n, k) => {
    const g = r.gen(r.sanden[k]);
    dl.append(el('dt', `${n}　${RJ.B[r.sanden[k]]}・${RJ.GEN[g]}`, RJ.GOOD.has(g) ? 'yoi' : ''), el('dd', RJ.SAY[g]));
  });
  dl.append(el('dt', `${r.how}の課`), el('dd', HOW[r.how][1]));
  return dl;
}
export function read() {
  const { day, hour } = clock.now(),
    r = cast(JD1 + day - 1, hour),
    G = r.sanden.map((x) => r.gen(x)),
    end = RJ.GOOD.has(G[2]),
    good = G.filter((g) => RJ.GOOD.has(g)).length;
  return {
    t: `…盤が定まった。月将は${RJ.SHO[r.yue]}、時は${B[r.hb]}の刻。${end ? (good >= 2 ? '終わりよし。吉と見る' : '初めに障りがあっても、終わりはよい') : good >= 2 ? 'おおむね吉。ただ終わりに陰りがある。慎まれよ' : '終わりに陰りがある。慎めば障りは小さい'}`,
    note: '。' + ['初伝', '中伝', '末伝'].map((n, k) => `${n}は${RJ.GEN[G[k]]}、${RJ.SAY[G[k]]}。`).join(''),
    fig: board(r),
  };
}
quest.made('@rikujin', read);

const WAY = [[6, '北東'], [5, '東'], [6, '南東'], [5, '南'], [6, '南西'], [5, '西'], [6, '北西'], [5, '北']], // 天一神のめぐり
  WORD = ['人に会うによい。文を出すなら今日', '財の巡りがよい。ただし貸すのは慎め', '旅立ちには向かぬ。近くを歩くにとどめよ', '古いものを片づけるによい日', '新しいことを始めるによい。迷うなら始めよ', '口は災いの元。言葉を控えよ', '学びの日だ。書を一つ読みなされ', '火の用心。灯は早く消されよ', '遠くの者を思う日。便りを待つがよい', '万事ほどほどがよい日だ'];
export const kindOf = (who = '') => (/^(僧|沙弥|尼|老僧|聖)$/.test(who) ? 'tera' : /^(祝|禰宜|巫女|神人|宮司)$/.test(who) ? 'jinja' : 'onmyo');
export function yo(p) {
  const now = new Date(),
    jd = Math.round(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5) + 2440588,
    i = (((jd + 49) % 60) + 60) % 60,
    eto = KAN[i % 10] + B[i % 12],
    k = (i - 45 + 60) % 60;
  let s = 0,
    dir = null,
    left = 60 - k;
  for (const [n, d] of WAY) {
    if (k < s + n) {
      (dir = d), (left = s + n - k);
      break;
    }
    s += n;
  }
  const kind = kindOf(p?.who),
    w = now.getDay(),
    head = kind === 'tera' ? `…宿曜の経を、お主の世へ向けて繰ってみよう。お主の世の今日は、七曜で${'日月火水木金土'[w]}曜${w ? '' : '（蜜の日）'}、干支で言えば${eto}の日だ。` : kind === 'jinja' ? `…神前に、お主の世の今日をお伺いしよう。お主の世の今日は、干支で${eto}の日とお答えがあった。` : `…式盤を、お主の世へ向けて回す。お主の世の今日は、干支で言えば${eto}の日だ。`;
  return `${head}${dir ? `天一神は${dir}におわす（あと${left}日）。${dir}へ向かうのは慎め。どうしてもなら、いったん別の所に泊まって方を違えよ。` : `天一神は天に上っておられる（あと${left}日）。今日はどの方角も塞がらぬ。`}${WORD[(i * 7 + 3) % WORD.length]}。`;
}
quest.made('@omenYo', yo);
