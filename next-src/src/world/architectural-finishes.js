import { panels } from './clerestories.js';
// 焼成済みの近・中・遠景から、同じ材色で出力された床・壁・構造材を寸法と面の向きで区別する。
// 位置の単位はタイルごとに異なる。pos の4成分目だけは地面からの高さ（cm）。
export const finish = { boardsX:18, boardsZ:19, edge:20, paving:21, plaster:22, grille:23 };
const timber = 0xc9a977, stone = 0xa39c8d, frieze = 0x4a231a, windowBack = 0x2b1d18, vermilion = 0xa64032;
const rgbAt = (color,i) => (color[i]<<16) | (color[i+1]<<8) | color[i+2];
const spread = (a,b,c) => Math.max(a,b,c)-Math.min(a,b,c);

// 元モデルで「内壁上小壁」と名付けられた面。朱塗りの扉・柱と同じ材色なので、元の幅・上下端・面位置を照合する。
const panelGrid=new Map();
const panelKey=(x,z)=>Math.floor(x/16)+','+Math.floor(z/16);
for(const panel of panels) {
  const [x,z]=panel;
  for(const i of new Set([Math.floor((x-.09)/16),Math.floor((x+.09)/16)]))
    for(const j of new Set([Math.floor((z-.09)/16),Math.floor((z+.09)/16)])) {
      const key=i+','+j;
      if(!panelGrid.has(key))panelGrid.set(key,[]);
      panelGrid.get(key).push(panel);
    }
}
function measuredPanel(pos,i,j,k,origin,width,along) {
  if(!origin)return false;
  const [cx,cy,cz,unit]=origin;
  const mid=d=>(Math.min(pos[i+d],pos[j+d],pos[k+d])+Math.max(pos[i+d],pos[j+d],pos[k+d]))*unit/2;
  const x=cx+mid(0),z=cz+mid(2),candidates=panelGrid.get(panelKey(x,z));
  if(!candidates)return false;
  const lo=cy+Math.min(pos[i+1],pos[j+1],pos[k+1])*unit,hi=cy+Math.max(pos[i+1],pos[j+1],pos[k+1])*unit;
  return candidates.some(([px,pz,w,b,t,axis])=>axis===+along && Math.abs(w-width)<.07 &&
    Math.abs(x-px)<.055 && Math.abs(z-pz)<.055 && Math.abs(lo-b)<.07 && Math.abs(hi-t)<.07);
}

// 小壁の直上には梁が一本、その上に軒下小舞がある。同じ朱の柱・扉・梁には白を塗らない。
function behindBeam(x,y,z,soffits,tol) {
  for (const [x0,x1,base,z0,z1] of soffits) {
    if (Math.abs(base-y-1) < tol && x>=x0-.18 && x<=x1+.18 && z>=z0-.18 && z<=z1+.18) return true;
  }
  return false;
}

export function finishArchitecture(unit, data, origin) {
  const {pos,nor,color,idx} = data;
  const soffits = [], tags = new Uint8Array(pos.length/4);
  for (let t=0;t<idx.length;t+=3) {
    const i=4*idx[t];
    if (nor[i+3]!==0 || nor[i+1]>-123 || rgbAt(color,i)!==frieze) continue;
    const j=4*idx[t+1], k=4*idx[t+2];
    soffits.push([Math.min(pos[i],pos[j],pos[k])*unit, Math.max(pos[i],pos[j],pos[k])*unit,
      pos[i+1]*unit, Math.min(pos[i+2],pos[j+2],pos[k+2])*unit, Math.max(pos[i+2],pos[j+2],pos[k+2])*unit]);
  }
  // 床板の向きが変わる隅は同じ位置を共有する。異なる材を割り当てる隅だけを分ける。
  const copies = [], variants = new Map();
  let indices = idx;
  function assign(at,tag) {
    const v=idx[at], recorded=tag+1;
    if (!tags[v] || tags[v]===recorded) { tags[v]=recorded; return; }
    const key=v*32+tag;
    let copy=variants.get(key);
    if (copy===undefined) {
      copy=tags.length+copies.length;
      if (copy>=65536 && indices.BYTES_PER_ELEMENT===2) indices=new Uint32Array(indices);
      variants.set(key,copy);
      copies.push([v,tag]);
    }
    indices[at]=copy;
  }
  for (let t=0;t<idx.length;t+=3) {
    const i=4*idx[t], j=4*idx[t+1], k=4*idx[t+2], m=nor[i+3];
    if (m!==0 && m!==6 && m!==7) continue;
    const colorId=rgbAt(color,i);
    if (!(m===6 && (colorId===timber || colorId===0x6e5a44) || m===7 && colorId===stone ||
          m===0 && (colorId===frieze || colorId===windowBack || colorId===vermilion))) continue;
    const dx=spread(pos[i],pos[j],pos[k])*unit, dz=spread(pos[i+2],pos[j+2],pos[k+2])*unit;
    const width=Math.max(dx,dz), depth=Math.min(dx,dz), ny=nor[i+1];
    let tag=m;
    if (m===6 && ny>123 && width>.9 && depth>.34) tag=dx>=dz ? finish.boardsX : finish.boardsZ;
    if (m===6 && Math.abs(ny)<6 && width>.34 && depth<.08) {
      const rise=spread(pos[i+3],pos[j+3],pos[k+3])*.01;
      const high=Math.max(pos[i+3],pos[j+3],pos[k+3])*.01;
      if (rise>=.10 && rise<=.85 && (high<2.4 || rise<=.26 && width>2.6)) tag=finish.edge;
    }
    if (m===7 && ny>123 && width>.9 && depth>.37) tag=finish.paving;
    if (m===0 && Math.abs(ny)<6 && width>.65 && depth<.09) {
      if (colorId===frieze || colorId===vermilion && measuredPanel(pos,i,j,k,origin,width,dx>dz)) tag=finish.plaster;
      if (colorId===windowBack) tag=finish.grille;
      if (colorId===vermilion && Math.abs(spread(pos[i+1],pos[j+1],pos[k+1])*unit-1.90)<.06 &&
          behindBeam((pos[i]+pos[j]+pos[k])*unit/3, Math.max(pos[i+1],pos[j+1],pos[k+1])*unit,
                     (pos[i+2]+pos[j+2]+pos[k+2])*unit/3,soffits,.08)) tag=finish.plaster;
    }
    for (let n=t;n<t+3;n++) assign(n,tag);
  }
  if (copies.length) {
    if (data.palaceOwners) {
      const source = data.palaceOwners, owners = new Uint8Array(source.length + copies.length);
      owners.set(source);
      copies.forEach(([v], n) => { owners[source.length + n] = source[v]; });
      data.palaceOwners = owners;
    }
    for (const key of ['pos','nor','color']) {
      const original=data[key], expanded=new original.constructor(original.length+4*copies.length);
      expanded.set(original);
      copies.forEach(([v],n)=>expanded.set(original.subarray(v*4,v*4+4),original.length+n*4));
      data[key]=expanded;
    }
  }
  for (let v=0;v<tags.length;v++) if (tags[v]) data.nor[v*4+3]=tags[v]-1;
  copies.forEach(([,tag],n)=>{ data.nor[(tags.length+n)*4+3]=tag; });
  data.idx=indices;
}
