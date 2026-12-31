"""焼成後の五條天神・東寺金堂・内裏の部材を整える。
使い方: python3 tools/refine_landmarks.py <元のdata> <旧版terrain> <変更ファイル出力先>
入力は bake_land.py 済みの未加工タイル。出力を data に重ねて pack.py を実行する。
"""
import sys
import re
import json
import gzip
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
import measure_facades as source

data, legacy, output = map(Path, sys.argv[1:4])
output.mkdir(exist_ok=True, parents=True)
tiles = json.loads((data/'tiles.json').read_text())
raw = np.frombuffer(gzip.decompress((data/'terrain.gz').read_bytes()), 'u1').reshape(2,601,401)
terrain = (raw[0].astype('u2')+(raw[1].astype('u2')<<8)).cumsum(1).astype('i2') / 20

def ground(x,z):
    u=(x+10000)/50; v=(z+15000)/50
    i=u.astype(int); j=v.astype(int); u=u-i; v=v-j
    a,b,c,d=terrain[j,i],terrain[j,i+1],terrain[j+1,i],terrain[j+1,i+1]
    return np.where(u+v<=1,a+(b-a)*u+(c-a)*v,d+(c-d)*(1-u)+(b-d)*(1-v))

def zipped(path,contents):
    path.write_bytes(gzip.compress(contents,compresslevel=7,mtime=0))

