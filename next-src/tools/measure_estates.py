"""近景タイルと元モデルから街の建具の位置を再計測する。python tools/measure_estates.py [data] [旧版のterrain]"""
import gzip
import json
import re
import sys
from collections import defaultdict
from functools import lru_cache
from math import floor
from pathlib import Path

import numpy as np

root = Path(__file__).resolve().parents[1]
data = Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'data'
if len(sys.argv) == 1 and not (data/'packs.json').exists() and not any(data.glob('0_*.bin.gz')):
    data = root.parent / 'next/data'
legacy = Path(sys.argv[2]) if len(sys.argv) > 2 else root.parent / 'heiankyo/terrain'
index = json.loads((data / 'tiles.json').read_text())
packs = json.loads((data / 'packs.json').read_text()) if (data / 'packs.json').exists() else {}


@lru_cache(maxsize=2)
def bundle(name):
    return (data / name).read_bytes()


def tile(name):
    key = name + '.bin.gz'
    if key in packs:
        file, start, size = packs[key]
        return gzip.decompress(bundle(file)[start:start + size])
    return gzip.decompress((data / key).read_bytes())


def faces():
    groups = defaultdict(set)
    for name, origin in index.items():
        if not name.startswith('0_'):
            continue
        buf = tile(name)
        nv, ni, nr, _ = map(int, np.frombuffer(buf, '<u4', 4))
        start = 16 + nr*4
        tags = np.cumsum(np.frombuffer(buf, 'u1', 7*nv, start + 8*nv).reshape(7, nv)[3:], axis=1, dtype='u1')
        near_palace = abs(origin[0]) < 480 and -400 < origin[2] < 1900
        kinds = [('blind', (0,168,137,79)), ('shutter', (6,143,111,76)), ('plaster', (5,232,225,210))]
        if near_palace:
            kinds.append(('dark', (0,70,59,51)))
        which = np.zeros(nv, 'u1')
        for i, (_, tag) in enumerate(kinds, 1):
            which[np.all(tags == np.asarray(tag)[:, None], axis=0)] = i
        if not which.any():
            continue
        a = np.frombuffer(buf, 'u1', 3*ni, start+15*nv).reshape(3,ni).astype('i4')
        v = a[0] + (a[1] << 8) + (a[2] << 16)
        ix = np.cumsum((v >> 1) ^ -(v & 1)).reshape(-1,3)
        ix = ix[(which[ix[:,0]] != 0) & (which[ix[:,0]] == which[ix[:,1]]) & (which[ix[:,0]] == which[ix[:,2]])]
        raw = np.frombuffer(buf, 'u1', nv*8, start).reshape(4,2,nv)[:3].astype('u2')
        pos = np.cumsum(raw[:,0] + (raw[:,1] << 8), axis=1, dtype='i2').T * origin[3] + origin[:3]
        pts = pos[ix]
        lo, hi = pts.min(axis=1), pts.max(axis=1)
        dx, dy, dz = (hi-lo).T
        keep = (dy>.4) & (np.maximum(dx,dz)>1) & (np.minimum(dx,dz)<.05)
        for tag, bounds in zip(which[ix[keep,0]], np.round(np.stack((lo[keep],hi[keep]),axis=2).reshape(-1,6),3)):
            groups[kinds[tag-1][0]].add(tuple(map(float,bounds)))
    return groups


def spatial(rows):
    cells = defaultdict(list)
    for q in sorted(rows):
        cells[floor((q[0]+q[1])/40), floor((q[4]+q[5])/40)].append(q)
    def around(x,z,r):
        return [q for i in range(floor((x-r)/20),floor((x+r)/20)+1)
                for j in range(floor((z-r)/20),floor((z+r)/20)+1) for q in cells[i,j]
                if abs((q[0]+q[1])/2-x)<r and abs((q[4]+q[5])/2-z)<r]
    return around


def extent(values):
    return (min(values)+max(values))/2


def centers(panels,k):
    centers = []
    for v in sorted((q[k]+q[k+1])/2 for q in panels):
        if not centers or v-centers[-1]>.1:
            centers.append(v)
    return centers


