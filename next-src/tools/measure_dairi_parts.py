"""Match named palace meshes to vertices in the original baked tiles.
Usage: python3 tools/measure_dairi_parts.py [data] [legacy terrain] [--suzakuin]
Runs use the baked vertex order, before the worker splits vertices by material.
"""
import base64
import gzip
import json
import re
import sys
from collections import defaultdict

import numpy as np
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation

palace='suzakuin' if '--suzakuin' in sys.argv else 'daidairi'
if palace=='suzakuin':sys.argv.remove('--suzakuin')
import measure_estates as s

sc=s.landmark(palace)
sites=json.JSONDecoder().raw_decode((s.legacy/'heian-sites.js').read_text().split('"landmarks":',1)[1].lstrip())[0]
place=sites[palace]
translation=np.array([place['x']/10,0,place['z']/10])
suzakuin=palace=='suzakuin'
west,east,north,south=(-220,-100,1278,1665) if suzakuin else (74,257,-228,-4)
def points(q):
    a=sc['geometries'][q['geometry']]['attrs']['position']
    p=(np.frombuffer(base64.b64decode(a['b']),'<u2').reshape(-1,3)*a['scale']+a['min'])*q['scale']
    if max(abs(x) for x in q['quaternion'][:3])>1e-7:p=Rotation.from_quat(q['quaternion']).apply(p)
    return (p+q['position'])/10+translation
def name(q):return re.sub(r' \d+$', '', q['name'].split(' / ')[-1])
world=s.root/'src/world'
survey=json.JSONDecoder().raw_decode((world/'floor-survey.js').read_text().split('export const surveyedFloors = ')[1])[0]
owners=[row for row in survey if row[0] not in ('step','approach','join') and
        (row[13].startswith('朱雀院') if suzakuin else
         (88<row[1]<240 and -219<row[2]<-22 or row[13] in ('内裏回廊','内裏内郭回廊'))) ]
halls={row[13]:i for i,row in enumerate(owners) if row[0] in ('hall','enclosed')}
labels=sorted(halls,key=len,reverse=True)
H=np.frombuffer(gzip.decompress((s.data/'terrain.gz').read_bytes()),'u1').reshape(2,601,401).astype('u2')
H=(H[0]+(H[1]<<8)).cumsum(1).astype('i2')/20
def ground(x,z):
    gx,gz=(x+10000)/50,(z+15000)/50;i,j=int(gx),int(gz);u,v=gx-i,gz-j
    a,b,c,d=H[j,i],H[j,i+1],H[j+1,i],H[j+1,i+1]
    return a+(b-a)*u+(c-a)*v if u+v<=1 else d+(c-d)*(1-u)+(b-d)*(1-v)
skip=re.compile('塀|大垣|回廊|翼廊')
roof=re.compile('垂木|組物|軒桁|隅木|風鐸|軒下小舞|妻飾り|妻下瓦笠|懸魚|妻虹梁|妻束柱|屋根|裳階|鴟尾|緑釉|棟瓦|通肘木|妻小壁|縁床|朱欄干|腰組')
nodes=[]
for q in sc['meshes']:
    p=points(q)
    lo=p.min(0);hi=p.max(0);mid=(lo+hi)/2
    if hi[0]<west or lo[0]>east or hi[2]<north or lo[2]>south:continue
    n=name(q);m=sc['materials'][q['material']]
    rgb=m['color']
    tex=m.get('heianTexture')
    if tex=='hiwada96-v1':rgb=0x6a5543
    if tex=='tile96-v2':rgb={0x7cffc2:0x3f6b58}.get(rgb,0x5b636a)
    if rgb==0xaaa18d:rgb=0xa39c8d
    nodes.append([q,n,p,lo,hi,mid,rgb])
