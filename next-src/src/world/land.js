import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from '../core/core.js';
import { image } from '../core/core.js';
import { STEP, Y } from './terrain.js';
import { AVENUE } from '../core/ledger.js';
import { dress, U } from '../environment/air.js';
import { scene } from '../presentation/scatter.js';
/* 地面と山。道・草・川の場所は data/city.png（2.5m/画素）と data/wide.png（10m/画素）に描いてある。R=道 G=草 B=水（薄いBは河原） */
export let roads; // 人を道に立たせるときに使う（city.png の画素）
const PAINT = `
vec2 w=vW.xz;float X=abs(w.x),d=length(vW-cameraPosition),n1=fbm(w*.045),n2=fbm(w*.7),n3=fbm(mat2(.8,.6,-.6,.8)*w*5.),fine=1.-smoothstep(10.,60.,d),peb=smoothstep(.80,.92,vn(w*17.))*(1.-smoothstep(4.,16.,d));
vec3 sand=mix(vec3(.36,.285,.19),vec3(.47,.385,.265),n1),soil=mix(vec3(.21,.155,.095),vec3(.31,.24,.155),n2),grass=mix(vec3(.085,.125,.03),vec3(.19,.22,.065),n2);float hill=smoothstep(.004,.022,1.-wn.y);
vec3 g=texture2D(uCity,(w+vec2(2560.,1280.))/vec2(5120.,6400.)).rgb,b=texture2D(uWide,(w+vec2(10000.,15000.))/vec2(20000.,30000.)).rgb;
bool city=X<2275.&&w.y<4568.&&w.y>-700.;float edge=(n3-.5)*.3;
if(city){
  C=mix(soil,grass,smoothstep(.62,.80,fbm(w*.03+5.))*.5);if(X<563.&&w.y<690.)C=mix(sand*1.05,soil,smoothstep(.55,.7,n1)*.35);
  C=mix(C,grass,smoothstep(.35,.65,g.g+edge)*.85);C=mix(C,mix(sand*.93,soil,.15+.25*n2),smoothstep(.35,.65,g.r+edge*.6));
  if(X<AV_HALF&&w.y>AV_FROM&&w.y<AV_TO){C=sand*(.86+.26*n2);float tr=0.;for(int i=0;i<4;i++){float c=float(i)*7.-10.5+sin(w.y*.013+float(i)*2.)*2.2;tr+=smoothstep(.34,.06,abs(abs(w.x-c)-.72));}C*=1.-.26*min(tr,1.)*(.4+.6*n1)*(1.-smoothstep(150.,700.,d)*.6);C=mix(C,grass*1.05,smoothstep(27.,36.,X+n2*9.-3.)*.8);
    if(uSun.y>.02&&uFar>0.){float sh=0.;vec2 sd=uSun.xz/uSun.y;for(int i=0;i<2;i++){float h=((i==0?AV_WX:-AV_WX)-w.x)/sd.x;if(h>-1.&&h<9.){float z=w.y+sd.y*h,dz=abs(fract((z-AV_WZ)/AV_WS+.5)-.5)*AV_WS;sh=max(sh,smoothstep(1.15,.6,length(vec2(dz/3.4,(h-4.2)/3.1))+.35*(vn(vec2(z*1.1,h*1.4))-.5)));}}C*=1.-sh*.62*smoothstep(uFar*.7,uFar,d)*(1.-uNight);}} // 影の地図が届かない遠くの並木の影は、柳が等間隔なのを使って式で出す
  C*=mix(1.,.76+.5*n3,fine);C=mix(C,vec3(.26,.23,.19)*(.6+.8*h21(floor(w*17.))),peb*.35);wn=normalize(wn+fine*.2*vec3(vn(w*3.)-vn(w*3.+vec2(.25,0.)),0.,vn(w*3.)-vn(w*3.+vec2(0.,.25))));
}else{
  vec3 field=mix(grass*.95,soil*.95,smoothstep(.30,.70,.55*h21(floor(w/vec2(54.5,21.8)))+.45*fbm(w*.003)));C=mix(field,vec3(.045,.085,.028)*(.6+.9*fbm(w*.02)),hill);C=mix(C,vec3(.50,.36,.34),smoothstep(.62,.72,fbm(w*.006+40.))*hill*.5);
  wn=normalize(wn+hill*vec3(fbm(w*.013)-.47,0.,fbm(w*.013+31.)-.47)*1.7);C=mix(C,sand,smoothstep(.35,.65,b.r+edge*.5));
}
if(uWet>.01&&city){float road=max(smoothstep(.35,.65,g.r+edge*.6),step(X,AV_HALF)*step(AV_FROM,w.y)*step(w.y,AV_TO)),pd=smoothstep(.60,.70,fbm(w*.23+3.)+.12*(n2-.5))*road*uWet; // 雨：土は濡れて暗く、道のくぼみに水たまり
  C*=mix(1.,mix(.78,.58,road),uWet);vec3 v=normalize(cameraPosition-vW);C=mix(C,vec3(.03,.035,.035),pd*.85);
  glow+=pd*(mix(uZen,uHaze,.6)*mix(.15,.7,pow(1.-max(v.y,0.),4.))+uSunC*pow(max(dot(reflect(-v,normalize(vec3((vn(w*2.+uT*.6)-.5)*.06,1.,(vn(w*2.3-uT*.5)-.5)*.06))),uSun),0.),80.)*.4)*(1.-.6*uRain);}
if(uSnowG>.01)C=mix(C,vec3(.80,.82,.86)*(.9+.15*n2),uSnowG*smoothstep(.25,.75,fbm(w*.08+7.)+uSnowG*.6)*(1.-hill*.4)); // 雪：むらに積もる
C=mix(C,vec3(.50,.47,.41)*(.8+.3*n2),smoothstep(.22,.40,b.b+edge*.3)*(1.-hill));float wt=smoothstep(.60,.80,b.b+edge*.15)*step(X,20000.);
if(wt>.01&&!city){vec3 v=normalize(cameraPosition-vW);C=mix(C,vec3(.02,.05,.05),wt);glow=wt*(mix(uZen,uHaze,.6)*mix(.12,.6,pow(1.-max(v.y,0.),4.))+uSunC*pow(max(dot(reflect(-v,normalize(vec3((vn(w*.5+uT*.2)-.5)*.1,1.,(vn(w*.6-uT*.2)-.5)*.1))),uSun),0.),60.)*.6);}
`;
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
    m = dress(new THREE.MeshLambertMaterial(), { paint: PAINT.replace(/AV_\w+/g, (k) => num[k].toFixed(3)) });
  {
    const f = m.onBeforeCompile;
    m.onBeforeCompile = (s) => {
      f(s);
      s.fragmentShader = 'uniform sampler2D uCity,uWide;\n' + s.fragmentShader;
    };
  }
  const [x0, x1, z0, z1] = [-3000, 3000, -1950, 5550]; // この中は50m格子（建物の足もとと一致させる）、外は150m格子
  const grid = (ax, bx, az, bz, st, skip) => {
    const nx = round((bx - ax) / st) + 1,
      nz = round((bz - az) / st) + 1,
      p = new Float32Array(nx * nz * 3),
      ix = [],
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
          ix.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
        }
      }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nx * nz * 2), 2));
    g.setAttribute('aM', new THREE.BufferAttribute(new Float32Array(nx * nz), 1));
    g.setIndex(ix);
    g.computeVertexNormals();
    const t = new THREE.Mesh(g, m);
    t.receiveShadow = true;
    scene.add(t);
  };
  grid(x0, x1, z0, z1, STEP);
  grid(-9900, 9900, -14850, 14850, 150, true);
}
