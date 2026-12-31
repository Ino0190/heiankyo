"""既存のタイルと名付き部材を照合し、つながる板床・柱列・階段を測る。
python3 tools/measure_raised_floors.py [data] [旧版terrain]
"""
import gzip,json,re
from collections import defaultdict
from math import floor
from functools import lru_cache
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
import measure_facades as model
from measure_pavilions import fit_estates
src=model.source
layout=(src.root/'src/world/estate-layout.js').read_text()
homes=json.JSONDecoder().raw_decode(layout.split('export const residences = ')[1])[0]
palaces=json.JSONDecoder().raw_decode(layout.split('export const palaces = ')[1])[0]
H=np.frombuffer(gzip.decompress((src.data/'terrain.gz').read_bytes()),'u1').reshape(2,601,401).astype('u2')
H=(H[0]+(H[1]<<8)).cumsum(1).astype('i2')/20
def ground(x,z):
    gx,gz=(x+10000)/50,(z+15000)/50;i,j=int(gx),int(gz);u,v=gx-i,gz-j
    a,b,c,d=H[j,i],H[j,i+1],H[j+1,i],H[j+1,i+1]
    return a+(b-a)*u+(c-a)*v if u+v<=1 else d+(c-d)*(1-u)+(b-d)*(1-v)

@lru_cache(maxsize=24)
def walkmap(a,b):
    key=f'w_{a}_{b}.gz'
    if key in src.packs:
        f,off,n=src.packs[key];data=src.bundle(f)[off:off+n]
    elif (src.data/key).exists():data=(src.data/key).read_bytes()
    else:return None
    return np.frombuffer(gzip.decompress(data),'u1').reshape(480,480)
def yard_offset(points,default=0.):
    samples=[]
    for x,z in points:
        a,b=floor(x/240),floor(z/240);m=walkmap(a,b)
        if m is None:continue
        v=int(m[floor((z-240*b)*2),floor((x-240*a)*2)])
        if v<=60:samples.append(v*.015)
    return float(np.median(samples)) if samples else default

wood={};stone={};walls=defaultdict(list)
def scan(name,o):
    buf=src.tile(name);nv,ni,nr,_=map(int,np.frombuffer(buf,'<u4',4));off=16+4*nr
    raw=np.frombuffer(buf,'u1',8*nv,off).reshape(4,2,nv).astype('u2')
    pos=(raw[:,0]+(raw[:,1]<<8)).cumsum(1).astype('i2').T
    att=np.frombuffer(buf,'u1',7*nv,off+8*nv).reshape(7,nv).cumsum(1).astype('u1').T
    zz=np.frombuffer(buf,'u1',3*ni,off+15*nv).reshape(3,ni).astype('i4')
    zz=zz[0]+256*zz[1]+65536*zz[2]; idx=((zz>>1)^-(zz&1)).cumsum().reshape(-1,3)
    p=pos[:,:3]*o[3]+o[:3];c=att[:,4:].astype(int)@[65536,256,1]
    is_court=abs(o[0])<360 and (-480<o[2]<240 or 1100<o[2]<1700)
    f=idx[(c[idx[:,0]]==0xc9a977) | (is_court & np.isin(c[idx[:,0]],[0xa39c8d,0xe8e1d2,0x463b33]))]
    if not len(f):return
    t=p[f];lo=t.min(1);hi=t.max(1);d=hi-lo
    for j in np.flatnonzero((att[f[:,0],1].view('i1')>110)&(d[:,0]>.12)&(d[:,2]>.12)&(pos[f,3].max(1)<385)):
        x0,y0,z0=lo[j];x1,y1,z1=hi[j];key=tuple(np.round([x0,z0,x1,z1],3));rgb=c[f[j,0]]
        if rgb not in (0xc9a977,0xa39c8d):continue
        dest=wood if rgb==0xc9a977 else stone;v=(y0+y1)/2
        if key not in dest or dest[key][0]<v:
            n=np.cross(t[j,1]-t[j,0],t[j,2]-t[j,0])
            dest[key]=(v,-n[0]/n[1],-n[2]/n[1])
    if is_court:
        for j in np.flatnonzero((d[:,1]>.5)&(np.maximum(d[:,0],d[:,2])>2)&(np.minimum(d[:,0],d[:,2])<.03)&np.isin(c[f[:,0]],[0xe8e1d2,0x463b33])):
            key=tuple(np.round([lo[j,0],lo[j,2],hi[j,0],hi[j,2]],2));walls[key].append([lo[j,1],hi[j,1]])
cells=set()
for x,z,*_ in [*homes,*(q[1:] for q in palaces),[165,-120]]:
    r=150 if x==165 and z==-120 else 85
    for a in range(floor((x-r)/240),floor((x+r)/240)+1):
        for b in range(floor((z-r)/240),floor((z+r)/240)+1):cells.add('0_%s_%s'%(a,b))
