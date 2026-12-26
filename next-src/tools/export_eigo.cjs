// 今の版の CadKit/index.html から、画面の日本語と英語の組を集めて data/eigo.json に書く（next-src に出てくる言葉だけ）
// 使い方: npm i acorn acorn-walk を入れた所で  node --max-old-space-size=7000 tools/export_eigo.cjs 今の版のindex.html heian-sites.js heian-content.js
const acorn=require('acorn'),walk=require('acorn-walk'),fs=require('fs');
const JP=/[\u3040-\u30ff\u4e00-\u9fff]/;
const html=fs.readFileSync(process.argv[2],'utf8')+process.argv.slice(3).map(f=>'<script>'+fs.readFileSync(f,'utf8')+'</script>').join('');const pairs={},put=(j,e,src)=>{if(typeof j==='string'&&typeof e==='string'&&JP.test(j)&&!JP.test(e)&&e.trim()&&/[A-Za-z]/.test(e)&&!(j in pairs))pairs[j]=e};
const str=n=>n&&(n.type==='Literal'&&typeof n.value==='string'?n.value:n.type==='TemplateLiteral'?n.quasis.map((q,i)=>q.value.cooked+(i<n.expressions.length?'${'+i+'}':'')).join(''):null);
// 場所の名と説明：今の版の英語の表 { id: { name, desc } } を、data/places.json の名・説明に合わせる
const P=JSON.parse(fs.readFileSync(require('path').join(__dirname,'../data/places.json'),'utf8'));
const nm=k=>k.name??k.value;
const tern=[];
function pairNodes(j,e){ if(!j||!e)return; const a=str(j),b=str(e); if(a!=null&&b!=null)return put(a,b);
 if(j.type==='ArrayExpression'&&e.type==='ArrayExpression')j.elements.forEach((x,i)=>pairNodes(x,e.elements[i]));
 if(j.type==='ObjectExpression'&&e.type==='ObjectExpression')for(const p of j.properties)if(p.key){const q=e.properties.find(q=>q.key&&nm(q.key)===nm(p.key));q&&pairNodes(p.value,q.value)}
 if(j.type==='BinaryExpression'&&e.type==='BinaryExpression'){const fl=n=>n.type==='BinaryExpression'&&n.operator==='+'?[...fl(n.left),...fl(n.right)]:[n];const J=fl(j),E=fl(e);tern.push([html2.slice(j.start,j.end),html2.slice(e.start,e.end)]);}
 else if(a!=null||b!=null||/Call|Member/.test(j.type))tern.push([html2.slice(j.start,j.end),html2.slice(e.start,e.end)]);}
let html2;let n=0;
for(const m of html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)){ if(!JP.test(m[1])||/application\/json|importmap/.test(m[0].slice(0,80)))continue; html2=m[1];let ast=null;for(const t of['module','script'])try{ast=acorn.parse(m[1],{ecmaVersion:'latest',sourceType:t,allowReturnOutsideFunction:true});break}catch(e){}
 if(!ast)continue;n++;
 walk.full(ast,x=>{
  if(x.type==='Property'&&P[nm(x.key)]&&x.value.type==='ObjectExpression'){const v={};for(const p of x.value.properties)if(p.key)v[nm(p.key)]=str(p.value);const q=P[nm(x.key)];if(v.name&&!JP.test(v.name)){pairs[q.name]??=v.name;if(v.desc&&q.about)pairs[q.about]??=v.desc}}
  if(x.type==='ObjectExpression'){const o={};for(const p of x.properties)if(p.key)o[nm(p.key)]=p.value;
   for(const[a,b]of[['ja','en'],['t','en'],['label','en'],['name','en'],['ja','et'],['jt','et'],['label','labelEn'],['name','nameEn'],['t','tEn'],['n','en'],['title','titleEn'],['lost','lostEn'],['text','en'],['note','noteEn'],['say','sayEn'],['q','qEn'],['a','aEn'],['item','itemEn'],['from','fromEn']])if(o[a]&&o[b])pairNodes(o[a],o[b]);
   for(const k in o)if(o[k+'En'])pairNodes(o[k],o[k+'En']);else if(o[k+'_en'])pairNodes(o[k],o[k+'_en'])}
  if(x.type==='ConditionalExpression'){const t=m[1].slice(x.test.start,x.test.end);if(/(heianLang|lang|Lang\(\))\s*===\s*"en"|^en$|^isEn$|\ben\b$/.test(t))pairNodes(x.alternate,x.consequent);else if(/lang\s*===\s*"ja"|!en$/.test(t))pairNodes(x.consequent,x.alternate)}
  if(x.type==='VariableDeclarator'&&/_EN$/.test(x.id.name||'')&&x.init){let o=x.init;if(o.type==='CallExpression')o=o.arguments[0];if(o?.type==='ObjectExpression')for(const p of o.properties)if(p.key){const v=str(p.value);v&&put(String(nm(p.key)),v)}}
  if(x.type==='CallExpression'&&x.arguments.length>=2)for(let i=0;i+1<x.arguments.length;i++){const a=str(x.arguments[i]),b=str(x.arguments[i+1]);if(a&&b&&JP.test(a)&&!JP.test(b)&&/ |^[A-Z]/.test(b)&&a.length>1)put(a,b)}
  if(x.type==='ArrayExpression')for(let i=0;i+1<x.elements.length;i++){const a=str(x.elements[i]),b=str(x.elements[i+1]);if(a&&b&&JP.test(a)&&!JP.test(b)&&/ .* |^[A-Z][a-z]/.test(b)&&!/^#|px|^M\d/.test(b))put(a,b)}
 })}
const path=require('path'),src=path.join(__dirname,'../src');let all='';(function w(d){for(const f of fs.readdirSync(d,{withFileTypes:true}))f.isDirectory()?w(path.join(d,f.name)):f.name!=='eigo_hyou.js'&&(all+=fs.readFileSync(path.join(d,f.name),'utf8'))})(src);all+=fs.readFileSync(path.join(src,'../index.html'),'utf8')+fs.readFileSync(path.join(src,'../data/places.json'),'utf8');
const out={};for(const j of Object.keys(pairs).sort())if(j.length>1&&/[^（「：]$/.test(j)&&(all.includes(j)||j.length<=8))out[j]=pairs[j];
fs.writeFileSync(path.join(src,'../data/eigo.json'),JSON.stringify(out,null,0));console.log(Object.keys(pairs).length,'→',Object.keys(out).length);