# Suzakuin sits on a level site. The placed board surfaces pin its vertical offset
# more precisely than the rounded terrain archive.
link_offset=[]
if suzakuin:
    for k,n,p,lo,hi,mid,c in nodes:
        for q in owners:
            if n==q[13]+'床' and abs(mid[0]-q[1])<.04 and abs(mid[2]-q[2])<.04:
                link_offset.append(q[6]-hi[1])
    assert len(link_offset)==7 and max(link_offset)-min(link_offset)<.02, link_offset
    origin_y=np.median(link_offset)
bases=[(lo,hi,mid,(hi[0]-lo[0])*(hi[2]-lo[2])) for q,n,p,lo,hi,mid,c in nodes if '基壇' in n and not re.search('目地|耳石|階|段',n) and not skip.search(n) and (hi[0]-lo[0])*(hi[2]-lo[2])>=9]
def slope(p,q,lo,hi,mid,n):
    if suzakuin:
        p[:,1]+=origin_y
        return p
    x,y,z=mid; anchor=mid
    if roof.search(n) and not skip.search(n):
        pool=[r for r in bases if r[0][0]-.6<=x<=r[1][0]+.6 and r[0][2]-.6<=z<=r[1][2]+.6]
        if pool:anchor=min(pool,key=lambda r:r[3])[2]
    off=ground(anchor[0],anchor[2])+.1
    if re.search('塀|大垣|回廊|翼廊|埒横木',n):
        attr=sc['geometries'][q['geometry']]['attrs']['position']
        l=np.array(attr['min'])/10;h=l+np.array(attr['scale'])*6553.5
        ex,ey,ez=h-l; along=ex>=ez; length=max(ex,ez)
        if length>24:
            d=length/2
            a=ground(x-d,z) if along else ground(x,z-d)
            b=ground(x+d,z) if along else ground(x,z+d)
            angle=np.arctan2(b-a,length)
            if abs(angle)>.0005:
                cl=(l+h)/2
                r=Rotation.from_rotvec([0,0,angle] if along else [-angle,0,0])
                p=r.apply(p-q['position']/np.array(10))+q['position']/np.array(10)+cl-r.apply(cl)
    p[:,1]+=off
    return p

links=[(i,row[13],row[1],row[2],row[3],row[4]) for i,row in enumerate(owners) if row[0]=='link']
def owner(n,mid):
    for label in labels:
        if n.startswith(label):return halls[label]
    if suzakuin:
        return next((i for i,label,*_ in links if n.startswith(label)), -1)
    if not n.startswith('内裏'):return -1
    if n.startswith('内裏内郭回廊'):label='内裏内郭回廊'
    elif n.startswith('内裏回廊'):label='内裏回廊'
    else:return -1
    x,_,z=mid
    opts=[(max(0,abs(a-x)-w)**2+max(0,abs(b-z)-d)**2,i)
          for i,ll,a,b,w,d in links if ll==label and abs(a-x)<=w+.7 and abs(b-z)<=d+.7]
    return min(opts)[1] if opts else -1

ref=defaultdict(list); tags=defaultdict(list)
for q,n,p,lo,hi,mid,c in nodes:
    k=owner(n,mid)
    p=slope(p,q,lo,hi,mid,n)
    ref[c].append(p)
    tags[c].append(np.tile([k,int(n.endswith('床'))],(len(p),1)))
trees={k:cKDTree(np.concatenate(v)) for k,v in ref.items()}
tags={k:np.concatenate(v) for k,v in tags.items()}
def decode(tile):
    o=s.index[tile];buf=s.tile(tile);nv,ni,nr,_=map(int,np.frombuffer(buf,'<u4',4));off=16+nr*4
    p=np.frombuffer(buf,'u1',8*nv,off).reshape(4,2,nv).astype('u2')
    P=(p[:,0]+(p[:,1]<<8)).cumsum(1).astype('i2').T[:,:3]*o[3]+o[:3]
    att=np.frombuffer(buf,'u1',7*nv,off+8*nv).reshape(7,nv).cumsum(1).astype('u1').T
    seq=np.frombuffer(buf,'u1',3*ni,off+15*nv).reshape(3,ni).astype('i4')
    sd=seq[0]+(seq[1]<<8)+(seq[2]<<16);ix=np.cumsum((sd>>1)^-(sd&1)).reshape(-1,3)
    return P,att[:,4:].astype('i4')@[65536,256,1],att[:,3],ix
