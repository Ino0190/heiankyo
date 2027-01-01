// Local -Z points toward the nose. The model's origin is on the ground.
const specs = {
  dog: { hip:.40, ankle:.04, front:[.101,-.197], hind:[.095,.220], stride:.30, lift:.064, chest:.49 },
  cat: { hip:.253, ankle:.027, front:[.069,-.167], hind:[.074,.141], stride:.23, lift:.036, chest:.33 },
};
export { specs };

// Each marking blends a pigment into the base coat through an anatomical mask.
export const coatPigments=[
  [],
  [[0,0xece6db]],
  [[1,0x32251c],[0,0xbb9b75]],
  [[1,0x963b14],[0,0xedd1a0]],
  [[1,0x333840],[0,0xaeb1b1]],
  [[2,0xc47131],[3,0x302925]],
  [[4,0x45362b],[0,0xcbbb9d]],
  [[5,0xa8784d]],
  [[2,0xa36334],[3,0x9e5f2c]],
];
const look=(name,base,pattern=0,lower=base,paw=lower)=>({name,base,pattern,lower,paw});
export const petCoats={
  cat:[
    look('黒',0x282726),
    look('キジトラ',0x907256,2,0x80664c),
    look('茶トラ',0xd89148,3,0xb97439,0xddae7a),
    look('サバトラ',0x858a91,4,0x696b71),
    look('白',0xf3efe7),
    look('白黒',0x272624,1,0x3a3733,0xf0eae0),
    look('三毛',0xeae2d3,5,0xd3b59c,0xf0e9dc),
    look('灰',0x666973),
  ],
  dog:[
    look('赤茶',0xb16939,1,0xb0774b,0xe4c6a2),
    look('白',0xece4d6),
    look('黒',0x3a3532),
    look('胡麻',0xaa8862,6,0x927c63,0xbca385),
    look('黒茶',0x332b27,7,0x825a39,0xaf7e53),
    look('白茶',0xede4d5,8,0xd9bc96,0xefe7dc),
  ],
};
function furMasks(cat,x,y,z){
  const smooth=(lo,hi,v)=>{
    const q=Math.min(1,Math.max(0,(v-lo)/(hi-lo)));
    return q*q*(3-2*q);
  };
  const patch=(px,py,pz,rx,ry,rz)=>1-smooth(.70,1.13,Math.hypot((x-px)/rx,(y-py)/ry,(z-pz)/rz)+.075*Math.sin(x*88+z*48));
  const bib=cat
    ? Math.max(smooth(.095,.153,-z)*smooth(-.37,-.29,-y),patch(0,.392,-.317,.042,.041,.033))
    : Math.max(smooth(.085,.16,-z)*smooth(-.48,-.365,-y),patch(0,.572,-.459,.069,.036,.084)*.8);
  const stripes=smooth(-.08,.67,Math.sin(z*61+Math.cos(y*19+x*26)*1.20))*.88;
  const first=cat
    ? Math.max(patch(.087,.36,-.08,.12,.17,.13),patch(-.048,.449,-.235,.083,.087,.10))
    : Math.max(patch(.076,.53,.038,.149,.16,.22),patch(.071,.651,-.31,.112,.111,.122));
  const second=cat
    ? Math.max(patch(-.065,.37,.093,.177,.117,.165),patch(.061,.425,-.251,.075,.082,.10))
    : Math.max(patch(-.072,.437,.202,.155,.13,.15),patch(-.074,.648,-.289,.10,.10,.105));
  const saddle=smooth(.44,.58,y)*(.63+.22*Math.sin(x*81+y*56+z*95)+.15*Math.sin(y*119-z*98));
  const points=Math.max(bib,patch(.070,.651,-.408,.035,.027,.040),patch(-.070,.651,-.408,.035,.027,.040));
  return [bib,stripes,first,second,saddle,points];
}
export function coatShader(T,shader){
  const filters=coatPigments.map((layers,i)=>layers.length
    ? `if (abs(aPetPattern - ${i.toFixed(1)}) < 0.5) {${layers.map(([mask,pigment])=>{
      const rgb=new T.Color(pigment).toArray().map(n=>n.toFixed(6)).join(', ');
      const weight=mask<4?`aPetMask[${mask}]`:`aPetMask2[${mask-4}]`;
      return `petFur = mix(petFur, vec3(${rgb}), ${weight});`;
    }).join('')}}`
    : '').filter(Boolean).join(' else ');
  const code=T.ShaderChunk.color_vertex.replace('vColor.xyz *= instanceColor.xyz;',`
    vec3 petFur = instanceColor.xyz;
    ${filters}
    vColor.xyz *= mix(vec3(1.0), petFur, aCoat);
  `);
  shader.vertexShader='attribute float aCoat, aPetPattern;\nattribute vec4 aPetMask;\nattribute vec2 aPetMask2;\n'+
    shader.vertexShader.replace('#include <color_vertex>',code);
}