for k in sorted(cells & src.index.keys()):scan(k,src.index[k])
def mid(rect):return ((rect[0]+rect[2])/2,(rect[1]+rect[3])/2)
def half(rect):return ((rect[2]-rect[0])/2,(rect[3]-rect[1])/2)
def rect(x,z,w,d):return (x-w,z-d,x+w,z+d)
keys=list(wood);midtree=cKDTree([mid(q) for q in keys])
def nearest(box,pool):
    x,z=mid(box)
    return min((k for k in pool if max(abs(mid(k)[0]-x),abs(mid(k)[1]-z))<1),key=lambda k:max(abs(a-b) for a,b in zip(k,box)),default=None)
records={}; steps={}; walls_by_box={}
def record(box,old,kind,cols=(),plinth=None,head=None,wall=None,label=None):
    records[box]=dict(box=box,old=list(old),kind=kind,cols=list(cols),plinth=plinth,head=head,wall=wall,label=label)
def perimeter(x,z,w,d,nx,nz,r):
    return [(x-w+2*w*i/nx,z+side*d,r) for i in range(nx+1) for side in (-1,1)]+[(x+side*w,z-d+2*d*i/nz,r) for i in range(1,nz) for side in (-1,1)]
for x,z,w,d,nx,nz,*_ in homes:
    candidates=[keys[i] for i in midtree.query_ball_point([x,z],.16) if abs(half(keys[i])[0]-w)<3 and abs(half(keys[i])[1]-d)<3]
    if candidates:
        b=max(candidates,key=lambda k:half(k)[0]*half(k)[1]);record(b,wood[b],'house',perimeter(x,z,w,d,nx,nz,.18),label='寝殿・対屋')
print('寝殿・対屋',len(records),'/',len(homes),flush=True)
def parse_members(site):
    scene=src.landmark(site);loc={'x':0,'z':0} if site=='daidairi' else model.sites[site]
    rows=[]
    for node in scene['meshes']:
        name=re.sub(r' \d+$','',node['name'].split('/')[-1].strip());b=model.bounds(scene,node,loc)
        if b is not None:rows.append((name,*b))
    return rows
def bounds(a,b):return (a[0],a[2],b[0],b[2])
wallkeys=list(walls)
for site in ['daidairi','suzakuin']:
    members=parse_members(site);names={n for n,a,b in members}
    for n,a,b in members:
        if not n.endswith('内壁'):continue
        building=n[:-2];x,_,z=(a+b)/2
        if site=='daidairi' and not(88<x<240 and -219<z<-22):continue
        columns=[((l[0]+u[0])/2,(l[2]+u[2])/2,(u[0]-l[0])/2) for k,l,u in members if k in (building+'高柱',building+'柱')]
        if len(columns)<6:continue
        wx,wz=(b[0]-a[0])/2,(b[2]-a[2])/2
        if wx<1 or wz<1:continue
        footprint=bounds(a,b);sl=next((bounds(l,u) for k,l,u in members if k==building+'基壇'),None)
        slab=nearest(sl,stone) if sl else None
        if slab and max(abs(i-j) for i,j in zip(sl,slab))>.12:slab=None
        timber=next((bounds(l,u) for k,l,u in members if k==building+'床'),None)
        deck=nearest(timber,wood) if timber else None
        if deck and max(abs(i-j) for i,j in zip(timber,deck))>.12:deck=None
        box=deck or rect(x,z,wx+.48,wz+.48)
        top=stone[slab][0] if slab else ground(x,z)+.12
        edges=[k for k in wallkeys if abs(k[0]-a[0])<.05 and abs(k[2]-b[0])<.05 and abs(k[1]-b[2])<.05 and abs(k[3]-b[2])<.05]
        levels=[v for k in edges for v in walls[k]]
        if not levels:continue
        low=min(v[0] for v in levels);high=max(v[1] for v in levels)
        beam=next((l[1] for k,l,u in members if k in (building+'高梁',building+'梁')),None)
        upper=next((u[1] for k,l,u in members if k==building+'内壁上小壁'),b[1])
        head=high+beam-upper if beam is not None else high
        residential=site=='suzakuin' and any(k in building for k in ('仁寿殿','麗景殿','清涼殿','北列'))
        kind='hall' if building+'高柱' in names or '紫宸殿' in building or '正殿' in building or residential else 'enclosed'
        record(box,wood[deck] if deck else [top+.045,0,0],kind,columns,top,head,[*footprint,low,high],building)
    corridor_boxes=[(n,a,b) for n,a,b in members if n in ('内裏回廊床','内裏内郭回廊床') or (site=='suzakuin' and n.endswith(('渡殿床','回廊床','廊床')))]
    for n,a,b in corridor_boxes:
        f=bounds(a,b);deck=nearest(f,wood)
        if not deck or max(abs(i-j) for i,j in zip(deck,f))>.10:continue
        cols=[((l[0]+u[0])/2,(l[2]+u[2])/2,(u[0]-l[0])/2) for name,l,u in members if name==n[:-1]+'柱' and a[0]-.25<=(l[0]+u[0])/2<=b[0]+.25 and a[2]-.25<=(l[2]+u[2])/2<=b[2]+.25]
        record(deck,wood[deck],'link',cols,label=n[:-1])