def residences(groups):
    shutters, plasters = spatial(groups['shutter']), spatial(groups['plaster'])
    blinds = spatial(groups['blind'])
    seen, result = set(), []
    for q in sorted(groups['blind']):
        x, z = (q[0]+q[1])/2, q[4]
        sheet = [t for t in blinds(x,z,1) if abs(t[0]-q[0])<.05]
        z = extent([t[4] for t in sheet])
        if (x,z) in seen:
            continue
        seen.add((x,z))
        width = q[1]-q[0]
        panels = shutters(x,z,22)
        front = [a for a in panels if a[1]-a[0]>1 and .85<z-a[4]<1.8 and abs((a[1]+a[0])/2-x)<width*.75]
        side = [a for a in panels if a[5]-a[4]>1 and -8<(a[4]+a[5])/2-z<-.8 and abs(abs(a[0]-x)-width/1.44)<.4]
        left = extent([a[0] for a in side if a[0]<x])
        right = extent([a[0] for a in side if a[0]>x])
        # 隣の棟と柱筋を共有する場合は、側面で最初に途切れたところまでを採る。
        side = sorted((a for a in panels if a[5]-a[4]>1 and min(abs(a[0]-left),abs(a[0]-right))<.2 and a[5]<z), key=lambda a:-a[5])
        continuous = []
        for a in side:
            if continuous and a[5]<min(t[4] for t in continuous)-.7:
                break
            continuous.append(a)
        back = [a for a in panels if a[1]-a[0]>1 and abs((a[0]+a[1])/2-x)<width*.74 and abs(a[4]-min(t[4] for t in continuous)+.21)<.32]
        north, south = extent([a[4] for a in back]), extent([a[4] for a in front])
        nx, nz = len(centers(back,0)), len(centers(continuous,4))
        store = [a for a in plasters(x,z,23) if left-.1<=(a[0]+a[1])/2<=right+.1 and north-.1<=(a[4]+a[5])/2<=south+.1]
        assert len(centers(front,0)) in (nx,nx-1) and store and nx>=2 and nz>0, (x,z)
        sx = round((max(a[1] for a in store)-min(a[0] for a in store))/(right-left)*nx)
        sz = round((max(a[5] for a in store)-min(a[4] for a in store))/(south-north)*nz)
        # 上端の傾斜は棟ごとの板戸から求める。敷地の高低差があっても梁の下で連続する。
        A = np.array([[(a[0]+a[1]-left-right)/2,(a[4]+a[5]-north-south)/2,1] for a in front+back])
        slope_x, slope_z, top = np.linalg.lstsq(A,[a[3] for a in front+back],rcond=None)[0]
        result.append([(left+right)/2,(north+south)/2,(right-left)/2,(south-north)/2,nx,nz,sx,sz,top,slope_x,slope_z,z])
    return result


def landmark(site):
    chunks = []
    for path in [legacy/('heian-baked-landmark-'+site+'.js'), *sorted(legacy.glob('heian-baked-landmark-'+site+'-*.js'))]:
        text = path.read_text()
        args = json.loads('['+text[text.index('(',text.index('window.'))+1:text.rindex(')')]+']')
        chunks.append(args[-1])
    return json.loads(''.join(chunks))


def palaces(groups):
    sites = (legacy/'heian-sites.js').read_text()
    zone = json.loads(re.search(r'"suzakuin":(\{[^}]+\})',sites)[1])
    entries = [
        ('daidairi',0,0,[('紫宸殿','south'),('清涼殿','east'),('仁寿殿','south'),('承香殿','south'),('常寧殿','south'),('弘徽殿','east')]),
        ('suzakuin',zone['x']/10,zone['z']/10,[('朱雀院正殿（','south'),('朱雀院仁寿殿（','south'),('朱雀院清涼殿風西殿（','east'),('皇太夫人温子御所正殿（','south')])]
    result = []
    for site, ox, oz, halls in entries:
        model = landmark(site)
        for prefix, front in halls:
            pieces = [(re.sub(r' \d+$','',q['name'].split(' / ')[-1]),q) for q in model['meshes']]
            label, wall = next((k[:-2],q) for k,q in pieces if k.startswith(prefix) and k.endswith('内壁'))
            posts = [q for k,q in pieces if k in (label+'柱',label+'高柱')]
            xs,zs = [sorted(set(round(q['position'][k]/10,3) for q in posts)) for k in (0,2)]
            left,right,north,south = ox+xs[0],ox+xs[-1],oz+zs[0],oz+zs[-1]
            qx,qz = (left+right)/2,(north+south)/2
            def heights(q):
                g = model['geometries'][q['geometry']]['attrs']['position']
                y = (q['position'][1]+g['min'][1])/10
                return y,y+g['scale'][1]*65535/10
            beam = next(q for k,q in pieces if k in (label+'梁',label+'高梁'))
            upper = next(q for k,q in pieces if k==label+'内壁上小壁')
            # 資料中の柱列と、街タイルの壁を突き合わせる。屋根・柱・床には触れない。
            faces = [q for kind in ('plaster','dark') for q in groups[kind] if abs(q[0]-left)<.035 and abs(q[1]-right)<.035 and abs(q[4]-south)<.035 and abs(q[5]-south)<.035]
            bottom, top = min(q[2] for q in faces),max(q[3] for q in faces)
            assert any(abs(q[3]-top)<.03 and abs((q[3]-q[2])-(heights(upper)[1]-heights(upper)[0]))<.06 for q in faces), (label,faces)
            y = top+heights(beam)[0]-heights(upper)[1]
            result.append([label,qx,qz,(right-left)/2,(south-north)/2,len(xs)-1,len(zs)-1,front,y,bottom,top])
    return result


if __name__=='__main__':
    groups = faces()
    def render(rows):
        return '[\n'+',\n'.join('  '+json.dumps([round(v,4) if isinstance(v,float) else v for v in row],ensure_ascii=False,separators=(',',':')) for row in rows)+'\n]'
    homes, courts = residences(groups), palaces(groups)
    target = root/'src/world/estate-layout.js'
    target.write_text('// tools/measure_estates.py で計測。配置・建具の元データは街のモデル。\n'
        '// x,z,半幅,半奥行,柱間数x,z,塗籠の間数x,z,建具上端,傾斜x,z,元の御簾のz\nexport const residences = '+render(homes)+';\n'
        '// 名称,x,z,半幅,半奥行,柱間数x,z,開ける面,梁の下端,壁下端,壁上端\nexport const palaces = '+render(courts)+';\n')
    print(len(homes),'寝殿・対屋 /',len(courts),'内裏・朱雀院の殿舎')