class Tile:
    def __init__(self,name):
        self.name=name
        self.origin=np.array(tiles[name][:3]); self.unit=tiles[name][3]
        buf=gzip.decompress((data/(name+'.bin.gz')).read_bytes())
        nv,ni,nr,_=map(int,np.frombuffer(buf,'<u4',4))
        self.ranges=np.frombuffer(buf,'<u4',nr,16).copy()
        off=16+4*nr
        raw=np.frombuffer(buf,'u1',8*nv,off).reshape(4,2,nv).astype('u2')
        self.pos=[(raw[:,0]+(raw[:,1]<<8)).cumsum(1).astype('i2').T.copy()]
        self.attr=[np.frombuffer(buf,'u1',7*nv,off+8*nv).reshape(7,nv).cumsum(1).astype('u1').T.copy()]
        zz=np.frombuffer(buf,'u1',3*ni,off+15*nv).reshape(3,ni).astype(int)
        zz=zz[0]+256*zz[1]+65536*zz[2]
        self.idx=((zz>>1)^-(zz&1)).cumsum().reshape(-1,3)
        self.nv=nv; self.extra=[]; self.keep=np.ones(len(self.idx),bool)
        pts=self.pos[0][:,:3]*self.unit+self.origin
        tri=pts[self.idx]; self.lo=tri.min(1); self.hi=tri.max(1)
        rgb=self.attr[0][self.idx[:,0],4:].astype(int); self.rgb=rgb[:,0]*65536+rgb[:,1]*256+rgb[:,2]
        self.faceindex=None

    def box_faces(self,lo,hi):
        # A cube triangle spans a full rectangular face. Require both corners,
        # including height, so nearby joinery of the same colour is untouched.
        if self.faceindex is None:
            self.red=np.flatnonzero(self.rgb==0xa64032)
            self.faceindex=cKDTree(np.c_[self.lo[self.red],self.hi[self.red]])
        found=set()
        for ax in range(3):
            for edge in (lo[ax],hi[ax]):
                a=lo.copy();b=hi.copy();a[ax]=b[ax]=edge
                matches=self.faceindex.query_ball_point(np.r_[a,b],self.unit*1.1,p=np.inf)
                found.update(self.red[matches])
        return list(found)

    def add(self,faces,color,mat=0):
        if not len(faces):return
        t=np.array(faces,float)
        normals=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]); norm=np.linalg.norm(normals,axis=1)
        normals=normals/np.maximum(norm[:,None],1.e-12)
        pts=t.reshape(-1,3); q=np.rint((pts-self.origin)/self.unit)
        h=np.rint(100*(pts[:,1]-ground(pts[:,0],pts[:,2])))
        p=np.c_[q,h].astype('<i2')
        att=np.empty((len(pts),7),'u1')
        att[:,:3]=np.repeat(np.rint(normals*127).astype('i1'),3,axis=0).view('u1')
        att[:,3]=mat;att[:,4:]=[color>>16,(color>>8)&255,color&255]
        packed=np.c_[p.view('u1').reshape(-1,8),att]
        unique,inv=np.unique(packed,axis=0,return_inverse=True)
        self.pos.append(unique[:,:8].copy().view('<i2').reshape(-1,4))
        self.attr.append(unique[:,8:]);self.extra.append(inv.reshape(-1,3)+self.nv);self.nv+=len(unique)

    def save(self):
        idx=self.idx[self.keep]
        if self.ranges.size:
            # Far tiles have 16 draw ranges. All appended faces belong to the shrine subcell.
            offset=0;parts=[]
            for i in range(0,len(self.ranges),2):
                start,count=map(int,self.ranges[i:i+2]);sl=slice(start//3,(start+count)//3)
                part=self.idx[sl][self.keep[sl]]
                if i//2==(9%4)*4+4%4:part=np.concatenate([part,*self.extra])
                self.ranges[i:i+2]=[offset,part.size];offset+=part.size;parts.append(part)
            idx=np.concatenate(parts)
        elif self.extra: idx=np.concatenate([idx,*self.extra])
        p=np.concatenate(self.pos);a=np.concatenate(self.attr)
        dp=np.diff(p,axis=0,prepend=np.zeros((1,4),'<i2')).astype('<i2').view('u1').reshape(-1,8)
        da=np.diff(a,axis=0,prepend=np.zeros((1,7),'u1')).astype('u1')
        diff=np.diff(idx.ravel(),prepend=0);zz=((diff<<1)^(diff>>63)).astype('<u4').view('u1').reshape(-1,4)
        assert zz[:,3].max()==0
        head=np.array([len(p),idx.size,self.ranges.size,0,*self.ranges],'<u4')
        zipped(output/(self.name+'.bin.gz'),head.tobytes()+dp.T.tobytes()+da.T.tobytes()+zz[:,:3].T.tobytes())

def mesh_faces(rings):
    # Rings run clockwise when viewed from above. Bottom, sides and top face out.
    out=[];n=len(rings[0])
    for lo,hi in zip(rings,rings[1:]):
        for i in range(n):
            j=(i+1)%n;out.extend([[lo[i],hi[i],hi[j]],[lo[i],hi[j],lo[j]]])
    for i in range(1,n-1):
        out.extend([[rings[0][0],rings[0][i],rings[0][i+1]],
                    [rings[-1][0],rings[-1][i+1],rings[-1][i]]])
    return out

def rect(x,y,z,w,d):
    return [[x-w/2,y,z-d/2],[x+w/2,y,z-d/2],[x+w/2,y,z+d/2],[x-w/2,y,z+d/2]]

def named(site):
    model=source.source.landmark(site)
    place=source.sites[site] if site!='daidairi' else {'x':0,'z':0}
    for node in model['meshes']:
        b=source.bounds(model,node,place)
        if b is not None:yield re.sub(r' \d+$','',node['name'].split('/')[-1].strip()),*b

def shrine():
    members=list(named('gojoTenjin'))
    front=max((m for m in members if m[0]=='五條天神玉垣貫'),key=lambda m:m[1][2])
    _,lo,hi=front
    cx=(lo[0]+hi[0])/2;z=(lo[2]+hi[2])/2;gap=3.4
    for tile in ('0_4_9','1_4_9','2_1_2'):
        t=Tile(tile)
        inside=(t.lo[:,2]>lo[2]-.02)&(t.hi[:,2]<hi[2]+.02)&(t.rgb==0xa64032)
        rail=inside & (t.lo[:,0]>=lo[0]-.02)&(t.hi[:,0]<=hi[0]+.02)&((t.hi[:,0]-t.lo[:,0]>10)|(abs(t.lo[:,0]-lo[0])<.02)|(abs(t.hi[:,0]-hi[0])<.02))
        assert rail.sum()==12,(tile,rail.sum())
        bottom=t.lo[rail,1].min();top=t.hi[rail,1].max()
        t.keep[rail]=False
        posts=inside & (np.maximum(abs(t.lo[:,0]-cx),abs(t.hi[:,0]-cx))<.17)
        t.keep[posts]=False
        for a,b in [(lo[0],cx-gap/2),(cx+gap/2,hi[0])]:
            x=(a+b)/2;t.add(mesh_faces([rect(x,y,z,b-a,hi[2]-lo[2]) for y in [bottom,top]]),0xa64032)
        # Keep the flanking posts. Put a matching end post immediately beside each opening edge.
        if posts.any():
            base=t.lo[posts,1].min();angles=np.arange(10)*2*np.pi/10
            for x in [cx-gap/2-.15,cx+gap/2+.15]:
                t.add(mesh_faces([np.c_[x+.15*np.cos(angles),np.full(10,y),z+.15*np.sin(angles)] for y in [base,top]]),0xa64032)
        t.save()
    # The original collision raster painted the rail as a high floor across two
    # 0.5 m rows. Sample actual step tops at cell centres; the side rails remain solid.
    offset=top-hi[1]
    steps=[(a,b) for n,a,b in members if n in ('五條天神社殿階','五條天神参道砂利','五條天神社殿床板')]
    path='w_4_9.gz';w=np.frombuffer(gzip.decompress((data/path).read_bytes()),'u1').reshape(480,480).copy()
    for iz in range(480):
        zz=2160+(iz+.5)*.5
        for ix in range(219,251):
            xx=960+(ix+.5)*.5
            if abs(xx-cx)<gap/2 and 2292.5<=zz<2295.5:
                heights=[b[1]+offset for a,b in steps if a[0]<=xx<=b[0] and a[2]<=zz<=b[2]]
                h=max([0,*[v-ground(np.asarray(xx),np.asarray(zz)) for v in heights]])
                w[iz,ix]=np.clip(round(h/.015),0,254)
            elif lo[0]<=xx<=hi[0] and abs(zz-z)<=.41 and abs(xx-cx)>=gap/2:w[iz,ix]=255
    zipped(output/path,w.tobytes())

def bracket(lo,hi,is_block,coarse):
    x,y,z=(lo+hi)/2;w,h,d=hi-lo
    if is_block:
        # A flat bearing at each end, a wider upper lip and the sloping to-kuri below it.
        profile=[(0,.67),(.58,1),(1,1)] if coarse else [(0,.67),(.18,.67),(.53,.94),(.63,1),(1,1)]
        rings=[rect(x,lo[1]+h*v,z,w*s,d*s) for v,s in profile]
        return mesh_faces(rings)
    # Keep the entire upper bearing flat. Round the underside up towards the two tips.
    along=w>=d;length=max(w,d);breadth=min(w,d)
    points=[(-.5,.42),(-.46,.27),(-.39,.10),(-.31,0),(.31,0),(.39,.10),(.46,.27),(.5,.42),(.5,1),(-.5,1)]
    if coarse:points=[(-.5,.42),(-.31,0),(.31,0),(.5,.42),(.5,1),(-.5,1)]
    def side(sign):return [[x+u*length,lo[1]+v*h,z+sign*breadth/2] if along else [x-sign*breadth/2,lo[1]+v*h,z+u*length] for u,v in points]
    front,back=side(1),side(-1);out=[]
    # Split each profile strip into two triangles rather than using a fan on its concave underside.
    for i in range(len(points)-3):
        j=i+1
        for edge,sign in [(front,1),(back,-1)]:
            a,b=np.array(edge[i]),np.array(edge[j]);c=b.copy();d_=a.copy();c[1]=d_[1]=hi[1]
            faces=[[a,b,c],[a,c,d_]]
            out.extend(faces if sign==1 else [f[::-1] for f in faces])
    for i in range(len(points)):
        j=(i+1)%len(points);out.extend([[front[i],back[j],front[j]],[front[i],back[i],back[j]]])
    return out

def temple():
    members=list(named('toji'));seen=set();parts=[]
    for name,a,b in members:
        if not name.startswith('金堂組物') or not any(s in name for s in ('大斗','巻斗','肘木')):continue
        key=tuple(np.rint(np.r_[a,b]*100))
        if key not in seen:parts.append((name,a,b));seen.add(key)
    for level in (0,1):
        t=Tile(f'{level}_1_18')
        # Find the vertical placement of the hall from a named capital's top face.
        _,lo,hi=next(r for r in parts if r[0]=='金堂組物大斗')
        near=(np.abs(t.lo[:,0]-lo[0])<.02)&(np.abs(t.hi[:,0]-hi[0])<.02)&(np.abs(t.lo[:,2]-lo[2])<.02)&(np.abs(t.hi[:,2]-hi[2])<.02)&(t.hi[:,1]==t.lo[:,1])&(t.rgb==0xa64032)
        if level==0:
            heights=np.unique(t.lo[near,1]);assert len(heights)==2,heights
            shift=np.array([0,round(heights[-1]-hi[1],2),0])
        removed=0;geoms={}
        for n,a,b in parts:
            lo=a+shift;hi=b+shift
            faces=t.box_faces(lo,hi)
            # At medium range baking omitted many small blocks. Restore their bearing faces.
            if level==0 and len(faces)<8:raise ValueError((n,lo,hi,len(faces)))
            removed+=len(faces);t.keep[faces]=False
            col=0xb56349 if n.endswith(('巻斗','大斗')) else 0xa95039
            geoms.setdefault(col,[]).extend(bracket(lo,hi,n.endswith(('巻斗','大斗')),level!=0))
        # The front pair of small blocks in the second and third courses ended
        # in mid-air. A longitudinal timber bears on each pair; at the corners
        # the short side butts against the long side without overlapping it.
        posts=[(a+b)/2 for n,a,b in parts if n=='金堂組物大斗']
        z0,z1=min(p[2] for p in posts),max(p[2] for p in posts)
        x0,x1=min(p[0] for p in posts),max(p[0] for p in posts)
        for course in ('二','三'):
            # Use the named transverse arm to measure this course's outward offset.
            arms=[(a,b) for n,a,b in parts if n=='金堂組物秤肘木'+course]
            reach=z0-min((a[2]+b[2])/2 for a,b in arms)
            seat=arms[0][1][1]+shift[1]+.32
            depth=.25; height=.24
            for z in (z0-reach,z1+reach):
                geoms[0xa95039].extend(mesh_faces([rect((x0+x1)/2,y,z,x1-x0+2*reach+depth,depth) for y in (seat,seat+height)]))
            for x in (x0-reach,x1+reach):
                geoms[0xa95039].extend(mesh_faces([rect(x,y,(z0+z1)/2,depth,z1-z0+2*reach-depth) for y in (seat,seat+height)]))
        for color,faces in geoms.items():t.add(faces,color)
        print(t.name,'brackets',len(parts),'removed faces',removed);t.save()

def palace():
    t=Tile('0_0_-1');medium=Tile('1_0_-1')
    halls={'紫宸殿','清涼殿','仁寿殿','承香殿','常寧殿','弘徽殿'}
    slabs=[r for r in json.loads(gzip.decompress((data/'facades.gz').read_bytes())) if r[0]=='hallfloor']
    members=list(named('daidairi'));faces=[];distant=[];placed=set()
    oldstones=[(a,b) for n,a,b in members if n=='礎石']
    corridor=[(a,b) for n,a,b in members if n=='内裏回廊柱']
    for hall in sorted(halls):
        columns=[(a,b) for n,a,b in members if n in (hall+'柱',hall+'高柱')]
        _,_,_,base,*_=min(slabs,key=lambda r:np.hypot(r[1]-np.mean([a[0] for a,b in columns]),r[2]-np.mean([a[2] for a,b in columns])))
        _,plinth_lo,plinth_hi=next(r for r in members if r[0]==hall+'基壇')
        # A few corridor posts also land directly on a hall's stone terrace.
        # Do not add plinths to corridor posts standing on raised timber walks.
        for a,b in corridor:
            mid=(a+b)/2
            if all(plinth_lo[i]+.15<mid[i]<plinth_hi[i]-.15 for i in (0,2)):
                columns.append((a,b))
        for lo,hi in columns:
            x,_,z=(lo+hi)/2;dia=hi[0]-lo[0];angle=np.arange(20)*2*np.pi/20
            key=(round(x,3),round(z,3))
            if key in placed:continue
            placed.add(key)
            for a,b in oldstones:
                if np.max(abs(((a+b)/2)[[0,2]]-[x,z]))>.035:continue
                for tile in (t,medium):
                    bounded=(tile.rgb==0xa39c8d)&(tile.lo[:,0]>a[0]-.025)&(tile.hi[:,0]<b[0]+.025)&(tile.lo[:,2]>a[2]-.025)&(tile.hi[:,2]<b[2]+.025)
                    tile.keep[bounded&(tile.lo[:,1]>base-.20)&(tile.hi[:,1]<base+.40)]=False
            # The shoulder belongs to one stone. Its broad foot meets the masonry;
            # the flat seat is slightly wider than the column and clears the timber floor.
            rings=[np.c_[x+dia*radius*np.cos(angle),np.full(len(angle),base+v),z+dia*radius*np.sin(angle)] for v,radius in [(0,1.03),(.065,1.10),(.125,1.08),(.18,.99),(.224,.84),(.254,.69),(.263,.64)]]
            faces.extend(mesh_faces(rings))
            distant.extend(mesh_faces([r[::2] for r in [rings[0],rings[2],rings[-1]]]))
        print(hall,len(columns))
    print('礎石',len(placed))
    for tile in (t,medium):
        tile.add(faces if tile is t else distant,0xa19987);tile.save()

if __name__=='__main__':
    shrine();temple();palace()
