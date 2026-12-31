"""街タイルの住宅と、元の部材名が残る官衙・寺社モデルから建具の正面を測る。
python tools/measure_facades.py [タイルのdata] [旧版terrain]
出力の各行は [種類, x, z, 下端の標高m, 正面方位rad, 幅m, 高さm, …]。
"""
from collections import defaultdict, Counter
from math import atan2, hypot, floor
import gzip, json, re
import numpy as np
from scipy.spatial import cKDTree
import measure_estates as source

# The landmark table ends before the procedural settlement definitions in the original JS.
site_text=(source.legacy/'heian-sites.js').read_text().split('"landmarks":',1)[1]
sites=json.JSONDecoder().raw_decode(site_text)[0]
rects = defaultdict(dict)
walls = defaultdict(list)
platforms = set()

def read_tile(name, origin):
    buf = source.tile(name)
    nv,ni,nr,_ = map(int,np.frombuffer(buf,'<u4',4))
    start=16+nr*4
    raw=np.frombuffer(buf,'u1',8*nv,start).reshape(4,2,nv).astype('u2')
    pos=np.cumsum(raw[:,0]+(raw[:,1]<<8),axis=1,dtype='i2').T[:,:3]*origin[3]+origin[:3]
    attr=np.cumsum(np.frombuffer(buf,'u1',7*nv,start+8*nv).reshape(7,nv),1,dtype='u1').T
    raw=np.frombuffer(buf,'u1',3*ni,start+15*nv).reshape(3,ni).astype('i4')
    delta=raw[0]+(raw[1]<<8)+(raw[2]<<16)
    ix=np.cumsum((delta>>1)^-(delta&1)).reshape(-1,3)
    n=attr[:,:3].view('i1'); rgb=attr[:,4:].astype('i4')@[65536,256,1];m=attr[:,3];k=ix[:,0]
    # 箱の上面は三角形二枚。長辺（対角線）の中点は、家が回っていても部材の芯になる。
    mask=(n[k,1]>124)&((m[k]==15)|((m[k]==6)&np.isin(rgb[k],[0x59402f,0x6e5a44])))
    for tri in ix[mask]:
        a=tri[0]; p=pos[tri]; delta=np.roll(p,-1,axis=0)-p
        sides=np.linalg.norm(delta[:,[0,2]],axis=1); order=np.argsort(sides); short,long,diag=sides[order]
        if short<.035 or long<.65 or abs(short**2+long**2-diag**2)>.05*long: continue
        centre=(p[order[2]]+p[(order[2]+1)%3])/2
        group=('body' if short>1.65 else 'opening') if m[a]==15 else ('deck' if rgb[a]==0x6e5a44 else 'door')
        u=delta[order[1],[0,2]]/long
        key=tuple(np.round(centre,2))
        rects[group][key]=(*centre,long,short,*u)
    # 施設の垂直面から、地形に合わせた実際の壁の上下端を拾う。
    if not near_sites(origin):return
    mask=(abs(n[k,1])<3)&np.isin(rgb[k],[0xa64032,0x2b1d18])
    platforms_here=(n[k,1]>125)&(m[k]==7)&(rgb[k]==0xa39c8d)
    platforms_xyz=pos[ix[platforms_here]]
    for low,high in zip(platforms_xyz.min(1),platforms_xyz.max(1)):
        if min(high[0]-low[0],high[2]-low[2])>5 and high[1]-low[1]<.025:
            platforms.add(tuple(np.round([*low,*high],3)))
    face_rgb=rgb[k[mask]]
    q=pos[ix[mask]]; lo=q.min(1);hi=q.max(1);span=hi-lo
    valid=(span[:,1]>.35)&(np.maximum(span[:,0],span[:,2])>.4)&(np.minimum(span[:,0],span[:,2])<.06)
    for i in np.flatnonzero(valid):
        x,y,z=(hi[i]+lo[i])/2
        rec=(x,z,lo[i,1],hi[i,1],max(span[i,0],span[i,2]),int(face_rgb[i]),int(span[i,0]>span[i,2]))
        walls[floor(x/4),floor(z/4)].append(rec)

def near_sites(origin):
    for s in sites.values():
        if abs(origin[0]-s['x']/10)<s.get('w',0)/20+200 and abs(origin[2]-s['z']/10)<s.get('d',0)/20+200:return True
    return False

def houses(body_kind, opening_kind):
    items=np.array(list(rects[opening_kind].values())); tree=cKDTree(items[:,[0,2]])
    is_row=body_kind=='body'
    for x,top,z,L,S,ux,uz in rects[body_kind].values():
        ctr=np.array([x,z]); best=None
        for fx,fz,span,depth in [(uz,-ux,L,S),(-uz,ux,L,S),(ux,uz,S,L),(-ux,-uz,S,L)]:
            normal=np.array([fx,fz]); side=np.array([fz,-fx])
            width=span if is_row else span-1.4
            inset=depth if is_row else depth-1.4
            door=ctr+normal*(inset/2+(0 if is_row else .1))-side*(.24*width if is_row else 0)
            error,j=tree.query(door); o=items[j]
            if error>.06 or abs(o[3]-(.19*width if is_row else min(2.8,.18*width)))>.075:continue
            if is_row:
                window=ctr+normal*inset/2+side*.22*width
                delta,k=tree.query(window)
                if delta>.06 or abs(items[k,3]-.2*width)>.075:continue
                height=(top-o[1])/.22
                if not 1.6<height<7:continue
                base=top-height
            else:
                height=(o[1]-top+.6)/.58
                if not 1.6<height<9:continue
                base=top
            if best is None or error<best[0]:best=(error,[body_kind,x,z,base,atan2(fx,fz),width,height,inset])
        if best:yield best[1]

