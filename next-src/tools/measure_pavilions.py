import json,base64
from scipy.spatial import cKDTree
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

def read_parts(path):
    line=path.read_text().split('HEIAN_BAKED_COMPONENT(',1)[1].rstrip().rstrip(');')
    data=json.loads(json.loads('['+line+']')[-1])
    parts=[]
    for bucket in data['buckets']:
        cat=bucket['cat']
        if cat not in ('column','roof','floor'):continue
        geo=bucket['geometry'];attr=geo['attrs']['position']
        xyz=np.frombuffer(base64.b64decode(attr['b']),'<u2').reshape(-1,3)*attr['scale']+attr['min']
        codes=geo['index']
        ix=np.frombuffer(base64.b64decode(codes['b']),'<u2' if '16' in codes['t'] else '<u4').reshape(-1,3) if codes else np.arange(len(xyz)).reshape(-1,3)
        points,back=np.unique(np.round(xyz,1),axis=0,return_inverse=True)
        tri=back[ix];A=np.r_[tri[:,0],tri[:,1]];B=np.r_[tri[:,1],tri[:,2]]
        _,labels=connected_components(coo_matrix((np.ones(len(A)),(A,B)),shape=(len(points),len(points))),directed=False)
        for label in np.unique(labels[tri[:,0]]):
            subset=tri[labels[tri[:,0]]==label]
            ids,indices=np.unique(subset,return_inverse=True)
            p=points[ids];lo=p.min(0);hi=p.max(0)
            parts.append(dict(cat=cat,p=p,tri=indices.reshape(-1,3),lo=lo,hi=hi,center=(lo+hi)/2))
    return parts

def read_models(legacy):
    models=[]
    for path in sorted(legacy.glob('heian-baked-noble-*.js')):
        parts=read_parts(path)
        decks=[]
        for part in parts:
            lo,hi=part['lo'],part['hi']; x,z=part['center'][[0,2]]
            if part['cat']!='floor' or min((hi-lo)[[0,2]])<9 or not 7.9<hi[1]<11.2:continue
            roofs=[p for p in parts if p['cat'] in ('roof','column') and p['lo'][1]>hi[1]+4 and np.max(abs(p['center'][[0,2]]-[x,z]))<.3]
            poles=[p for p in parts if p['cat']=='column' and p['lo'][1]<hi[1] and p['hi'][1]>hi[1]+8 and np.max((p['hi']-p['lo'])[[0,2]])<6 and np.all(p['center'][[0,2]]>=lo[[0,2]]-.5) and np.all(p['center'][[0,2]]<=hi[[0,2]]+.5)]
            kind='link' if abs(hi[1]-8.8)<.11 else 'pavilion' if abs((hi[0]-lo[0])/(hi[2]-lo[2])-112/88)<.004 and abs(lo[1]-7)<.1 else 'house'
            decks.append(dict(x=x,z=z,w=(hi[0]-lo[0])/2,d=(hi[2]-lo[2])/2,top=hi[1],kind=kind,roofs=roofs,poles=poles))
        anchor=min((d for d in decks if d['kind']=='house'),key=lambda d:abs(d['x'])+abs(d['z'])*.005)
        models.append((decks,anchor))
    return models


def fit_estates(legacy,wood,records,mid,half):
    """Locate each instanced estate from its measured central hall and other floor rectangles."""
    models=read_models(legacy);keys=list(wood);tree=cKDTree([mid(k) for k in keys])
    families={}
    for decks,anchor in models:
        for box,room in records.items():
            if room['kind']!='house':continue
            x,z=mid(box);w,d=half(box);sx=w/anchor['w'];sz=d/anchor['d']
            if abs(sz/sx-1)>.05:continue
            ox=x-anchor['x']*sx;oz=z-anchor['z']*sz
            distances,ids=tree.query([(q['x']*sx+ox,q['z']*sz+oz) for q in decks])
            matched=[(q,keys[i]) for q,df,i in zip(decks,distances,ids)
                     if df<.10 and abs(q['w']*sx-half(keys[i])[0])<.10 and abs(q['d']*sz-half(keys[i])[1])<.10]
            if len(matched)>=.78*len(decks) and len(matched)>len(families.get(box,[])):
                families[box]=matched
    return list(families.values())
