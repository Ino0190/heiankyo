import { THREE } from '../core/core.js';
import { dress } from '../environment/air.js';
import { base } from '../presentation/materials.js';
import { scene } from '../presentation/scatter.js';
/* 竜尾壇の旗：大極殿の前の竿に掛かる12枚の幡が、風になびく。形・色・置き場所は今の版のまま（data/hata.json。tools/bake.py が書き出す）
   揺れの式は今の版の HEIAN_WIND_FLAG（長さは m に直した）。竿の側へは 11cm までしか動かず、竿を突き抜けない */
export async function load() {
  const L = await (await fetch('data/hata.json')).json(), // [x0, y0, x1, y1, z, r, g, b]
    pos = [],
    uv = [],
    col = [],
    ph = [],
    ix = [],
    NX = 6,
    NY = 12;
  L.forEach(([x0, y0, x1, y1, z, ...c], k) => {
    const o = pos.length / 3;
    for (let j = 0; j <= NY; j++)
      for (let i = 0; i <= NX; i++) {
        pos.push(x0 + ((x1 - x0) * i) / NX, y1 + ((y0 - y1) * j) / NY, z);
        uv.push(i / NX, j / NY); // v＝竿からの下がり
        col.push(...c);
        ph.push(k * 1.37 + (x0 + x1) * 0.065);
        if (i < NX && j < NY) {
          const a = o + j * (NX + 1) + i,
            b = a + NX + 1;
          ix.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
  });
  const g = new THREE.BufferGeometry(),
    f = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n),
    [x0, y0, x1, y1] = L[0],
    W = (x1 - x0).toFixed(3),
    H = (y1 - y0).toFixed(3);
  g.setAttribute('position', f(pos, 3));
  g.setAttribute('normal', f(pos.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.setAttribute('uv', f(uv, 2));
  g.setAttribute('color', f(col, 3));
  g.setAttribute('aM', f(ph.map(() => 0), 1));
  g.setAttribute('iF', f(ph, 1));
  g.setIndex(ix);
  const m = new THREE.Mesh(
    g,
    dress(base({ side: 2 }), {
      head: 'attribute float iF;uniform float uCloud;',
      move: `{float t=uv.y,u=uv.x,w=uT+iF,A=t*t*(1.+.8*uCloud),q=w*2.1-t*4.2+u*2.4,s=sin(q),z=A*${H}*.05*(s+.3*sin(w*3.3+u*5.));
       float lo=-.08;if(z<lo)z=lo-.03*(1.-exp((z-lo)/.03));P.z+=z;P.x+=A*${H}*.07*(.7+.3*sin(w*.7));
       objectNormal=normalize(vec3(-A*${H}*.12*cos(q)/${W},.05*(2.*t*s-t*t*4.2*cos(q)),1.));}`,
      paint: 'wn*=faceDirection;glow=C*uSunC*.08*(1.-.6*uNight);',
    }),
  );
  m.customDepthMaterial = m.material.userData.shadow;
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
}