export function buildPet(T, kind, pose) {
  const cat=kind==='cat', walking=pose==='walk', resting=pose==='lie';
  const positions=[], colors=[], normals=[], indices=[], coat=[], masks=[], masks2=[];
  const copy=(geo,color,tint)=>{
    const p=geo.getAttribute('position'),n=geo.getAttribute('normal'),c=new T.Color(color);
    const first=positions.length/3;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      positions.push(x,y,z);
      normals.push(n.getX(i),n.getY(i),n.getZ(i));
      const noise=Math.sin(x*87+y*111+z*53)*.038+Math.sin(x*135-z*137)*.028;
      const value=tint?(.96+noise):1;
      const pattern=furMasks(cat,x,y-base,z);
      masks.push(...pattern.slice(0,4));
      masks2.push(...pattern.slice(4));
      coat.push(color===nose||color===0xb49753||color===0x6b4438||color===0x332720 ? 0 : color===inner?.5:1);
      colors.push(c.r*value,c.g*value,c.b*value);
    }
    const idx=geo.index, length=idx?idx.count:p.count;
    for(let i=0;i<length;i++)indices.push(first+(idx?idx.getX(i):i));
    geo.dispose();
  };
  const fur=0xf3e4d2, muzzle=0xdccbb5, shadow=0xbfa891, nose=0x282322, inner=0xc09583;
  const bulb=(x,y,z,sx,sy,sz,color=fur,ax=0)=>{
    const g=new T.SphereGeometry(1,12,9);
    g.scale(sx,sy,sz);g.rotateX(ax);g.translate(x,y,z);
    copy(g,color,color===fur);
  };
  // Continuous barrel, chest and flank. Each profile gives [z, center height, half width, half height].
  function trunk(rows){
    const sections=new T.CatmullRomCurve3(rows.map(([z,y,w])=>new T.Vector3(z,y,w)));
    const heights=new T.CatmullRomCurve3(rows.map(([z,,,h])=>new T.Vector3(z,0,h)));
    const steps=22,sides=16,p=[],f=[];
    for(let i=0;i<=steps;i++){
      const t=i/steps,v=sections.getPoint(t),r=Math.max(.001,heights.getPoint(t).z);
      for(let j=0;j<sides;j++){
        const a=2*Math.PI*j/sides;
        p.push(Math.cos(a)*Math.max(.001,v.z),v.y+Math.sin(a)*r,v.x);
        if(i===steps)continue;
        const a0=i*sides+j,b=i*sides+(j+1)%sides;
        f.push(a0,b,a0+sides,b,b+sides,a0+sides);
      }
    }
    const g=new T.BufferGeometry().setIndex(f);
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.computeVertexNormals();
    copy(g,fur,true);
  }
  function ears(side,x,y,z,w,h,d){
    const points=[
      [x-side*w*.56,y,z-d*.25],[x+side*w*.6,y-.013,z-d*.14],
      [x+side*w*.47,y+h*.88,z+d*.10],[x+side*w*.26,y+h,z+d*.24],
      [x,y+h*.30,z+d*.74],
    ];
    const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(points.flat(),3));
    const f=[0,2,1,0,3,2,0,4,3,3,4,2,2,4,1,1,4,0];
    g.setIndex(side>0?f:f.reverse());g.computeVertexNormals();copy(g,fur,false);
    bulb(x+side*w*.06,y+h*.26,z-d*.26,w*.31,h*.28,d*.10,inner,.2);
  }
  function curve(points,radii,color=fur){
    const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
    const steps=12,sides=8,frames=path.computeFrenetFrames(steps,false);
    const p=[],n=[],f=[];
    for(let i=0;i<=steps;i++){
      const t=i/steps,at=path.getPointAt(t),scale=t*(radii.length-1),j=Math.min(radii.length-2,Math.floor(scale));
      const r=T.MathUtils.lerp(radii[j],radii[j+1],scale-j)*(i===steps?.06:1);
      for(let k=0;k<sides;k++){
        const a=k*2*Math.PI/sides,o=frames.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i],Math.sin(a));
        n.push(o.x,o.y,o.z);p.push(at.x+r*o.x,at.y+r*o.y,at.z+r*o.z);
        if(i===steps)continue;
        const v=i*sides+k,w=i*sides+(k+1)%sides;
        f.push(v,w,v+sides,w,w+sides,v+sides);
      }
    }
    const g=new T.BufferGeometry().setIndex(f);
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('normal',new T.Float32BufferAttribute(n,3));
    copy(g,color,true);
  }
  const base=walking ? 0 : cat ? -.155 : -.305;
  if(cat){
    trunk([[-.248,.339+base,.001,.001],[-.166,.316+base,.083,.092],[-.09,.310+base,.10,.103],
      [.035,.305+base,.105,.10],[.139,.310+base,.113,.108],[.204,.3+base,.079,.08],[.255,.29+base,.002,.004]]);
    bulb(0,.369+base,-.18,.071,.079,.101,fur,-.35);
    bulb(0,.404+base,-.248,.085,.076,.081);
    for(const side of [-1,1]){
      ears(side,side*.052,.446+base,-.232,.066,.074,.056);
      bulb(side*.039,.377+base,-.306,.037,.025,.025,muzzle);
      bulb(side*.048,.416+base,-.309,.017,.011,.011,0xb49753,-.12);
      bulb(side*.048,.416+base,-.318,.0034,.010,.0028,nose);
      if(!walking){
        bulb(side*.052,.075,-.115,.041,.070,.083,fur,-.28);
        bulb(side*.045,.035,-.158,.037,.034,.071,muzzle);
      }
    }
    bulb(0,.386+base,-.332,.016,.010,.010,0x6b4438);
    if(walking)curve([[0,.315,.24],[0,.385,.32],[.015,.49,.37],[.08,.53,.37],[.114,.53,.335]],[.025,.022,.016,.009]);
    else curve([[0,.135,.218],[.11,.049,.184],[.146,.039,.065],[.127,.037,-.072],[.083,.039,-.106]],[.026,.024,.019,.012]);
  }else{
    // The forequarters and brisket are deeper than the waist.
    trunk([[-.338,.492+base,.002,.004],[-.27,.475+base,.111,.11],[-.17,.455+base,.145,.144],
      [-.04,.459+base,.129,.125],[.105,.485+base,.106,.09],[.218,.473+base,.124,.123],
      [.30,.476+base,.096,.096],[.347,.484+base,.001,.002]]);
    bulb(0,.506+base,-.256,.107,.124,.134,muzzle,-.5);
    const h=resting?.585:.623;
    bulb(0,h+base,-.335,.108,.103,.112);
    bulb(0,h-.047+base,-.435,.068,.057,.103,muzzle,-.07);
    bulb(0,h-.046+base,-.522,.041,.025,.022,nose);
    for(const side of [-1,1]){
      ears(side,side*.068,h+.065+base,-.308,.083,.103,.061);
      bulb(side*.073,h+.013+base,-.412,.013,.011,.009,0x332720);
      if(resting)bulb(side*.089,.040,-.32,.044,.039,.134,shadow,.04);
      else{
        bulb(side*.088,.416,-.185,.064,.096,.091,fur,-.13);
        bulb(side*.084,.422,.215,.060,.101,.084,fur,.24);
      }
    }
    if(resting)curve([[0,.12,.307],[.12,.073,.332],[.189,.073,.265],[.212,.072,.166]],[.033,.029,.021,.011]);
    else curve([[0,.518,.29],[.015,.60,.36],[.018,.717,.363],[.03,.757,.276],[.067,.724,.221],[.080,.691,.251]],[.044,.036,.025,.014]);
  }
  const body=new T.BufferGeometry();
  body.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  body.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  body.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  body.setAttribute('aCoat',new T.Float32BufferAttribute(coat,1));
  body.setAttribute('aPetMask',new T.Float32BufferAttribute(masks,4));
  body.setAttribute('aPetMask2',new T.Float32BufferAttribute(masks2,2));
  body.setIndex(indices);
  return body;
}

export function legMeshes(T,kind){
  const dog=kind==='dog';
  const limb=(a,b)=>new T.CylinderGeometry(a,b,1,8);
  return [
    limb(dog?.041:.024,dog?.027:.017),
    limb(dog?.026:.017,dog?.020:.012),
    new T.SphereGeometry(1,9,6).scale(dog?.033:.018,dog?.025:.014,dog?.056:.032).translate(0,0,dog?-.021:-.012),
  ];
}

// Each leg has a stance interval with ground contact and a shorter swing.
export function pawAt(spec,phase,speed,gaitLength){
  const planted=.66;
  if(phase<planted)return [gaitLength*(phase-planted/2),0];
  const t=(phase-planted)/(1-planted);
  const eased=t*t*(3-2*t);
  return [gaitLength*planted*(.5-eased), Math.sin(Math.PI*t)*spec.lift*Math.min(1,speed/.38)];
}
