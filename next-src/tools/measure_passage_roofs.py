"""Match roof sheets, ridge caps and column heads to the measured estate component.
Emit runs of original tile vertex numbers. A beam extending into an adjacent
hall still belongs to its own frame. The source floor/mesh order is preserved."""
from collections import defaultdict
from math import floor
import json, numpy as np
from scipy.spatial import cKDTree
import measure_raised_floors as s

def decode(name):
    o=s.src.index[name];buf=s.src.tile(name);nv,ni,nr,_=map(int,np.frombuffer(buf,'<u4',4));off=16+nr*4
    raw=np.frombuffer(buf,'u1',8*nv,off).reshape(4,2,nv).astype('u2')
    p=(raw[:,0]+(raw[:,1]<<8)).cumsum(1).astype('i2').T[:,:3]*o[3]+o[:3]
    attr=np.frombuffer(buf,'u1',7*nv,off+8*nv).reshape(7,nv).cumsum(1).astype('u1').T
    return p,attr[:,4:].astype('i4')@[65536,256,1]
frames=[];bins=defaultdict(list)
for box,q in s.frames.items():
    x,z=s.mid(box);w,d=s.half(box);sx,sz=w/q['w'],d/q['d'];scale=(sx+sz)/2
    parts=[]
    for p in q['roofs']+q['poles']:
        pole=any(p is item for item in q['poles'])
        pts=p['p'] if not pole else p['p'][p['p'][:,1]>q['top']+4]
        xyz=(pts-[q['x'],q['top'],q['z']])*[sx,scale,sz]
        color=0x6a5543 if p['cat']=='roof' else 0x6b4b35
        # Use plan coordinates to identify surviving vertices in all LODs.
        parts.append((xyz.min(0),xyz.max(0),cKDTree(xyz[:,[0,2]]),xyz,color,pole))
    idx=len(frames);frames.append((box,q,x,z,sx,sz,parts))
    for lod in range(3):
        size=960 if lod==2 else 240
        for a in range(floor((x-w-8)/size),floor((x+w+8)/size)+1):
            for b in range(floor((z-d-8)/size),floor((z+d+8)/size)+1):bins[f'{lod}_{a}_{b}'].append(idx)
low=np.full(len(frames),np.inf);counts=np.zeros((3,len(frames)),int);runs={};out=s.src.root/'src/world'
for name,ids in bins.items():
    if name not in s.src.index:continue
    lod=int(name[0]);P,C=decode(name)
    ix=np.flatnonzero(np.isin(C,[0x6a5543,0x6b4b35,0x463b33]));p=P[ix];c=C[ix]
    if not len(p):continue
    positions=cKDTree(p[:,[0,2]]);owners=np.full(len(p),-1);weights=np.full(len(p),1e3)
    for frame in ids:
        box,q,x,z,sx,sz,parts=frames[frame];w,d=s.half(box)
        select=np.array(positions.query_ball_point([x,z],np.hypot(w+4,d+4)),int)
        if not len(select):continue
        xyz=p[select]-[x,s.wood[box][0],z];xyz[:,1]-=xyz[:,0]*s.wood[box][1]+xyz[:,2]*s.wood[box][2]
        tol=max(.048,s.src.index[name][3]*1.9)
        for l,h,tree,points,color,pole in parts:
            possible=np.flatnonzero((c[select]==color) & (xyz[:,0]>=l[0]-tol)&(xyz[:,0]<=h[0]+tol)&
                (xyz[:,2]>=l[2]-tol)&(xyz[:,2]<=h[2]+tol)&(xyz[:,1]>=l[1]-1.15)&(xyz[:,1]<=h[1]+1.15))
            if not len(possible):continue
            dist,nearest=tree.query(xyz[possible][:,[0,2]],k=min(6,len(points)))
            if dist.ndim==1:dist=dist[:,None];nearest=nearest[:,None]
            mismatch=abs(xyz[possible,1,None]-points[nearest,1])
            score=np.min(np.where(dist<=tol,dist+np.minimum(mismatch,1.5)*.06,1e4),axis=1)
            # The high-detail hipped caps have many coplanar vertices collapsed
            # by the older exporter. Their enclosed footprint is isolated on the pond.
            if q['kind']=='pavilion' and len(points)>1000:score=np.minimum(score,.29)
            take=score<weights[select[possible]]
            hit=select[possible[take]];weights[hit]=score[take];owners[hit]=frame
    hit=np.flatnonzero(owners>=0)
    if not len(hit):continue
    original=ix[hit];owner=owners[hit]
    if lod==0:
        for frame in set(owner):
            selected=original[(owner==frame)&(C[original]==0x6a5543)];box,q,x,z,*_=frames[frame]
            if len(selected):
                old,gx,gz=s.wood[box];p0=P[selected]
                low[frame]=min(low[frame],np.min(p0[:,1]-old-(p0[:,0]-x)*gx-(p0[:,2]-z)*gz))
    counts[lod]+=np.bincount(owner,minlength=len(frames))
    starts=np.r_[0,np.flatnonzero((np.diff(original)!=1)|(np.diff(owner)!=0))+1];ends=np.r_[starts[1:],len(original)]
    runs[name]=np.stack([original[starts],ends-starts,owner[starts]],axis=1).ravel().tolist()

assert np.isfinite(low).all(),[(frames[i][1]['kind'],frames[i][2:4]) for i in np.flatnonzero(~np.isfinite(low))][:10]
rows=[]
for i,(box,q,x,z,sx,sz,parts) in enumerate(frames):
    goal=3.05 if q['kind']=='pavilion' else 2.90
    lift=max(0,goal-low[i]);ext=np.array([[a[0],a[2],b[0],b[2],a[1],b[1]] for a,b,_,__,___,pole in parts if not pole])
    rows.append([round(x,4),round(z,4),round(lift,4),*np.round(np.r_[ext[:,:2].min(0),ext[:,2:4].max(0),low[i],ext[:,5].max()],4)])
# The far exporter removes the shallow six-vertex gables. Reuse their measured
# cross-sections for those particular frames instead of leaving a gap at distance.
distant_gables=[]
for i in np.flatnonzero(counts[2]==0):
    _,q,_,_,sx,sz,_=frames[i]
    assert q['kind']=='link' and len(q['roofs'])==1 and len(q['roofs'][0]['p'])==6
    roof=q['roofs'][0]
    rise=(roof['hi'][1]-roof['lo'][1])*(sx+sz)/2
    distant_gables.append([int(i),round(rise,4)])
def compact(o):return json.dumps(o,separators=(',',':'),ensure_ascii=False)
(out/'passage-frames.js').write_text('// Generated by tools/measure_passage_roofs.py. Metres, relative to the measured deck.\nexport const frames = '+compact(rows)+';\nexport const distantGables = '+compact(distant_gables)+';\nexport const vertexRuns = {\n'+',\n'.join(compact(k)+':'+compact(v) for k,v in sorted(runs.items()))+'\n};\n')
print('profiles',len(rows),'tagged',counts.sum(1).tolist(),'runs',sum(len(v)//3 for v in runs.values()),'bytes',(out/'passage-frames.js').stat().st_size,flush=True)
for i,(box,q,x,z,*_) in enumerate(frames):
    if abs(x-1605)<32 and abs(z-950)<35:print(q['kind'],x,z,'old',round(low[i],2),'lift',rows[i][2],counts[:,i].tolist())