# Follow the measured narrow boards from each residence. Thin stair treads
# participate in the approach but never join two building levels.
bycell=defaultdict(list)
def cells_for(b,ex):
    return [(i,j) for i in range(floor((b[0]-ex)/20),floor((b[2]+ex)/20)+1) for j in range(floor((b[1]-ex)/20),floor((b[3]+ex)/20)+1)]
def touching(a,b,t=.09):return a[0]<=b[2]+t and a[2]>=b[0]-t and a[1]<=b[3]+t and a[3]>=b[1]-t
for k in keys:
    w,d=half(k)
    if max(w,d)<64 and min(w,d)<3.0:
        for c in cells_for(k,0):bycell[c].append(k)
todo=list(records)
for b in todo:
    for k in {k for c in cells_for(b,.11) for k in bycell[c]}:
        if k in records or k in steps or not touching(k,b,.11) or abs(wood[k][0]-records[b]['old'][0])>1.4:continue
        w,d=half(k)
        if min(w,d)<.43:
            if max(w,d)>.65:steps[k]=b
            continue
        if max(w,d)<2.3 or max(w,d)<1.65*min(w,d):continue
        x,z=mid(k);long=max(w,d);wide=min(w,d)
        n=max(1,round(long*2/3.6))
        cols=[(x+(u if w>=d else v),z+(v if w>=d else u),.12) for j in range(n+1) for u in [-long+.14+(2*long-.28)*j/n] for v in [-wide+.16,wide-.16]]
        record(k,wood[k],'link',cols,label='渡殿');todo.append(k)
# Identify the exact boards, columns and roofs from all five noble-estate templates.
families=fit_estates(src.legacy,wood,records,mid,half)
frames={}
for family in families:
    for q,box in family:
        kind=q['kind']
        if kind not in ('link','pavilion'):continue
        x,z=mid(box);w,d=half(box);ux=w/q['w'];uz=d/q['d']
        cols=[(x+(p['center'][0]-q['x'])*ux,z+(p['center'][2]-q['z'])*uz,
               (p['hi'][0]-p['lo'][0])*ux/2) for p in q['poles']]
        record(box,wood[box],kind,cols,label='釣殿' if kind=='pavilion' else '渡殿')
        frames[box]=q
    # Small gaps at the end of original board meshes are covered by the threshold.
    for q,path in family:
        if q['kind']!='link':continue
        axis=int(q['d']>q['w']);cross=1-axis
        for dest,box in family:
            if box==path or dest['kind']=='link':continue
            lo=max(box[cross],path[cross]);hi=min(box[cross+2],path[cross+2])
            if hi-lo<.65:continue
            for edge,end in ((path[axis+2],box[axis]),(box[axis+2],path[axis])):
                if .012<end-edge<1.60:
                    b=[0.]*4;b[axis],b[axis+2]=edge,end;b[cross],b[cross+2]=lo,hi
                    if tuple(b) not in records:record(tuple(b),wood[path],'join',label='渡殿取付')
# Find the rest of each original flight beyond the first tread.
for b in list(steps):
    for k in {k for c in cells_for(b,1.8) for k in bycell[c]}:
        if k not in records and k not in steps and max(abs(mid(b)[i]-mid(k)[i]) for i in (0,1))<2 and max(abs(i-j) for i,j in zip(half(b),half(k)))<.09:
            steps[k]=steps[b]
# Some named passage ends stop at the stone terrace rather than the
# original wall line. Complete that last span on the same centreline.
courts=[(b,r) for b,r in records.items() if r['kind'] in ('hall','enclosed')]
for path,r in list(records.items()):
    if r['kind']!='link':continue
    x,z=mid(path);w,d=half(path);axis=0 if w>d else 1;cross=1-axis
    for sign in (-1,1):
        end=path[axis+(2 if sign==1 else 0)];middle=(x,z)[cross]
        hits=[]
        for b,room in courts:
            if not (b[cross]<middle<b[cross+2]):continue
            edge=b[axis+(0 if sign==1 else 2)];gap=(edge-end)*sign
            if .06<gap<=4.5:hits.append((gap,edge,b))
        if not hits:continue
        gap,edge,target=min(hits)
        bridge=list(path);bridge[axis]=min(end,edge);bridge[axis+2]=max(end,edge)
        box=tuple(bridge)
        record(box,r['old'],'join',label='渡殿取付')
