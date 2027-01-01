import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from '../core/core.js';
import { image, gunzip } from '../core/core.js';
import { STEP, Y } from './terrain.js';
import { AVENUE, LOD } from '../core/ledger.js';
import { dress, U } from '../environment/air.js';
import { localMaterials } from '../presentation/cc0-textures.js';
import { scene } from '../presentation/scatter.js';
import * as water from './water.js';
/* 地面と山。道・草・川の場所は data/city.png（2.5m/画素）と data/wide.png（10m/画素）に描いてある。R=道 G=草 B=水（薄いBは河原） */
export let roads; // 人を道に立たせるときに使う（city.png の画素）
const PAINT = `
vec2 w=vW.xz;float X=abs(w.x),d=length(vW-cameraPosition),n1=fbm(w*.045),n2=fbm(w*.7),n3=fbm(mat2(.8,.6,-.6,.8)*w*5.),fine=1.-smoothstep(10.,60.,d),peb=smoothstep(.80,.92,vn(w*17.))*(1.-smoothstep(4.,16.,d));
vec3 sand=mix(vec3(.36,.285,.19),vec3(.47,.385,.265),n1),soil=mix(vec3(.21,.155,.095),vec3(.31,.24,.155),n2),grass=mix(vec3(.085,.125,.03),vec3(.19,.22,.065),n2);float hill=smoothstep(.004,.022,1.-wn.y);
vec3 g=texture2D(uCity,(w+vec2(2560.,1280.))/vec2(5120.,6400.)).rgb,b=texture2D(uWide,(w+vec2(10000.,15000.))/vec2(20000.,30000.)).rgb;
vec2 ar=texture2D(uShiki,(w+vec2(2560.,1280.))/vec2(5120.,6400.)).rg; // 敷地の土（.5）と白砂（1）・池の水
bool city=X<2275.&&w.y<4568.&&w.y>-700.;float edge=(n3-.5)*.3;
if(city){
  C=mix(soil,grass,smoothstep(.62,.80,fbm(w*.03+5.))*.5);if(X<563.&&w.y<690.)C=mix(sand*1.05,soil,smoothstep(.55,.7,n1)*.35);
  float yd=smoothstep(.18,.42,ar.r);C=mix(C,vec3(.37,.297,.194)*(.92+.14*n2),yd*.92);C=mix(C,grass,mix(smoothstep(.35,.65,g.g+edge)*.85,smoothstep(.2,1.,g.g+edge*2.)*.2,yd)*(1.-smoothstep(.6,.9,ar.r)));/* 屋敷の中は、草のまだらを薄くして土の色にそろえる（井内さん 2026-12-27「迷彩塗装みたい」） */C=mix(C,vec3(.60,.51,.34)*(.9+.2*n2),smoothstep(.6,.9,ar.r));C=mix(C,mix(sand*.93,soil,.15+.25*n2),smoothstep(.35,.65,g.r+edge*.6));
  if(X<AV_HALF&&w.y>AV_FROM&&w.y<AV_TO){C=sand*(.86+.26*n2);float tr=0.;for(int i=0;i<4;i++){float c=float(i)*7.-10.5+sin(w.y*.013+float(i)*2.)*2.2;tr+=smoothstep(.34,.06,abs(abs(w.x-c)-.72));}C*=1.-.26*min(tr,1.)*(.4+.6*n1)*(1.-smoothstep(150.,700.,d)*.6);C=mix(C,grass*1.05,smoothstep(27.,36.,X+n2*9.-3.)*.8);
    if(uSun.y>.02&&uFar>0.){float sh=0.;vec2 sd=uSun.xz/uSun.y;for(int i=0;i<2;i++){float h=((i==0?AV_WX:-AV_WX)-w.x)/sd.x;if(h>-1.&&h<9.){float z=w.y+sd.y*h,dz=abs(fract((z-AV_WZ)/AV_WS+.5)-.5)*AV_WS;if(z>=AV_WZ-5.)sh=max(sh,smoothstep(1.15,.6,length(vec2(dz/3.4,(h-4.2)/3.1))+.35*(vn(vec2(z*1.1,h*1.4))-.5)));}}C*=1.-sh*.62*smoothstep(uFar*.7,uFar,d)*(1.-uNight);}} // 影の地図が届かない遠くの並木の影は、柳が等間隔なのを使って式で出す
  C*=mix(1.,.76+.5*n3,fine);C=mix(C,vec3(.26,.23,.19)*(.6+.8*h21(floor(w*17.))),peb*.35);wn=normalize(wn+fine*.2*vec3(vn(w*3.)-vn(w*3.+vec2(.25,0.)),0.,vn(w*3.)-vn(w*3.+vec2(0.,.25))));
  ${localMaterials ? `
  float isRoad=max(smoothstep(.35,.65,g.r+edge*.6),step(X,AV_HALF)*step(AV_FROM,w.y)*step(w.y,AV_TO));
  float soilDetail=isRoad*(1.-smoothstep(9.,52.,d));
  if(soilDetail>.001){
    vec2 grainUv=mat2(.894,.447,-.447,.894)*w/3.2;
    float litGrit=texture2D(uCc0Road,grainUv).r-.502;
    C*=mix(1.,(1.+1.42*litGrit)/(.76+.50*n3),soilDetail*.88);
  }` : ''}
}else{
  vec3 field=mix(grass*.95,soil*.95,smoothstep(.30,.70,.55*h21(floor(w/vec2(54.5,21.8)))+.45*fbm(w*.003)));C=mix(field,vec3(.045,.085,.028)*(.6+.9*fbm(w*.02)),hill);C=mix(C,vec3(.50,.36,.34),smoothstep(.62,.72,fbm(w*.006+40.))*hill*.5);
  wn=normalize(wn+hill*vec3(fbm(w*.013)-.47,0.,fbm(w*.013+31.)-.47)*1.7);C=mix(C,sand,smoothstep(.35,.65,b.r+edge*.5));
}
if(uWet>.01&&city){float road=max(smoothstep(.35,.65,g.r+edge*.6),step(X,AV_HALF)*step(AV_FROM,w.y)*step(w.y,AV_TO)),pd=smoothstep(.60,.70,fbm(w*.23+3.)+.12*(n2-.5))*road*uWet; // 雨：土は濡れて暗く、道のくぼみに水たまり
  C*=mix(1.,mix(.78,.58,road),uWet);vec3 v=normalize(cameraPosition-vW);C=mix(C,vec3(.03,.035,.035),pd*.85);
  glow+=pd*(mix(uZen,uHaze,.6)*mix(.15,.7,pow(1.-max(v.y,0.),4.))+uSunC*pow(max(dot(reflect(-v,normalize(vec3((vn(w*2.+uT*.6)-.5)*.06,1.,(vn(w*2.3-uT*.5)-.5)*.06))),uSun),0.),80.)*.4)*(1.-.6*uRain);}
if(uSnowG>.01)C=mix(C,vec3(.80,.82,.86)*(.9+.15*n2),uSnowG*smoothstep(.25,.75,fbm(w*.08+7.)+uSnowG*.6)*(1.-hill*.4)); // 雪：むらに積もる
C=mix(C,vec3(.50,.47,.41)*(.8+.3*n2),smoothstep(.22,.40,b.b+edge*.3)*(1.-hill));float wt=max(smoothstep(.60,.80,(city?g.b:b.b)+edge*.15)*step(X,20000.),city?smoothstep(.38,.62,ar.g):0.);
if(wt>.01){vec3 v=normalize(cameraPosition-vW);C=mix(C,vec3(.02,.05,.05),wt);glow=wt*(mix(uZen,uHaze,.6)*mix(.12,.6,pow(1.-max(v.y,0.),4.))+uSunC*pow(max(dot(reflect(-v,normalize(vec3((vn(w*.5+uT*.2)-.5)*.1,1.,(vn(w*.6-uT*.2)-.5)*.1))),uSun),0.),60.)*.6);}
`;
// 溝の口：近くは地面をくり抜いて、下にある底・石積み・水面を見せる。溝の形が出ていない遠くでは、水の色で塗る。道が渡る所の面（vM=1）は抜かない
const HOLE = `float ditch=0.;if(vM<.5)for(int i=0;i<HOLES;i++){vec4 h=uHole[i];if(vW.x>h.x&&vW.x<h.y&&vW.z>h.z&&vW.z<h.w)ditch=1.;}if(ditch>.5&&length(vW-cameraPosition)<DITCH_NEAR)discard;`;
const HOLE_FAR = `if(ditch>.5){C=vec3(.02,.05,.05);glow=mix(uZen,uHaze,.6)*mix(.12,.6,pow(1.-max(normalize(cameraPosition-vW).y,0.),4.));}`;
export async function load() {
  const tex = async (n, keep) => {
    const im = await image(n);
    if (keep) {
      const c = new OffscreenCanvas(im.width, im.height).getContext('2d', { willReadFrequently: true });
      c.drawImage(im, 0, 0);
      roads = { w: im.width, h: im.height, data: c.getImageData(0, 0, im.width, im.height).data };
    }
    const t = new THREE.Texture(im);
    t.flipY = false;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  const [a, b] = await Promise.all([tex('city.png', true), tex('wide.png')]);
  {
    // 敷地の土・白砂・池の範囲（2m/画素。tools/bake.py の daub）
    const t = new THREE.DataTexture(await gunzip('shikichi.gz'), 2560, 3200, THREE.RGFormat);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    U.uShiki = { value: t };
  }
  U.uCity = { value: a };
  U.uWide = { value: b };
  const num = {
      AV_HALF: AVENUE.half,
      AV_FROM: AVENUE.from,
      AV_TO: AVENUE.to,
      AV_WX: AVENUE.willowX,
      AV_WZ: AVENUE.willowZ,
      AV_WS: AVENUE.willowStep,
    },
    paint = PAINT.replace(/AV_\w+/g, (k) => num[k].toFixed(3)),
    m0 = dress(new THREE.MeshLambertMaterial(), { paint, see: false }),
    cut = dress(new THREE.MeshLambertMaterial(), {
      see: false,
      paint: HOLE.replace('HOLES', water.holes.length).replace('DITCH_NEAR', LOD.ditch.toFixed(1)) + paint + HOLE_FAR,
      fhead: `uniform vec4 uHole[${water.holes.length}];`,
      uni: { uHole: { value: water.holes.map((h) => new THREE.Vector4(...h)) } },
    });
  cut.customProgramCacheKey = () => '溝';
  for (const m of [m0, cut]) {
    const f = m.onBeforeCompile;
    m.onBeforeCompile = (s) => {
      f(s);
      s.fragmentShader = 'uniform sampler2D uCity,uWide,uShiki;\n' + (localMaterials ? 'uniform sampler2D uCc0Road;\n' : '') + s.fragmentShader;
    };
  }
  const [x0, x1, z0, z1] = [-3000, 3000, -1950, 5550]; // この中は50m格子（建物の足もとと一致させる）、外は150m格子
  const grid = (ax, bx, az, bz, st, skip) => {
    const nx = round((bx - ax) / st) + 1,
      nz = round((bz - az) / st) + 1,
      p = new Float32Array(nx * nz * 3),
      ix = [],
      near = [], // 溝の通るマス
      g = new THREE.BufferGeometry();
    for (let r = 0; r < nz; r++)
      for (let c = 0; c < nx; c++) {
        const x = ax + c * st,
          z = az + r * st,
          i = (r * nx + c) * 3;
        let y = Y(x, z);
        if (st === STEP && (!r || r === nz - 1 || !c || c === nx - 1)) {
          const e = !r || r === nz - 1 ? c % 3 : r % 3,
            q = !r || r === nz - 1 ? [st, 0] : [0, st];
          if (e) y = lerp(Y(x - q[0] * e, z - q[1] * e), Y(x + q[0] * (3 - e), z + q[1] * (3 - e)), e / 3);
        }
        p[i] = x;
        p[i + 1] = y;
        p[i + 2] = z;
        if (r < nz - 1 && c < nx - 1 && !(skip && x >= x0 && x < x1 && z >= z0 && z < z1)) {
          const a = r * nx + c;
          (st === STEP && water.touches(x, x + st, z, z + st) ? near : ix).push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
        }
      }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nx * nz * 2), 2));
    g.setAttribute('aM', new THREE.BufferAttribute(new Float32Array(nx * nz), 1));
    g.setIndex([...ix, ...near]);
    g.computeVertexNormals();
    g.addGroup(0, ix.length, 0);
    if (near.length) g.addGroup(ix.length, near.length, 1);
    const t = new THREE.Mesh(g, [m0, cut]);
    t.receiveShadow = true;
    scene.add(t);
  };
  // 道が溝を渡る所：地面と同じ高さ・同じ塗りの面を、溝の幅だけ置く
  {
    const p = [],
      nm = [],
      ix = [];
    for (const [ax, bx, az, bz] of water.covers) {
      const n = Math.ceil((bz - az) / 2.5),
        o = p.length / 3;
      for (let i = 0; i <= n; i++)
        for (const x of [ax, bx]) {
          const z = lerp(az, bz, i / n),
            v = new THREE.Vector3(Y(x - 25, z) - Y(x + 25, z), 50, Y(x, z - 25) - Y(x, z + 25)).normalize();
          p.push(x, Y(x, z), z);
          nm.push(v.x, v.y, v.z);
          if (i < n && x === ax) ix.push(o + i * 2, o + i * 2 + 2, o + i * 2 + 1, o + i * 2 + 1, o + i * 2 + 2, o + i * 2 + 3);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nm, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((p.length / 3) * 2), 2));
    g.setAttribute('aM', new THREE.BufferAttribute(new Float32Array(p.length / 3).fill(1), 1));
    g.setIndex(ix);
    const t = new THREE.Mesh(g, cut);
    t.receiveShadow = true;
    scene.add(t);
  }
  grid(x0, x1, z0, z1, STEP);
  grid(-9900, 9900, -14850, 14850, 150, true);
}
