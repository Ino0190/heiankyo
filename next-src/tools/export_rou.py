"""楼上の部屋（朱雀門・応天門）の形を書き出す。今の版を丸ごと動かさず、部屋を組む関数と、それが使う定数だけを取り出して動かすので、数秒で終わる
使い方: npm i acorn（作業用のフォルダで）→ python3 tools/export_rou.py <今の版のフォルダ> data <acorn を入れたフォルダ>
部屋の読み方は tools/export_yado.mjs と同じ物を使う（羅城門の楼上を同じやり方で書き出すと、data/yado/rajo.bin.gz と数がそろう）"""
import sys, os, json, gzip, subprocess, tempfile, threading, functools, http.server
import numpy as np
from playwright.sync_api import sync_playwright
now, out, lib = map(os.path.abspath, sys.argv[1:4]); here = os.path.dirname(os.path.abspath(__file__)); W = tempfile.mkdtemp()
# 1. いちばん外側の関数と定数を、名前 → 書かれている文 の表にする
open(f'{W}/d.mjs', 'w').write('''import fs from 'fs';import * as A from '%s/node_modules/acorn/dist/acorn.mjs';
const h=fs.readFileSync(process.argv[2],'utf8'),D={};let m;const re=/<script([^>]*)>([\\s\\S]*?)<\\/script>/g;
while(m=re.exec(h)){if(!/module/.test(m[1]))continue;const s=m[2];for(const n of A.parse(s,{ecmaVersion:'latest',sourceType:'module'}).body){const x=n.declaration||n;
if(x.type==='FunctionDeclaration'||x.type==='ClassDeclaration')D[x.id.name]=s.slice(x.start,x.end);else if(x.type==='VariableDeclaration')for(const q of x.declarations)if(q.id.type==='Identifier')D[q.id.name]=q.init?s.slice(q.init.start,q.init.end):'undefined';}}
fs.writeFileSync(process.argv[3],JSON.stringify(D));''' % lib)
subprocess.run(['node', f'{W}/d.mjs', f'{now}/CadKit/index.html', f'{W}/decl.json'], check=True)
# 2. 部屋を読む所は export_yado.mjs から借りる
s = open(f'{here}/export_yado.mjs').read(); a = 'const r = await f.evaluate(() => {'; b = s[s.index(a) + len(a):s.index('  // 飾れる品の形')]
for x, y in (("[['rajo', 'yado_rajo'], ['ichi', 'yado_ichi'], ['tei', 'yado_tei']]", "[['suzaku', 'loft_suzaku'], ['oten', 'loft_oten']]"), ("{ ...X('HEIAN_INTERIORS')[key], inWorld: undefined }", "{ slots: [], box: [0, 0], ...X('HEIAN_INTERIORS')[key], inWorld: undefined }"), ("X('HEIAN_YADO_DECO_SLOTS')[id].map", "(X('HEIAN_YADO_DECO_SLOTS')[id] || []).map")):
    assert x in b, x; b = b.replace(x, y)
open(f'{W}/body.js', 'w').write('window.run=()=>{' + b + '\nreturn out}')
open(f'{W}/p.html', 'w').write('''<!doctype html><script type="importmap">{"imports":{"three":"/now/CadKit/vendor/three/build/three.module.js","three/addons/":"/now/CadKit/vendor/three/examples/jsm/"}}</script><script type=module>
import*as THREE from"three";import{toCreasedNormals,mergeGeometries,mergeVertices}from"three/addons/utils/BufferGeometryUtils.js";
const D=await(await fetch('decl.json')).json(),V=Object.assign(Object.create(null),{THREE,toCreasedNormals,mergeGeometries,mergeVertices,scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera()});
const S=new Proxy(V,{has:(t,k)=>typeof k==='string'&&(k in V||k in D)&&k!=='eval',get:(t,k)=>{if(k===Symbol.unscopables)return;if(!(k in V)){V[k]=undefined;V[k]=ev(D[k])}return V[k]},set:(t,k,v)=>(V[k]=v,true)});
const ev=(src)=>new Function('S','with(S){return ('+src+'\\n)}')(S);window.__X=ev;window.ok=1;</script><script src=body.js></script>'''); os.symlink(now, f'{W}/now')
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=W)); threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    b = p.chromium.launch(args=['--mute-audio']); g = b.new_page(); g.goto(f'http://127.0.0.1:{srv.server_port}/p.html'); g.wait_for_function('window.ok'); R = g.evaluate('run()'); b.close()
# 3. 部屋の外の地面（とても広い板）を外して、詰める
Y = json.load(open(f'{out}/yado/yado.json'))
for k, q in R.items():
    d = np.array(q.pop('data'), '<f4').reshape(-1, 9); P = []; D = []; at = 0
    for m in q['parts']:
        t = d[m['at']:m['at'] + m['n']].reshape(-1, 27); t = t[~(abs(t.reshape(-1, 3, 9)[:, :, [0, 2]]) > 25).any((1, 2))].reshape(-1, 9)
        if len(t): P.append({**m, 'at': at, 'n': len(t)}); D.append(t); at += len(t)
    q['parts'] = P; q['maps'] = []; Y['rooms'][k] = q; print(k, '三角形', at // 3, '大きさ', q['size'], '当たり', len(q['blocks']))
    with gzip.GzipFile(f'{out}/yado/{k}.bin.gz', 'wb', 9, mtime=0) as f: f.write(np.concatenate(D).tobytes())
json.dump(Y, open(f'{out}/yado/yado.json', 'w'), ensure_ascii=False, separators=(',', ':'))