# Quantization and the original veranda offset leave short transverse seams,
# including at the sides of a gallery. Put timber in the actual shared span.
for path,r in list(records.items()):
    if r['kind']!='link':continue
    for box,room in courts:
        for axis in (0,1):
            cross=1-axis
            lo=max(path[cross],box[cross]);hi=min(path[cross+2],box[cross+2])
            if hi-lo<.65:continue
            for edge,end in ((path[axis+2],box[axis]),(box[axis+2],path[axis])):
                if not .002<end-edge<=.12:continue
                bridge=[0.]*4
                bridge[axis],bridge[axis+2]=edge,end
                bridge[cross],bridge[cross+2]=lo,hi
                if tuple(bridge) not in records:record(tuple(bridge),r['old'],'join',label='渡殿取付')
boxes=list(records);grid=defaultdict(list);parents=list(range(len(boxes)))
def root(i):
    while parents[i]!=i:i,parents[i]=parents[i],parents[parents[i]]
    return i
for i,b in enumerate(boxes):
    for j in {j for c in cells_for(b,.12) for j in grid[c]}:
        if touching(b,boxes[j],.12):parents[root(i)]=root(j)
    for c in cells_for(b,0):grid[c].append(i)
groups=defaultdict(list)
for i,b in enumerate(boxes):groups[root(i)].append(b)
network={}
yards={}
for b,r in records.items():
    if r['kind']!='house':continue
    x,z=mid(b);w,d=half(b)
    pts=[(x+w*u,z+side*(d+1.7)) for side in (-1,1) for u in (-.65,0,.65)]
    pts.extend((x+side*(w+1.7),z+d*u) for side in (-1,1) for u in (-.65,0,.65))
    yards[b]=yard_offset(pts)
for group in groups.values():
    # Level the network above its highest bearing ground. The masonry of the
    # palace is surveyed separately from the landscape below its platform.
    bearing=max(max(ground(x,z) for x in (b[0],b[2]) for z in (b[1],b[3]))+yards.get(b,0.)+.10 for b in group)
    bearing=max([bearing,*[records[b]['plinth'] for b in group if records[b]['plinth'] is not None]])
    for b in group:network[b]=round(bearing+.60,3)
def packrow(b,i):
    r=records[b];x,z=mid(b);w,d=half(b);y=network[b]
    return [r['kind'],x,z,w,d,y,*r['old'],r['plinth'],r['head'],r['wall'],r['cols'],r['label'],min(ground(a,c) for a in (b[0],b[2]) for c in (b[1],b[3]))+yards.get(b,0.)+.06]
rows=[packrow(b,i) for i,b in enumerate(boxes)]
flights=defaultdict(list)
for k,parent in steps.items():
    if parent not in records:continue
    x,z=mid(k);w,d=half(k);cx,cz=mid(parent);axis=1 if w>d else 0
    side=1 if (z-cz if axis else x-cx)>0 else -1
    flights[parent,axis,side,round(x if axis else z,1)].append(k)
for (parent,axis,side,_),treads in flights.items():
    treads.sort(key=lambda k:side*mid(k)[axis])
    end=treads[-1];x,z=mid(end);w,d=half(end);deck=network[parent]
    edge=end[axis+(2 if side>0 else 0)]
    def approach(out,cross):return (x+cross,edge+side*out) if axis else (edge+side*out,z+cross)
    points=[approach(out,cross) for out in (.75,1.1) for cross in (-.4,0,.4)]
    g=ground(*approach(.5,0))+yard_offset(points,yards.get(parent,0.))
    # The old half-metre collision grid rounds the outermost riser out into
    # the court. Walk on the observed court surface up to the first real tread.
    ax,az=approach(.35,0)
    rows.append(['approach',ax,az,w if axis else .35,.35 if axis else d,g,g,0,0,None,None,None,[],None,g])
    for i,k in enumerate(treads,1):
        x,z=mid(k);w,d=half(k)
        rows.append(['step',x,z,w,d,deck+(g-deck)*i/(len(treads)+1),*wood[k],None,None,None,[],None,g])
def simple(v):
    if isinstance(v,(list,tuple)):return [simple(a) for a in v]
    return round(float(v),4) if isinstance(v,(float,np.floating)) else v
s='// tools/measure_raised_floors.py — 柱芯・床板・渡殿の実測座標（m）。\nexport const surveyedFloors = [\n'+',\n'.join(json.dumps(simple(r),separators=(',',':'),ensure_ascii=False) for r in rows)+'\n];\n'
(src.root/'src/world/floor-survey.js').write_text(s)
from collections import Counter
print(Counter(r[0] for r in rows),len(groups),len(s.encode()),flush=True)