def bounds(model,node,site):
    attr=model['geometries'][node['geometry']]['attrs']['position']
    lo=np.array(attr['min']);hi=lo+65535*np.array(attr['scale'])
    # 対象は都の軸に沿った部材。斜めの部材に軸方向の枠を当てない。
    if max(abs(v) for v in node['quaternion'][:3])>.0001:return None
    pos=np.array(node['position'])/10+[site['x']/10,0,site['z']/10]
    return pos+lo*np.array(node['scale'])/10,pos+hi*np.array(node['scale'])/10

def match(x,z,width,along,rgb,height=None):
    pool=walls[floor(x/4),floor(z/4)]
    return next((v for v in pool if v[5]==rgb and v[6]==along and hypot(v[0]-x,v[1]-z)<.033
                 and abs(v[4]-width)<.04 and (height is None or abs(v[3]-v[2]-height)<.24)),None)

def landmarks():
    for site_id,site in sites.items():
        if not (source.legacy/f'heian-baked-landmark-{site_id}.js').exists():continue
        model=source.landmark(site_id)
        for q in model['meshes']:
            label=re.sub(r' \d+$','',q['name'].split(' / ')[-1])
            if label.endswith('内壁上小壁') and model['materials'][q['material']]['color']==0xa64032:kind='clerestory'
            elif label.endswith('社殿板葺'):kind='sanctuary' 
            elif label.endswith(('正面朱扉','南面朱扉')):kind='leaf'
            elif label.endswith(('連子奥','連子窓奥')) and not any(s in label for s in ['楼上','層']):kind='bars'
            else:continue
            b=bounds(model,q,site)
            if b is None:continue
            lo,hi=b; x,_,z=(lo+hi)/2; dx,height,dz=hi-lo
            if kind in ('sanctuary','clerestory'):
                for yaw,fx,fz,along,width in [(0,0,1,1,dx),(np.pi,0,-1,1,dx),(np.pi/2,1,0,0,dz),(-np.pi/2,-1,0,0,dz)]:
                    cx,cz=x+fx*dx/2,z+fz*dz/2
                    if width<.65:continue
                    v=match(cx,cz,width,along,0xa64032,height if kind=='clerestory' else None)
                    if v:yield [kind if kind=='clerestory' or fz==1 else 'plankwall',cx,cz,v[2],yaw,width,v[3]-v[2]]
            else:
                along=dx>dz; width=max(dx,dz)
                for sign in ([1] if kind=='leaf' else [-1,1]):
                    fx,fz=(0,sign) if along else (sign,0);cx=x+fx*dx/2;cz=z+fz*dz/2
                    v=match(cx,cz,width,along,0xa64032 if kind=='leaf' else 0x2b1d18,height)
                    if v:yield [kind,cx,cz,v[2],atan2(fx,fz),width,v[3]-v[2]]

def palace_floors():
    # 柱列の内側だけに板を張る。石の基壇と階は街タイルの実測高のまま外周に残す。
    text=(source.root/'src/world/estate-layout.js').read_text().split('export const palaces = ',1)[1]
    for label,x,z,w,d,*_ in json.JSONDecoder().raw_decode(text)[0]:
        base=[q for q in platforms if q[0]<=x-w+.04 and q[3]>=x+w-.04 and q[2]<=z-d+.04 and q[5]>=z+d-.04
              and abs((q[0]+q[3])/2-x)<.18 and abs((q[2]+q[5])/2-z)<.18]
        if not base:continue
        slab=min(base,key=lambda q:(q[3]-q[0])*(q[5]-q[2]))
        yield ['hallfloor',x,z,slab[4],0 if w>=d else np.pi/2,2*max(w,d)+.34,.045,2*min(w,d)+.34]

if __name__=='__main__':
    for name,origin in source.index.items():
        if name.startswith('0_'):read_tile(name,origin)
    records=[*houses('body','opening'),*houses('deck','door'),*landmarks(),*palace_floors()]
    rows=sorted({tuple(round(float(v),4) if i else v for i,v in enumerate(row)) for row in records})
    clerestories=[[x,z,w,y,y+h,int(abs(yaw)<.1 or abs(yaw)>3)] for k,x,z,y,yaw,w,h,*_ in rows if k=='clerestory']
    target=source.root/'src/world/clerestories.js'
    target.write_text('// tools/measure_facades.py が元モデルの内壁上小壁と街タイルの面を照合した値。\nexport const panels = [\n'+',\n'.join('  '+json.dumps(r,separators=(',',':')) for r in clerestories)+'\n];\n')
    rows=[r for r in rows if r[0]!='clerestory']
    path=source.root/'data/facades.gz'
    path.write_bytes(gzip.compress(json.dumps(rows,separators=(',',':')).encode(),mtime=0))
    print(Counter(r[0] for r in rows),len(clerestories),'小壁',path.stat().st_size)