TILES=(['0_-1_5','0_-1_6','1_-1_5','1_-1_6','2_-1_1'] if suzakuin else
       ['0_0_-1','0_1_-1','1_0_-1','1_1_-1','2_0_-1'])
results={}
for tile in TILES:
    P,C,M,IX=decode(tile)
    x,y,z=P.T
    area=(x>=west)&(x<=east)&(z>=north)&(z<=south)
    guide=np.full(len(P),-1)
    fl=np.zeros(len(P),int)
    dis=np.full(len(P),np.inf)
    for col,tree in trees.items():
        ids=np.flatnonzero((C==col)&area)
        if not len(ids):continue
        d,hit=tree.query(P[ids])
        dis[ids]=d
        found=d<.069
        guide[ids[found]],fl[ids[found]]=tags[col][hit[found]].T
    results[tile]=P,C,M,guide,fl,dis

# The old export extends pillar bases into the ground after placing the model.
# Recover the columns by their unchanged plan coordinates and original shaft top.
columns=defaultdict(list)
column_owners=defaultdict(list)
for q,n,p,lo,hi,mid,c in nodes:
    if not n.endswith(('柱','柱脚')) or hi[1]-lo[1]<1.4 or max((hi-lo)[[0,2]])>1.2: continue
    k=owner(n,mid)
    columns[c].append(p[:,[0,2]])
    column_owners[c].extend([(k,p[:,1].max())]*len(p))
for c in columns:
    columns[c]=cKDTree(np.concatenate(columns[c]))
    column_owners[c]=np.array(column_owners[c])
runs={}
foot_west,foot_east,foot_north,foot_south=(west,east,north,south) if suzakuin else (78,254,-224,-7)
for tile,(P,C,M,guide,fl,dis) in results.items():
    x,y,z=P.T
    for c,tree in columns.items():
        ids=np.flatnonzero((C==c)&(dis>=.069)&(x>=foot_west)&(x<=foot_east)&(z>=foot_north)&(z<=foot_south))
        d,h=tree.query(P[ids][:,[0,2]])
        k=column_owners[c][h]
        use=(d<.027)&(y[ids]<k[:,1]-.5)
        guide[ids[use]]=k[use,0].astype(int)
    # Exclude immovable ground, stone and water, as in the worker.
    guide[np.isin(M,[7,8,9,16,21]) | np.isin(C,[0x809568,0x9b8a6b,0xa19987,0xa39c8d])]=-1
    ix=np.flatnonzero(guide>=0)
    payload=guide[ix]+1+len(owners)*fl[ix]
    boundaries=np.r_[0,np.flatnonzero((np.diff(ix)!=1)|(np.diff(payload)!=0))+1,len(ix)]
    starts,ends=boundaries[:-1],boundaries[1:]
    runs[tile]=np.stack([ix[starts],ends-starts,payload[starts]],axis=1).ravel().tolist()
    print(tile,'segments',len(starts),'vertices',len(ix))
compact=lambda o:json.dumps(o,separators=(',',':'),ensure_ascii=False)
out=world/('suzakuin-parts.js' if suzakuin else 'dairi-parts.js')
out.write_text('// Generated by tools/measure_dairi_parts.py from the named meshes and the baked landmark tiles.\n'
               '// The runs are [start, count, owner], with a second range of IDs marking old decks.\n'
               +'export const centers = '+compact([r[1:3] for r in owners])+';\n'
               +'export const parts = {\n'+',\n'.join(compact(k)+':'+compact(v) for k,v in runs.items())+'\n};\n')
print(out.stat().st_size)
