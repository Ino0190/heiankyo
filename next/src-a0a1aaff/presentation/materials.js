import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from '../core/core.js';
import { PLANT } from '../environment/season.js';
import { dress } from '../environment/air.js';
import { localMaterials, architectureMaterials, roomAndOx, cityDetails, everydayDetails, auditedDetails } from './cc0-textures.js';
import { CANAL_SLOTS } from '../world/water.js';
import { finish } from '../world/architectural-finishes.js';
import { templeFinish, eaveAxes } from '../world/temple-finishes.js';
import { EAVES } from '../core/ledger.js';
import { PROP_FINISH } from './prop-finishes.js';
import { carriageWood, CARRIAGE_REED } from './carriage-finish.js';
import { haulPaint } from './haul-finish.js';
export { PROP_FINISH };

/* 土壁と瓦の近景だけ、CC0の写真から取った明暗と微細な傾きを混ぜる。 */
const PLASTER_GRAIN = architectureMaterials ? `
uniform sampler2D uCc0Wall;
void plasterGrain(inout vec3 color, inout vec3 n, vec2 q, vec3 tangent, float coverage){
 float detail=coverage*(1.-smoothstep(7.,30.,distance(vW,cameraPosition)));
 if(detail<.002)return;
 vec3 grain=texture2D(uCc0Wall,q*.84).rgb-vec3(.502);
 color*=1.+.74*detail*grain.r;
 n=normalize(n+.42*detail*(grain.g*tangent+grain.b*vec3(0.,1.,0.)));
}` : '';
const TILE_GRAIN = architectureMaterials ? `
uniform sampler2D uCc0Clay;
void tileGrain(inout vec3 color, inout vec3 n){
 float detail=1.-smoothstep(8.,36.,distance(vW,cameraPosition));
 if(detail<.002)return;
 vec2 drift=vec2(vn(vW.xz*.93),vn(vW.zx*.79+14.));
 vec2 uv=mat2(.963,.269,-.269,.963)*vW.xz*2.05+1.45*drift;
 vec3 grain=texture2D(uCc0Clay,uv).rgb-vec3(.502);
 color*=1.+.55*detail*grain.r;
 vec3 relief=vec3(grain.g,0.,grain.b);
 n=normalize(n+.32*detail*(relief-n*dot(n,relief)));
}` : '';
const TILE_FINISH = architectureMaterials ? 'tileGrain(C,wn);' : '';
const CITY_FINISH_HEAD = cityDetails ? `
uniform sampler2D uCc0Bark,uCc0Stone;
uniform int uCanalCount;
uniform vec4 uCanalRects[${CANAL_SLOTS}];
// 正は水路の内側。水際の位置と流れの長手を、歩行にも使っている水路データから取る。
vec2 canalEdge(vec2 pos){
  vec2 hit=vec2(-1e5,1.);
  for(int i=0;i<${CANAL_SLOTS};i++){
    if(i>=uCanalCount)break;
    vec4 r=uCanalRects[i];
    vec2 inside=min(pos-r.xz,r.yw-pos);
    float edge=min(inside.x,inside.y);
    if(edge>hit.x)hit=vec2(edge,step(r.y-r.x,r.w-r.z));
  }
  return hit;
}
void stoneSurface(inout vec3 color,inout vec3 n,vec2 q,vec3 axis,float strength){
  float detail=strength*(1.-smoothstep(8.,38.,distance(vW,cameraPosition)));
  if(detail<.002)return;
  vec3 grain=texture2D(uCc0Stone,q*1.21+vec2(.19,.3)).rgb-vec3(.502);
  color*=1.+1.20*detail*grain.r;
  vec3 across=normalize(axis-n*dot(n,axis));
  n=normalize(n+.40*detail*(grain.g*across+grain.b*cross(n,across)));
}
void barkRoof(inout vec3 color,inout vec3 n,vec2 q,vec3 axis){
  float nearRoof=1.-smoothstep(9.,51.,distance(vW,cameraPosition));
  if(nearRoof<.002)return;
  vec2 grainUv=vec2(q.x*.89,q.y*1.68);
  vec3 flakes=texture2D(uCc0Bark,grainUv).rgb-vec3(.502);
  float course=q.y/.079+.11*(vn(vec2(q.x*2.8,q.y*2.))-.5);
  float f=fract(course), aa=max(.003,fwidth(course));
  float visible=1.-smoothstep(.24,.92,aa);
  float lip=1.-smoothstep(.037,.17+aa,f);
  float end=1.-smoothstep(.096,.25+aa,1.-f);
  float sliver=.5+.5*cos(6.28318*(course*4.+vn(q*vec2(6.,1.3))*.26));
  float layer=1.+visible*(.16*lip-.21*end+.12*(sliver-.5)*(1.-smoothstep(.07,.22,aa)));
  float tone=.86+.23*vn(vec2(q.x*2.5,floor(course)*.36));
  color*=mix(1.,layer*tone*(1.+.82*flakes.r),nearRoof);
  vec3 slope=cross(n,axis);
  n=normalize(n+(slope*(.11*(end-lip)*visible+flakes.b*.21)+axis*flakes.g*.14)*nearRoof);
}
void canalSurface(inout vec3 color,inout vec3 n,inout vec3 reflected){
  float nearWater=1.-smoothstep(25.,118.,distance(vW,cameraPosition));
  if(nearWater<.002)return;
  vec2 channel=canalEdge(vW.xz);
  if(channel.x<-.36)return;
  vec2 flow=mix(vW.zx,vW.xz,channel.y);
  float time=uT*(.73+.25*uRain);
  vec2 current=flow-vec2(0.,time*.29);
  vec2 drift=vec2(vn(current*vec2(1.3,.67)),vn(current*vec2(.68,1.21)+vec2(3.1,7.)));
  float ripA=2.*vn(current*vec2(1.7,4.4)+drift*1.16)-1.;
  float ripB=2.*vn(current*vec2(3.,8.1)+vec2(4.3,8.8))-1.;
  float ripple=.73*ripA+.27*ripB;
  float across=2.*vn(current*vec2(3.3,1.9)+drift*.8)-1.;
  vec3 flowing=normalize(vec3(.066*across,1.,.108*ripple));
  if(channel.y<.5)flowing=flowing.zyx;
  vec3 v=normalize(cameraPosition-vW);
  float deep=smoothstep(.13,1.51,channel.x+.11*vn(flow*vec2(1.7,2.3)));
  vec3 floorTone=vec3(.143,.122,.081)*(.80+.26*vn(flow*vec2(7.8,4.1)));
  vec3 waterTone=mix(floorTone,vec3(.029,.058,.052),deep);
  float grazing=pow(1.-clamp(dot(v,flowing),0.,1.),3.4);
  float reflection=mix(.07,.46,grazing);
  vec3 skyReflection=mix(uZen,uHaze,.48)*reflection*mix(.74,1.,deep);
  float glare=pow(max(dot(reflect(-v,flowing),uSun),0.),88.)*.28*(1.-.72*uCloud);
  float strips=(.5+.5*ripple)*smoothstep(.48,.83,vn(flow*vec2(.61,.98)));
  vec3 glints=(skyReflection+uSunC*glare)*(1.+strips*.18);
  float bankTransition=smoothstep(-.35,.10,channel.x);
  float t=nearWater*bankTransition;
  color=mix(color,waterTone,t);
  reflected=mix(reflected,glints,t);
  n=normalize(mix(n,flowing,t));
}
` : '';

// 木の繊維方向を q.x にそろえる。屋外の木と小物で同じローカル画像を使う。
const TIMBER_HEAD = everydayDetails ? `
float timberGrain(vec2 q,float strength){
  float nearWood=1.-smoothstep(5.,26.,distance(cameraPosition,vW));
  if(nearWood<.002)return 1.;
  vec2 phase=vec2(.33*vn(q*.71),.22*vn(q*.68+9.1));
  float grain=texture2D(uCc0Wood,q+phase).r-.502;
  return 1.+strength*nearWood*grain;
}
` : '';
const PLAIN_TIMBER_HEAD = everydayDetails ? `
bool plainTimber(inout vec3 color,vec3 raw,vec3 n,vec2 q){
  bool bridge=distance(raw,vec3(78.,59.,44.)/255.)<.012
     ||distance(raw,vec3(122.,96.,72.)/255.)<.012
     ||distance(raw,vec3(147.,116.,88.)/255.)<.012;
  bool timber=distance(raw,vec3(107.,75.,53.)/255.)<.014;
  bool painted=distance(raw,vec3(166.,64.,50.)/255.)<.013;
  if(!bridge&&!timber&&!painted)return false;
  bool upright=abs(n.y)<.67&&vH<3.02;
  vec2 uv=bridge ? vec2(vW.z*.58,vW.x*2.56+vW.y*.6)
    : upright ? vec2(vW.y*.64,q.x*2.31) : vec2(q.x*.68,vW.y*2.64+vW.z*.6);
  color*=timberGrain(uv,painted ? .63 : 1.29);
  float nearTimber=1.-smoothstep(5.,21.,distance(cameraPosition,vW));
  float baseShade=upright&&!bridge ? (1.-smoothstep(.06,.65,vH)) : 0.;
  color*=1.-.16*nearTimber*baseShade;
  return true;
}
` : '';

const WEATHERED_WOOD = auditedDetails ? `
void weatheredWood(inout vec3 color,inout vec3 normal,vec2 q,vec3 along,float strength){
  float amount=strength*(1.-smoothstep(9.,37.,distance(vW,cameraPosition)));
  if(amount<.002)return;
  vec2 warp=vec2(vn(q*.94),vn(q*.74+14.));
  vec3 grain=texture2D(uCc0Wood,q+warp*.28).rgb-vec3(.502);
  float fibers=vn(vec2(q.x*.46,q.y*8.1+1.8*vn(q*vec2(.39,1.7))))-.5;
  float bands=vn(vec2(q.x*.20,q.y*2.6))-.5;
  float tone=clamp(1.+1.90*grain.r+1.04*fibers+.60*bands,.43,1.62);
  color*=mix(1.,tone,amount);
  // 暗い材でも、木の繊維に沿った擦れが明暗の中に残る。
  float worn=smoothstep(.02,.33,grain.r+.75*fibers+.42*bands)*amount;
  color+=worn*vec3(.025,.017,.010);
  vec3 axis=along-normal*dot(normal,along);
  float len=length(axis);
  if(len>.05){
    axis/=len;
    vec3 across=cross(normal,axis);
    normal=normalize(normal+amount*(.26*grain.g*axis+(.61*grain.b+.36*fibers)*across));
  }
}
` : '';

const AUDITED_ARCHITECTURE = auditedDetails ? `
uniform sampler2D uCc0Road;
bool paletteIs(vec3 raw,vec3 bytes){
  return all(lessThan(abs(raw*255.-bytes),vec3(.5)));
}
void auditedArchitecture(inout vec3 color,inout vec3 n,vec3 raw,vec2 q,vec3 axis){
  float close=1.-smoothstep(11.,48.,distance(vW,cameraPosition));
  if(close<.002)return;
  bool post=paletteIs(raw,vec3(61.,51.,43.));
  bool joinery=paletteIs(raw,vec3(133.,97.,70.))||paletteIs(raw,vec3(103.,74.,54.))||
    paletteIs(raw,vec3(147.,109.,78.))||paletteIs(raw,vec3(80.,57.,43.))||paletteIs(raw,vec3(81.,59.,44.));
  if(post||joinery){
    vec3 along=post?vec3(0.,1.,0.):axis;
    vec2 grain=post?vec2(vW.y*.63,q.x*2.15):vec2(q.x*.59,vW.y*2.02);
    if(!post&&abs(n.y)>.66){grain=vec2(vW.z*.59,vW.x*2.02);along=vec3(0.,0.,1.);}
    weatheredWood(color,n,grain,along,post ? 1. : .83);
    if(post)color*=1.-.23*close*(1.-smoothstep(.05,.77,vH));
  }else if(paletteIs(raw,vec3(52.,56.,59.))){
    float along=(abs(n.x)>abs(n.z)?vW.z:vW.x)/.34;
    float cell=floor(along);
    float joint=(1.-smoothstep(.045,.22,abs(fract(along+.5)-.5)))*
      (1.-smoothstep(.13,.55,fwidth(along)));
    vec2 drift=vec2(vW.x+vW.z,vW.y);
    vec3 speck=texture2D(uCc0Clay,drift*2.21).rgb-.502;
    color*=1.+close*(1.04*speck.r-.35*joint+.34*(h21(vec2(cell,31.))-.5));
  }else if(paletteIs(raw,vec3(155.,138.,107.))||paletteIs(raw,vec3(153.,138.,115.))){
    vec2 groundUv=abs(n.y)>.67?vW.xz:vec2(q.x,vW.y);
    vec3 soil=texture2D(uCc0Road,groundUv*1.18).rgb-.502;
    float wash=vn(groundUv*.62)-.5;
    color*=1.+close*(1.56*soil.r+.52*wash-.23*(1.-smoothstep(.015,.46,vH)));
    vec3 edge=normalize(cross(n,axis));
    n=normalize(n+.35*close*(soil.g*axis+soil.b*edge));
  }else if(paletteIs(raw,vec3(161.,153.,135.))||paletteIs(raw,vec3(163.,156.,141.))){
    stoneSurface(color,n,q,axis,1.53);
    color*=1.-.22*close*(1.-smoothstep(.05,.46,vH));
  }else{
    // 用途を判別できない無地面には色の小さなむらを与える。
    vec2 plane=abs(n.y)>.67?vW.xz:vec2(q.x,vW.y);
    color*=1.+close*(.17*(vn(plane*1.18)-.5)+.13*(vn(plane*6.73)-.5));
  }
}
` : '';

const AUDITED_PROPS = auditedDetails ? `
  }else if(tag<6.5){
    float a=atan(point.z,point.x+1e-5)*1.909859;
    float edge=fract(a+.5)-.5;
    float seam=1.-smoothstep(.036,.15,abs(edge));
    float side=1.-smoothstep(.65,.92,abs(wn.y));
    float ring=.70*(1.-smoothstep(.027,.09,abs(point.y+.28)))+
       .48*(1.-smoothstep(.024,.08,abs(point.y-.30)));
    float detail=side*(1.-smoothstep(.16,.65,fwidth(a)));
    vec2 wood=vec2(point.y*.91,point.x*1.51+point.z*1.16);
    weatheredWood(C,wn,wood,vec3(0.,1.,0.),.86);
    C*=1.+close*(detail*(.35*(h21(vec2(floor(a+.5),3.))-.5)-.42*seam)-.40*side*ring);
    C+=vec3(.044,.030,.017)*close*side*ring;
    wn=normalize(wn+.34*detail*close*seam*sign(edge)*cross(wn,vec3(0.,1.,0.)));
  }else if(tag<7.5){
    float radius=length(point.xz), radial=radius*17.;
    float rays=atan(point.z,point.x+1e-5)*6.047888;
    float a=fract(radial), b=fract(rays), parity=mod(floor(radial)+floor(rays),2.);
    float weave=mix(sin(a*3.141593),sin(b*3.141593),parity);
    float detail=(1.-smoothstep(.23,.74,max(fwidth(radial),fwidth(rays))))*smoothstep(.055,.22,radius);
    C*=1.+close*(detail*(.79*weave-.49)+.23*(vn(point.xz*11.)-.5));
    C+=vec3(.085,.062,.030)*close*detail*smoothstep(.69,.98,weave);
  }else if(tag<8.5){
    vec3 grain=texture2D(uCc0Stone,p*2.33).rgb-.502;
    float rope=(.61+.18*sin(point.y*56.+point.z*37.))*
      (1.-smoothstep(.049,.13,abs(abs(point.x)-.42)));
    C*=1.+close*(1.62*grain.r+.56*(vn(p*11.)-.5));
    C=mix(C,vec3(.16,.104,.051),close*rope*.69);
    wn=normalize(wn+.38*close*vec3(grain.g,0.,grain.b));
  }else if(tag<9.5){
    float plank=(point.x+.5)*7., edge=fract(plank+.5)-.5;
    float seam=1.-smoothstep(.025,.14,abs(edge));
    float detail=1.-smoothstep(.16,.58,fwidth(plank));
    vec2 wood=vec2(point.z*1.54,point.x*3.51+point.y*.71);
    weatheredWood(C,wn,wood,vec3(0.,0.,1.),.93);
    C*=1.+close*detail*(.46*(h21(vec2(floor(plank+.5),19.))-.5)-.57*seam);
    wn=normalize(wn+.43*close*detail*seam*sign(edge)*cross(wn,vec3(0.,0.,1.)));
  }else if(tag<10.5){
    float r=length(point.yz);
    float wear=smoothstep(.73,.93,r);
    float hub=1.-smoothstep(.19,.25,r);
    float spokes=abs(cos(atan(point.z,point.y+1e-5)*4.));
    float face=smoothstep(.57,.86,abs(wn.y)<.93?abs(point.x):0.);
    weatheredWood(C,wn,vec2(point.z*1.04,point.y*2.10),vec3(0.,0.,1.),.81);
    C*=1.+close*(.41*wear+.26*hub-.28*smoothstep(.35,.89,spokes)*face);
    C+=close*vec3(.052,.036,.020)*wear;
  }else if(tag<11.5){
    C*=1.+close*(.19*(vn(p*3.77)-.5)+.13*(vn(p*17.2)-.5));
  }else if(tag<12.5){
    vec3 oxide=texture2D(uCc0Clay,p*3.15).rgb-.502;
    C*=1.+close*(.82*oxide.r+.24*(vn(p*14.)-.5));
  }else if(tag<13.5){
    vec2 thread=p*27.;
    float detail=1.-smoothstep(.23,.74,max(fwidth(thread.x),fwidth(thread.y)));
    C*=1.+close*(.31*(vn(p*9.7)-.5)+.14*detail*cos(6.283185*thread.x)*cos(6.283185*thread.y));
  }else{
    vec2 roof=vec2(p.x*.81,point.y*8.+point.z*1.7);
    vec3 bark=texture2D(uCc0Bark,roof).rgb-.502;
    float course=point.y*13., f=fract(course);
    float lip=(1.-smoothstep(.045,.22,f))*(1.-smoothstep(.18,.63,fwidth(course)));
    C*=1.+close*(1.63*bark.r-.35*lip+.29*(vn(roof*.72)-.5));
    wn=normalize(wn+.38*close*vec3(bark.g,0.,bark.b));
  }
` : '  }\n';

const propPaint = (instanced) => everydayDetails ? `
float tag=${instanced ? 'vPropFinish' : 'vM'};
if(tag>.5){
 float close=1.-smoothstep(3.,17.,distance(vW,cameraPosition));
 if(close>.002){
  vec3 point=vL;
  vec2 p=abs(wn.y)>.71?point.xz:vec2(point.x+point.z,point.y);
  if(tag<1.5){
    vec2 uv=abs(wn.y)>.71?vec2(point.z*.75,point.x*2.6):vec2(point.y*.78,p.x*2.88);
    ${auditedDetails ? 'weatheredWood(C,wn,uv,abs(wn.y)>.71?vec3(0.,0.,1.):vec3(0.,1.,0.),.78);' : 'C*=timberGrain(uv,1.33);'}
    C*=1.-.17*close*(1.-smoothstep(.025,.38,point.y))*step(abs(wn.y),.72);
  }else if(tag<2.5){
    float u=(atan(point.z,point.x)+3.14159265)*5.092958, v=point.y*38.;
    vec2 f=fract(vec2(u,v));
    float nearRibs=(1.-smoothstep(.23,.77,max(fwidth(u),fwidth(v))))*close;
    float over=mod(floor(u)+floor(v),2.);
    float rib=mix(sin(3.14159265*f.x),sin(3.14159265*f.y),over);
    float tone=vn(vec2(u*.52,v*.43))-.5;
    C*=1.+.19*tone*close+nearRibs*(.58*rib-.37);
  }else if(tag<3.5){
    vec3 marks=texture2D(uCc0Clay,p*1.25).rgb-vec3(.502);
    float y=point.y*56.;
    float show=(1.-smoothstep(.18,.77,fwidth(y)))*step(abs(wn.y),.7);
    ${auditedDetails ? `
    float fire=vn(p*2.1)-.5;
    C*=1.+close*(1.18*marks.r+.42*fire+.17*show*cos(6.2831853*y));
    C+=vec3(.042,.023,.009)*close*smoothstep(.11,.45,fire);
    wn=normalize(wn+.26*close*vec3(marks.g,0.,marks.b));
    ` : 'C*=1.+close*(.67*marks.r+.11*show*cos(6.2831853*y));'}
  }else if(tag<4.5){
    vec3 rock=texture2D(uCc0Stone,p*1.36).rgb-vec3(.502);
    C*=1.+${auditedDetails ? '1.63' : '1.40'}*close*rock.r;
    wn=normalize(wn+${auditedDetails ? '.41' : '.25'}*close*vec3(rock.g,0.,rock.b));
  }${auditedDetails ? 'else if(tag<5.5){' : 'else{'}
    float grains=texture2D(uCc0Road,p*1.8).r-.502;
    C*=1.+1.11*close*grains;
${AUDITED_PROPS}
 }
}
` : '';

export function propMaterial(options, instanced = false) {
  return dress(base(options), {
    head: instanced ? 'attribute float iPropFinish;varying float vPropFinish;' : '',
    move: instanced ? 'vPropFinish=iPropFinish;' : '',
    fhead: (instanced ? 'varying float vPropFinish;' : '') +
      (everydayDetails ? 'uniform sampler2D uCc0Wood,uCc0Clay,uCc0Stone,uCc0Road;' + TIMBER_HEAD : '') +
      (auditedDetails ? 'uniform sampler2D uCc0Bark;' + WEATHERED_WOOD : ''),
    paint: propPaint(instanced),
  });
}

const BOARD_FINISH = `
float plankEdge(float i,float seed){
  return i+.37*(h21(vec2(i,seed))-.5);
}
// The two edges stay fixed along a whole board. Their different offsets make the widths uneven.
vec3 plankSection(float x,float width,float seed){
  float q=x/width,i=floor(q);
  float a=plankEdge(i,seed),b=plankEdge(i+1.,seed);
  if(q<a){b=a;i-=1.;a=plankEdge(i,seed);}
  else if(q>=b){a=b;i+=1.;b=plankEdge(i+1.,seed);}
  return vec3(i,(q-a)*width,(b-a)*width);
}
void standingBoards(inout vec3 c,vec2 q,float width,float seed,float strength){
  float k=1.-smoothstep(.20,.78,fwidth(q.x)/width);
  if(k<.002)return;
  vec3 p=plankSection(q.x,width,seed);
  vec2 id=vec2(p.x,seed);
  float tone=h21(id+vec2(9.,3.))-.5,warm=h21(id+vec2(21.,5.))-.5;
  float turn=h21(id+vec2(3.,31.))-.5;
  float y=q.y*(.72+.30*h21(id+16.))+h21(id+43.)*21.;
  float x=p.y*(.72+.6*h21(id+23.))+turn*.085*q.y+h21(id+7.)*15.;
  float bends=.11*vn(vec2(x*5.1,y*.98));
  float grain=vn(vec2((x+bends)*43.,y*1.25))-.5;
  float lines=vn(vec2((x+bends)*14.,y*.75))-.5;
  float edge=min(p.y,p.z-p.y),aa=max(.001,fwidth(q.x)*.62);
  float seam=1.-smoothstep(.006-aa,.016+aa,edge);
  float wear=1.+k*strength*(.22*tone+.15*grain+.12*lines-.32*seam);
  c*=wear*(1.+vec3(.09,.013,-.09)*warm*k*strength);
  ${everydayDetails?'c*=timberGrain(vec2(y*.81,x*2.95),.95*k*strength);':''}
}
`;
const CLAY_FINISH = `
void firedClay(inout vec3 c,vec2 tile,float detail){
  float firing=h21(tile+vec2(17.,51.))-.5;
  float tint=h21(tile+vec2(30.,9.))-.5;
  c*=(1.+.21*firing*detail)*(1.+vec3(.104,.015,-.106)*tint*detail);
}
`;

const templeAxis = `
vec3 eaveAxis(float i) {
  ${eaveAxes.slice(0,-1).map(([x,z],k)=>`if(i<${k+.5})return vec3(${x.toFixed(5)},0.,${z.toFixed(5)});`).join(' ')}
  return vec3(${eaveAxes.at(-1)[0].toFixed(5)},0.,${eaveAxes.at(-1)[1].toFixed(5)});
}
`;

/* 素材：物の種類ごとに1つ。光・霞・かがり火は dress() が全部に同じように着せる */
// 瓦の列・垂木・板目・土壁の染みは、形ではなくここで描く。遠くなると自動で平均の色に溶ける
export const SURFACE = `
vec2 Q=abs(wn.y)>.97?vW.xz:vec2(abs(wn.x)>abs(wn.z)?vW.z:vW.x,vH/max(.25,length(wn.xz))); // 都の建物は東西南北にそろっているので、位置から模様の向きが決まる
float M=vM;vec3 ax=abs(wn.x)>abs(wn.z)?vec3(0.,0.,1.):vec3(1.,0.,0.);if(M>12.5&&M<14.5){ax=M<13.5?vec3(1.,0.,0.):vec3(0.,0.,1.);Q.x=dot(vW,ax);M=1.;} // 隅のねじれた面は、列の向きを焼き込みの番号で決める
if(M>${templeFinish.tile-.5} && M<${templeFinish.tile+3.5}){
  ax=eaveAxis(M-${templeFinish.tile}.);
  Q=vec2(dot(vW,ax),vW.y/max(.24,length(wn.xz)));
  M=1.;
}
${everydayDetails ? 'vec3 rawColor=C;' : ''}
C=pow(C,vec3(2.2)); // タイルの色は画面の色（sRGB）で入っている
float px=max(fwidth(Q.x),1e-5),py=max(fwidth(Q.y),1e-5);float g1=fbm(vW.xz*.9+vW.y*.7);
if(M>.5&&M<1.5){
if(wn.y<-.2){float k=1.-smoothstep(.25,.8,px/.30);C=vec3(.20,.085,.05)*mix(.6,.30+.7*step(.42,fract(Q.x/.30)),k);} // 裏＝垂木と野地板
else{float u=Q.x/.30,a=fract(u)-.5,q=a/.29,m=abs(q),k=1.-smoothstep(.12,.42,px/.30),up=1.-smoothstep(.94,1.02,m); // 丸瓦の列と、その間の平瓦の谷
float lean=mix((abs(a)-.5)*-2.2*sign(a)*-1.,q*1.25,up),foot=mix(.42+.45*smoothstep(1.,1.55,m),.98-.40*q*q*q*q,up);
float ky=1.-smoothstep(.06,.22,py/.36),col=floor(u);
float overlap=.075*(h21(vec2(col,6.))-.5);
float course=Q.y/.36+overlap,halfCourse=Q.y/.18-.12*mod(col,2.);
float jr=fract(course),jf=fract(halfCourse),row=mix(.72+.28*smoothstep(0.,.35,jf),.78+.22*smoothstep(0.,.05,min(jr,1.-jr)),up);
C*=mix(.74,foot,k)*mix(.95,row,k*ky);
firedClay(C,vec2(col,floor(mix(halfCourse,course,up))),k*ky);
C*=.78+.5*g1;C=mix(C,vec3(.10,.12,.06),smoothstep(.55,.8,fbm(vW.xz*.35+3.))*.35);
wn=normalize(wn+ax*lean*k);${TILE_FINISH}}}
else if(M<2.5&&M>1.5&&wn.y<-.30){ // 檜皮の裏の野地板。柱から張り出す垂木は joinery.js の立体。
 C=vec3(.163,.092,.055)*(.88+.21*vn(vW.xz*2.6)); }
else if(M<2.5&&M>1.5){
 C*=.72+.55*g1;
 ${cityDetails
   ? 'barkRoof(C,wn,vec2(Q.x,vW.y),ax);'
   : 'float k=1.-smoothstep(.3,1.,py/.12);C*=mix(1.,.82+.3*fract(Q.y/.12),k);'}
}
else if(M<3.5&&M>2.5){
 float acrossPlane=floor((abs(wn.x)>abs(wn.z)?vW.x:vW.z)/3.0);
 C*=.88+.24*g1;
 standingBoards(C,vec2(Q.x,vW.y+vW.z*.19+vW.x*.17),.42,acrossPlane,.87);
}
else if(M<4.5&&M>3.5){
 float u=Q.x/.42,k=1.-smoothstep(.25,.8,px/.42);
 C*=mix(.55,step(.45,fract(u))*.75+.22,k);
 ${everydayDetails ? 'C*=timberGrain(vec2(Q.y*.63,Q.x*2.53),.72);' : ''}
}
else if(M<5.5&&M>4.5){C*=.80+.36*fbm(vW.xz*.6+vW.y*vec2(1.7,.9));C*=mix(.62,1.,smoothstep(-.2,1.5,vH));${architectureMaterials ? 'if(abs(wn.y)<.5)plasterGrain(C,wn,Q,ax,1.);' : ''}}
else if(M<6.5&&M>5.5){
 bool level=abs(wn.y)>.82;
 float plane=level?vW.y:(abs(wn.x)>abs(wn.z)?vW.x:vW.z);
 vec2 q=level?vW.xz:vec2(Q.x,vW.y);
 standingBoards(C,q,.26,floor(plane/3.0),1.);
}
else if(M<7.5&&M>6.5){
 vec2 q=Q/vec2(1.1,.5);
 q.x+=.5*mod(floor(q.y),2.);
 float k=1.-smoothstep(.2,.7,px);
 vec2 e=fract(q);
 C*=mix(.9,(.74+.4*h21(floor(q)))*smoothstep(0.,.06,e.x)*smoothstep(0.,.1,e.y)*.9+.1,k)*(.8+.4*g1);
 ${everydayDetails ? 'stoneSurface(C,wn,Q,ax,.74);' : ''}
}
else if(M>7.5&&M<8.5){float n=vn(vW.xz*1.7+uT*.3)+vn(vW.xz*3.1-uT*.4);vec3 v=normalize(cameraPosition-vW);wn=normalize(vec3((n-1.)*.10,1.,(vn(vW.zx*2.3+uT*.35)-.5)*.14));C=vec3(.018,.04,.038);glow=mix(uZen,uHaze,.55)*mix(.10,.62,pow(1.-max(v.y,0.),4.))+uSunC*pow(max(dot(reflect(-v,wn),uSun),0.),90.)*.8;
${cityDetails ? 'canalSurface(C,wn,glow);' : ''}}
else if(abs(M-${finish.boardsX}.)<.5 || abs(M-${finish.boardsZ}.)<.5 || abs(M-${finish.edge}.)<.5){ // 使い込んだ床板。q.x が繊維方向、q.y が板幅。
 vec2 q=abs(M-${finish.edge}.)<.5 ? Q : (abs(M-${finish.boardsX}.)<.5 ? vW.xz : vW.zx);
 float row=floor(q.y/.265), along=q.x+2.7*h21(vec2(row,3.)), board=floor(along/4.65);
 vec2 period=vec2(4.65,.265), joint=(.5-abs(fract(vec2(along,q.y)/period)-.5))*period;
 vec2 blur=clamp(fwidth(q)*.60,vec2(.001),vec2(.24,.09));
 vec2 seam=1.-smoothstep(vec2(.005)-blur,vec2(.005)+blur,joint);
 seam*=1.-smoothstep(vec2(.10,.045),vec2(.35,.15),fwidth(q));
 float pick=mix(h21(vec2(board,row)),.5,smoothstep(.065,.22,fwidth(q.y)));
 float detail=1.-smoothstep(.009,.032,fwidth(q.y));
 float grain=detail>.001 ? vn(vec2(q.x*.85,q.y*39.+2.4*vn(q*vec2(.55,3.)))) : .5;
 C=vec3(.155,.081,.048)*(.84+.29*pick+.11*detail*(2.*grain-1.))*(1.-.38*max(seam.x,seam.y));
 ${localMaterials ? `
 float woodDetail=1.-smoothstep(4.,34.,length(vW-cameraPosition));
 if(woodDetail>.001){
   vec2 grainUv=vec2(q.x*.52+pick*3.71, q.y*.95+pick*.31);
   float photoGrain=texture2D(uCc0Wood,grainUv).r-.502;
   C*=1.+1.50*photoGrain*woodDetail;
 }` : ''}
}
else if(abs(M-${finish.paving}.)<.5){ // 官衙の石敷き。薄い目地と、石ごとのごく小さな色差。
 vec2 size=vec2(.89,.56); float course=floor(vW.z/size.y);
 vec2 q=vW.xz/size+vec2(mod(course,2.)*.5,0.);
 vec2 e=(.5-abs(fract(q)-.5))*size, aa=clamp(fwidth(vW.xz)*.55,.001,.12);
 vec2 joint=(1.-smoothstep(vec2(.009)-aa,vec2(.009)+aa,e))*(1.-smoothstep(.08,.27,fwidth(vW.xz)));
 float slab=h21(floor(q)), grit=vn(vW.xz*16.)-.5;
 C*=vec3(.96,.99,1.035)*(.86+.18*slab+.15*grit*(1.-smoothstep(.018,.10,max(px,py))))*(1.-.39*max(joint.x,joint.y));
 ${cityDetails ? 'stoneSurface(C,wn,vW.xz,vec3(1.,0.,0.),.69);' : ''}
}
else if(abs(M-${finish.plaster}.)<.5){ // 朱の組物の奥へ引いた、温かい白の壁。
 C=vec3(.84,.785,.676)*(.94+.11*vn(Q*1.3));
 ${architectureMaterials ? 'plasterGrain(C,wn,Q,ax,.68);' : ''}
}
else if(abs(M-${finish.grille}.)<.5){ // 連子の奥の横桟。縦桟は焼成済みの立体にある。
 float course=vW.y/.30, d=abs(fract(course+.5)-.5)*.30, aa=clamp(fwidth(vW.y)*.55,.001,.06);
 float bar=(1.-smoothstep(.020-aa,.020+aa,d))*(1.-smoothstep(.08,.22,fwidth(vW.y)));
 C=mix(vec3(.19,.153,.113),vec3(.54,.255,.129),bar)*(.94+.12*vn(Q*3.));
}
else if(M>${templeFinish.soffit-.5}&&M<${templeFinish.soffit+3.5}){
  vec3 axis=eaveAxis(M-${templeFinish.soffit}.);
  vec2 q=vec2(dot(vW,axis),dot(vW,axis.zyx*vec3(-1.,0.,1.)));
  float t=q.x/.39,a=abs(fract(t+.5)-.5),blur=fwidth(t);
  float showRafters=1.-smoothstep(28.,72.,length(vW-cameraPosition));
  float rafter=mix(.27,(1.-smoothstep(.10,.24,a))*(1.-smoothstep(.17,.6,blur)),showRafters);
  C=mix(vec3(.092,.048,.024),vec3(.19,.096,.047),rafter)*(.87+.24*vn(q*2.4));
  ${auditedDetails?'weatheredWood(C,wn,q.yx*vec2(.72,2.8),cross(vec3(0.,1.,0.),axis),.93);':''}
}
else if(abs(M-${templeFinish.ridge}.)<.5){
  float u=(Q.x+vW.y*.71)/.38, edge=abs(fract(u+.5)-.5);
  float seam=(1.-smoothstep(.026,.12,edge))*(1.-smoothstep(.18,.53,fwidth(u)));
  C*= (.89+.25*g1+.11*vn(vW.xz*4.))*(1.-.32*seam);
  ${TILE_FINISH}
}
else if(abs(M-${templeFinish.grille}.)<.5){
  float q=vW.x/.16, a=abs(fract(q+.5)-.5);
  float slat=(1.-smoothstep(.135,.235,a))*(1.-smoothstep(.19,.62,fwidth(q)));
  float crossbar=1.-smoothstep(.021,.052,abs(fract(vW.y/.57+.5)-.5)*.57);
  float panel=max(slat,crossbar);
  C=mix(C*.22,C*2.32,panel)*(.91+.19*vn(vec2(vW.x*15.,vW.y*.83)));
  ${auditedDetails?'weatheredWood(C,wn,vec2(vW.y*.71,vW.x*2.6),vec3(0.,1.,0.),.62);':''}
}
else if(abs(M-${templeFinish.post}.)<.5||abs(M-${templeFinish.beam}.)<.5||abs(M-${templeFinish.door}.)<.5){
  bool panel=abs(M-${templeFinish.door}.)<.5,upright=panel||abs(M-${templeFinish.post}.)<.5;
  vec2 q=abs(wn.y)>.89 ? vW.xz : vec2(Q.x,vW.y);
  vec2 grain=upright?q.yx:q;
  float plane=abs(wn.x)>abs(wn.z)?vW.x:vW.z;
  if(panel)standingBoards(C,q,.29,floor(plane/3.)+11.,1.);
  C*=.88+.22*vn(grain*vec2(1.15,9.4));
  if(upright)C*=mix(.71,1.,smoothstep(.08,1.09,vH));
  ${auditedDetails?'weatheredWood(C,wn,grain*vec2(.67,2.6),upright?vec3(0.,1.,0.):ax,1.);':''}
}
else if(abs(M-${templeFinish.earth}.)<.5){
  vec2 q=abs(wn.y)>.75?vW.xz:vec2(Q.x,vW.y);
  float wash=vn(q*2.6), level=vn(q*vec2(3.7,11.4));
  C*= (.79+.27*wash+.15*level)*mix(.76,1.,smoothstep(.06,.77,vH));
  ${auditedDetails?`float mixAt=1.-smoothstep(8.,39.,distance(cameraPosition,vW));
  vec3 soil=texture2D(uCc0Road,q*1.25).rgb-vec3(.502);
  C*=1.+mixAt*soil.r*1.27;
  vec3 across=cross(wn,ax);
  wn=normalize(wn+mixAt*.28*(soil.g*ax+soil.b*across));`:''}
}
else if(M>16.5){ // 柱間の竹簾。近くではひごの隙間から奥が見え、遠くでは竹の色にまとまる。
 float u=abs(wn.x)>.5?vW.z:vW.x, t=vW.y*74., bundle=vW.y*18.;
 float fine=1.-smoothstep(.16,.64,fwidth(t)), thread=u*8.;
 if(fine>.6 && fract(t)<.16*fine)discard;
 float band=(.62*cos(6.28318*bundle)+.38*cos(2.9531*bundle+1.45))*(1.-smoothstep(.32,.85,fwidth(bundle)));
 float yarn=(1.-smoothstep(.035,.075,abs(fract(thread+.5)-.5)))*(1.-smoothstep(.18,.55,fwidth(thread)));
 C*=(1.+.18*band+.11*fine*cos(6.28318*t))*(1.-.16*yarn);}
else if(M>15.5){ // 不ぞろいな石積み（今の版の heianStoneRubbleTextureCanvas と同じ並べ方：約50cmの升に1つずつ、位置・大きさ・縦横の比をずらした石を置き、境を目地にする）
 vec2 q=Q/vec2(.48,.533),c=floor(q),near=vec2(0.),at=vec2(0.);float a=9.,b=9.,k=1.-smoothstep(.12,.45,max(px,py)/.5);
 if(k>.01)for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=c+vec2(float(i),float(j)),o=g+.15+.7*vec2(h21(g),h21(g+31.7)),r=q-o;float w=h21(g+57.3),d=length(r*vec2(.75+.5*h21(g+83.1),1.))-w*w*.3;if(d<a){b=a;a=d;near=g;at=r;}else b=min(b,d);}
 float e=(b-a)*.5,aa=.02+max(px,py),t=.74+.52*h21(near+11.9);
 vec3 stone=vec3(1.04,1.01+.03*h21(near+7.7),.95)*t*(.90+.2*vn(Q*19.))*(1.-.28*(1.-smoothstep(.0,.14,e)))*(1.-.12*clamp(-at.y,0.,1.));
 C*=mix(vec3(.86),mix(vec3(.30,.28,.25),stone,smoothstep(.03-aa*.5,.03+aa,e)),k)*(.84+.32*g1);
 wn=normalize(wn+(ax*at.x+vec3(0.,at.y,0.))*(1.-smoothstep(.02,.20,e))*.9*k);
 ${cityDetails ? `
 stoneSurface(C,wn,Q,ax,.93*smoothstep(.025,.18,e));
 float wetDetail=1.-smoothstep(12.,55.,distance(vW,cameraPosition));
 if(wetDetail>.002){
   float bank=1.-smoothstep(.22,2.36,abs(canalEdge(vW.xz).x));
   float wet=bank*wetDetail*(1.-smoothstep(-.73,.05,vH));
   C*=mix(vec3(1.),vec3(.66,.73,.70),wet*.70);
 }` : ''}
} // 石の角は丸い
else if(M>14.5){ // 庶民の長屋の壁（今の版の heianRowWallPatch と同じ段）: 下から土台の石（25cm）→ 下見板（縦板・幅34cm）→ 土壁（むらと雨だれ）。柱は約2.2mおき、貫は板と土壁の境
 if(abs(wn.y)<.5){float u=Q.x,h=vH,sd=h21(floor(vW.xz/5.7)),bl=1.0+.25*sd,px2=1.-smoothstep(.3,1.,px/.34);
  float n1=vn(vec2(u*2.2,h*2.2)),n2=vn(vec2(u*11.,h*5.)),st=vn(vec2(u*7.,h*.4+sd*9.));
  vec3 plaster=vec3(.92+.16*n1-.06*n2-.10*st)*(1.-.12*(1.-smoothstep(bl,bl+.5,h)))*(1.-.18*smoothstep(2.2,2.8,h));
  ${architectureMaterials ? 'plasterGrain(plaster,wn,vec2(u,h),ax,smoothstep(bl-.03,bl+.03,h));' : ''}
  vec3 boards=vec3(.58,.46,.35);
  float face=abs(wn.x)>abs(wn.z)?vW.x:vW.z;
  standingBoards(boards,vec2(u,h),.34,floor(face/3.)+7.,1.12);
  float si=floor(u/.52),sf=fract(u/.52);vec3 stone=vec3(.50,.48,.44)*(.7+.35*h21(vec2(si,sd*23.)))*(.8+.2*step(.05,sf));
  vec3 wf=mix(plaster,boards,step(.26,h)*(1.-step(bl,h)));wf=mix(wf,stone,1.-step(.26,h));
  float dp=abs(fract(u/2.2+sd)-.5)*2.2,post=(1.-step(.06,dp))*step(.26,h),beam=(1.-step(.05,abs(h-bl)))*step(.26,h);
  vec3 frame=vec3(.40,.31,.23)*(.9+.2*vn(vec2(h*6.,u*3.)));
  ${everydayDetails ? 'vec2 grainAxes=post>beam ? vec2(h,u) : vec2(u,h);frame*=timberGrain(grainAxes*vec2(.72,2.94),1.17);' : ''}
  wf=mix(wf,frame,clamp(post+beam,0.,1.)*px2);
  C*=mix(vec3(.95),wf,px2*.9+.1);} else C*=.85;}
else if(M>11.5){C=mix(C*.62*(.78+.5*g1),vec3(.105,.055,.035)*(.8+.4*g1),1.-smoothstep(${(EAVES.reach * 0.8).toFixed(1)},${(EAVES.reach * 0.96).toFixed(1)},length(vW-cameraPosition)));} // 茅負（軒の板）。瓦の端は eaves.js が置く。それが見えない遠さでは瓦の色
else if(M>10.5){C*=.80+.45*g1;}
else if(M>9.5){float v=abs(wn.y)<.6?1.:0.,k=v*(1.-smoothstep(.1,.5,px/.30));float j=fract(Q.x/.30+.5*mod(floor(Q.y/.08),2.));C*=(.80+.45*g1)*mix(1.,(.93+.12*h21(vec2(floor(Q.x/.30),floor(Q.y/.08))))*(.84+.16*smoothstep(0.,.05,min(j,1.-j))),k);} // 熨斗瓦の継ぎ目
else if(M>8.5){C=mix(vec3(.38,.305,.20),vec3(.20,.21,.085),smoothstep(.35,.9,g1)*.3);}
${roomAndOx ? `
 // 山吹殿の南側一間。柱には縦、軒裏の板と垂木には長手の木目を通す。
 if(vW.x>1602.72&&vW.x<1606.03&&vW.z>922.3&&vW.z<927.18){
   bool column=M<.5&&abs(wn.y)<.48&&(abs(vW.x-1602.85)<.23||abs(vW.x-1605.86)<.23)&&abs(vW.z-926.77)<.23;
   bool ceiling=wn.y<-.27&&vH>2.35&&M<6.5;
   if(column||ceiling){
     float closeWood=1.-smoothstep(5.,19.,distance(cameraPosition,vW));
     vec2 woodUv=column?vec2(vW.y*.71,Q.x*2.45):vec2(vW.z*.76,vW.x*1.86);
     float wood=texture2D(uCc0Wood,woodUv).r-.502;
     C*=1.+wood*closeWood*.88;
     if(column)C*=mix(.79,1.,smoothstep(0.,.64,vH-1.5));
   }
 }` : ''}
${auditedDetails ? 'if(M<.5&&!plainTimber(C,rawColor,wn,Q))auditedArchitecture(C,wn,rawColor,Q,ax);'
  : everydayDetails ? 'if(M<.5)plainTimber(C,rawColor,wn,Q);' : ''}
if(uNight>.05&&M>4.5&&M<5.5){float on=step(.90,h21(floor(vW.xz/9.)));vec2 q=vec2(fract(Q.x/9.)*9.-4.5,Q.y-1.2);glow+=vec3(1.,.46,.14)*on*uNight*exp(-dot(q,q)*.9)*.5;}
 // 軒裏へ地面から届く弱い反射光。朝夕の低い日は軒裏への回り込みも弱い。
 float bounce=max(-wn.y,0.)*smoothstep(.03,.56,uSun.y)*(1.-.74*uCloud);
 glow+=.095*C*vec3(1.,.89,.75)*uSunC*bounce*(1.-smoothstep(0.,.55,uNight));`;
// 瓦当の文様。軒丸瓦は蓮華文、軒平瓦は唐草文。高さで返し、影の向きに使う
const CREST = `
float lotus(vec2 p){float r=length(p),a=atan(p.y,p.x),h=smoothstep(.86,.92,r);
  float s=abs(sin(a*4.)),q=(r-.52)/.24;h+=.85*smoothstep(.0,.35,s*1.15-q*q)*(.75+.25*smoothstep(.05,.2,abs(abs(sin(a*4.))-.92)));
  h+=.8*(1.-smoothstep(.22,.26,r));float b=fract(a*3.8197)-.5;h+=.7*(1.-smoothstep(.03,.055,length(vec2(b*.26,r-.80))));return h;}
float vine(vec2 q){float x=abs(q.x-.5)*2.,y=q.y,h=1.-smoothstep(.08,.14,min(y,1.-y));float w=.5+.17*sin(x*9.4+.6);h+=.8*(1.-smoothstep(.05,.11,abs(y-w)));
  vec2 c=vec2(fract(x*1.5+.1)-.5,y-(.5-.10*sin(floor(x*1.5+.1)*3.14159+1.57)));float r=length(c*vec2(2.1,1.));h+=.8*(1.-smoothstep(.03,.08,abs(r-.20)));return min(h,1.);}`;
export const base = (o) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o });
// 網代（今の版の heianCartTexture と同じ2本飛びの綾）
export const AJIRO = 'vec2 t=vQ*8.,e=fract(t),c=floor(t);float k=1.-smoothstep(.3,1.,max(fwidth(t.x),fwidth(t.y)));float g=mod(c.x+c.y,4.)<2.?e.x:e.y;float b=g<.5?mix(.54,1.,g*2.):mix(1.,.59,g*2.-1.);float l=min(min(e.x,1.-e.x),min(e.y,1.-e.y));b*=mix(1.,.6,step(l,.0625));C*=mix(.78,b,k);';
// 松明の光が体に当たる（人と、街路の一行）。昼は6本とも遠くに置いてあるので、何も足さない
export const HI_HEAD = 'uniform vec4 uHi[6];',
  HI = 'if(uNight>.05)for(int i=0;i<6;i++){vec3 e=uHi[i].xyz-vW;float d=length(e);if(d<9.)glow+=C*vec3(1.,.5,.19)*uHi[i].w*(1.-smoothstep(3.,9.,d))/(1.+d*d*.45)*(.35+.65*max(0.,dot(wn,e/d)));}';
export const MAT = {
  建物: dress(base({ side: 2 }), {
    paint: SURFACE, tile: true,
    fhead: (localMaterials ? 'uniform sampler2D uCc0Wood;' : '') + PLASTER_GRAIN + TILE_GRAIN + CITY_FINISH_HEAD + TIMBER_HEAD + PLAIN_TIMBER_HEAD + WEATHERED_WOOD + AUDITED_ARCHITECTURE + templeAxis + BOARD_FINISH + CLAY_FINISH,
  }),
  小物: propMaterial(),
  配置小物: auditedDetails ? propMaterial(undefined, true) : null,
  // 丸瓦の列。iS=[軒からの距離, 線分の長さ]。36cm ごとの継ぎ目を描く
  丸瓦: dress(base(), {
    head: 'attribute vec2 iS;varying float vR;uniform vec3 uEye;',
    fhead: 'varying float vR;' + TILE_GRAIN + CLAY_FINISH,
    // 描く距離の端では、少しずつ瓦の面から出てくる（一度に出ると、歩くたびに屋根の模様が動いて見えた）
    move: 'float rk=1.-smoothstep('+(EAVES.reach*.62).toFixed(1)+','+(EAVES.reach-1).toFixed(1)+',distance((modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz,uEye));P.xy*=vec2(.35+.65*rk,rk);P.y-=.05*(1.-rk);I=iS.x+iS.y*P.z;vR=dot(instanceMatrix[3].xz,instanceMatrix[0].xz)/.30;',
    paint: `float g1=fbm(vW.xz*.9+vW.y*.7),col=floor(vR),row=vI/.36;
firedClay(C,vec2(col,floor(row)),1.-smoothstep(.05,.2,fwidth(vI)));
float j=fract(row),k=1.-smoothstep(.05,.2,fwidth(vI));C*=mix(.96,.74+.24*smoothstep(0.,.05,min(j,1.-j)),k);C*=mix(.55,1.,smoothstep(-.01,.06,vL.y));C*=.78+.5*g1;C=mix(C,vec3(.10,.12,.06),smoothstep(.55,.8,fbm(vW.xz*.35+3.))*.35);${TILE_FINISH}`,
  }),
  瓦当: dress(base({ side: 2 }), {
    fhead: CREST,
    paint: `float g1=fbm(vW.xz*.9+vW.y*.7);C*=.74+.5*g1;C*=.86+.28*vI;if(vM>18.5&&vM<19.5)C*=mix(.80,.42,smoothstep(.25,.62,abs(vL.x)/.11)); // 平瓦の両わきは丸瓦の陰
if(vM>19.5){bool d=vM<20.5;vec2 p=d?vQ*2.-1.:vQ;float k=1.-smoothstep(.05,.22,fwidth(p.x)),e=.03;if(k>.01){float h=d?lotus(p):vine(p),hx=(d?lotus(p+vec2(e,0.)):vine(p+vec2(e*.5,0.)))-h,hy=(d?lotus(p+vec2(0.,e)):vine(p+vec2(0.,e*2.)))-h;vec3 t=normalize(cross(vec3(0.,1.,0.),wn)+1e-4),b=cross(wn,t);wn=normalize(wn-(t*hx+b*hy)*1.5*k);C*=mix(1.,.78+.42*h,k);}}`,
  }),
  // 柳の遠くの形。TREES.willow より近い1本は潰して描かない（そこは treeshapes.js の今の版の柳）
  柳: dress(base({ side: 2 }), {
    head: 'uniform vec3 uEye;uniform float uWillowNear;uniform float uPlantLeaf,uPlantAutumn;uniform vec3 uPlantTint;varying float vAu;',
    uni: PLANT.willow, // 季節（芽吹き・黄葉・落葉。environment/season.js）
    move: `vAu=clamp(uPlantAutumn*1.7-fract(I*3.7)*.7,0.,1.);if(aM>7.5&&fract(I*7.31)>=uPlantLeaf)P=vec3(0.);if(distance((modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz,uEye)<uWillowNear)P=vec3(0.);if(aM>7.5){vec3 b=instanceMatrix[3].xyz;float h=max(0.,7.-P.y);float s=sin(uT*.9+b.z*.05+P.x*.6)+.5*sin(uT*2.1+P.z*1.3+b.x);P.x+=s*h*h*.011;P.z+=cos(uT*.7+b.z*.09)*h*h*.007;}else if(P.y>1.){P.x+=sin(uT*.9+instanceMatrix[3].z*.05)*max(0.,7.-P.y)*.03;}`,
    fhead: 'uniform vec3 uPlantTint;varying float vAu;',
    paint: `if(vM>7.5){float k=1.-smoothstep(.03,.14,fwidth(vQ.x)*.6);wn*=faceDirection;float x=vQ.x*2.-1.,ax=abs(x),y=fract(vQ.y*6.5+(x>0.?0.:.5));float leaf=max(step(ax,.09),step(abs(y-.12-ax*.55),.24*sin(3.1416*min(ax+.04,1.))));if(leaf<.5&&(k>.5||h21(floor(vW.zy*23.)+floor(vW.x*11.))>.55))discard;C*=.72+.5*vn(vW.xz*1.3+vW.y);C*=mix(.62,1.12,smoothstep(2.,8.,vL.y));C*=vec3(.64,.8,.5)*mix(.85,1.15,h21(floor(vW.xz*.9))); /* 近くの今の版の柳に色をそろえる。1本ずつ少し明るさを変える */C*=uPlantTint;C=mix(C,vec3(.95,.72,.2)*max(dot(C,vec3(.3,.59,.11)),.25)*2.2,vAu); /* 季節の色 */glow=C*uSunC*.30*pow(max(dot(normalize(vW-cameraPosition),uSun),0.),3.);}`,
  }),
  草: dress(base({ side: 2 }), { move: 'P.x+=P.y*P.y*.5*sin(uT*1.7+instanceMatrix[3].z*.4);', paint: 'C*=.62+vL.y*1.5;wn=vec3(0.,1.,0.);' }),
  木: dress(base(), {
    move: `if(aM>8.5)P+=normal*.05*sin(uT*1.3+P.y*2.+instanceMatrix[3].x);`,
    paint: `if(vM>8.5){vec3 v=normalize(cameraPosition-vW);float n=vn(vL.xz*7.+vL.y*5.)*.6+vn(vL.xy*13.)*.4,f=abs(dot(wn,v)),d=length(vW-cameraPosition);if(n>f*2.6+.2+smoothstep(80.,400.,d)*.5)discard;C*=.62+.75*n;C*=mix(.6,1.1,smoothstep(3.,7.5,vL.y));wn=normalize(wn+(n-.5)*.9);glow=C*uSunC*.10;}`,
  }),

  // 歩く道のりを頂点シェーダーが計算する。CPU は人数が増えても働かない
  人: dress(base({ side: 2 }), {
    see: false,
    head: `vec3 wayOf(float s,float L,float R){float per=2.*L+6.28318*R,q=mod(s,per);
    if(q<L)return vec3(R,q-L*.5,0.);if(q<L+3.14159*R){float a=(q-L)/R;return vec3(R*cos(a),L*.5+R*sin(a),-a);}if(q<2.*L+3.14159*R)return vec3(-R,L*.5-(q-L-3.14159*R),-3.14159);float a=(q-2.*L-3.14159*R)/R;return vec3(-R*cos(a),-L*.5-R*sin(a),-3.14159-a);}
    uniform vec4 uAct;uniform vec4 uDance;uniform vec4 uNori;uniform float uDanceP;uniform float uActR;uniform float uBeat;uniform vec4 uYako;uniform vec4 uCar[4];uniform float uKumo;uniform vec4 uHalt[4];uniform vec4 uPace[4];
    void bendAt(inout vec3 p,inout vec3 n,float y0,float a){float c=cos(a),s=sin(a),y=p.y-y0,z=p.z;p.y=y0+y*c-z*s;p.z=y*s+z*c;n.yz=vec2(n.y*c-n.z*s,n.y*s+n.z*c);} /* 高さ y0 で前へ折る（腕は、前へ上げる向きが負） */` + 'uniform vec3 uEye;uniform vec4 uStop;attribute vec4 iW;attribute vec4 iC;attribute vec2 iW2;varying vec3 vR;uniform float uRain;',
    move: `vR=iC.rgb;bool held=distance(instanceMatrix[3].xz,uStop.xy)<.02;float hl=0.,pc=1.;{float a=iC.a>2.?iC.a-2.:iC.a-1.2;int i=int(a*100.+.5)-1;if(a<.2&&i>=0&&i<16){hl=uHalt[i/4][i%4];pc=uPace[i/4][i%4];}} /* 土蜘蛛を恐れて止まる牛車とお供 */ float s=iW.x*(uT-(held?uStop.z:0.)-hl-iW2.y*step(iC.a,1.5)+iW.z*400.),L=iW.y,R=iW.w,hd,ak=0.,at=0.;vec2 c;bool still=iC.a>2.5;
    float nk=0.,nt=0.;if(uT>uNori.z&&(iC.a<1.1||(still&&iC.a<3.15&&iW.x<.01))){ // 笛や踊りにのる人：45m までの人が、近い順に足を止めて、こちらを向く（body.js の noriAt() と同じ式）
      vec3 w0=still?vec3(0.):wayOf(iW.x*(uNori.z-iW2.y+iW.z*400.),L,R);float d=distance((instanceMatrix*vec4(w0.x,0.,w0.y,1.)).xz,uNori.xy);nt=uT-uNori.z-d*.06-fract(iW.z*7.13)*3.;
      if(d<45.&&nt>0.){if(!still)s-=iW.x*nt;nk=smoothstep(0.,1.2,nt)*(1.-smoothstep(0.,1.,uT-uNori.w));}}
    if(uAct.w>.5&&!held&&(iC.a<1.5||(still&&iC.a<3.5))){ // しぐさに返す人：近い人から順に、波のように返していく（お辞儀は1秒に約40m）。その間は足を止め、あとで少し急いで追いつく
      vec3 w0=still?vec3(0.):wayOf(iW.x*(uAct.z-iW2.y+iW.z*400.),L,R);vec2 o0=(instanceMatrix*vec4(w0.x,0.,w0.y,1.)).xz;float d=distance(o0,uAct.xy),D=uAct.w<1.5?1.7:2.2;at=uT-uAct.z-d*(uAct.w<1.5?.024:.014)-fract(iW.z*5.3)*(uAct.w<1.5?.1:.35);
      if(d<uActR&&at>0.){if(nk<=0.)s-=iW.x*(at<D?at:max(0.,2.*D-at));ak=smoothstep(0.,.35,at)*(1.-smoothstep(D-.5,D,at));}}
    {vec3 w=wayOf(s,L,R);c=w.xy;hd=w.z;}
    if(iC.a<1.5&&fract(iW.z*7.31)>mix(1.,.4,uRain))P=vec3(0.); // 雨の日は、名前のない通行人が4割に減る。だれが残るかは body.js の indoors() と同じ式（名前のある人は予定の rain の段）
    bool own=iC.a>2.5;if(own){c=vec2(0.);hd=0.;} // iC.a：1=人 2=牛車 3=置いた場所のまま、足だけ動く人（名前のある人用。位置と向きは行列で決める）
    float dh=fract(iW.z*7.13),dk=!held&&!(still&&iW2.x>7.5)?nk*smoothstep(0.,.8,uT-uDance.z-dh*14.)*(1.-smoothstep(0.,.8,uT-uDance.w))*step(dh,uDanceP):0.; /* つられて踊る（body.js の dancing() と同じ式） */
    float sw=sin(s*(iC.a>1.5&&!own?2.2:4.4))*step(.01,iW.x)*pc;int id=int(aM+.5);if((id==35||id==36)&&(uRain<.15||iC.a>1.1||iW.x<.01||fract(iW.z*13.7)>.7||(id==36&&fract(iW.z*29.3)>.5)))P=vec3(0.); /* 笠と蓑は、雨の日に道を行く人だけ（body.js の rainwear） */
    // 薄絹は笠と一緒に動き、歩くと自由な裾だけが少し遅れる。影の地図に不透明な膜を描かない。
    if(id==31){
      #ifdef DEPTH_PACKING
        P=vec3(0.);
      #else
        float hem=1.-uv.y; P.z+=.022*sw*hem*hem; P.x+=.012*sin(uT*1.8+iW.z*30.)*hem*hem;
      #endif
    }
    if(id==20||id==21){float o=(id==20?1.:-1.)*sw*.5,y=P.y-.8;P.z+=-y*o*.9;}if(id>=40&&id<=43){float o=(id==40||id==42?1.:-1.)*sw*.35;P.z+=-(P.y-1.32)*o;}
    if(id==23||id==24){float o=(id==23?1.:-1.)*sw*.5,y=P.y-.9;P.z+=-y*o*.7;}
    if(iC.a>3.5&&(id==20||id==23)){float h=id==20?.8:.9,y=min(P.y-h,0.),z=P.z,a=iW.w;P.z=z*cos(a)-y*sin(a);P.y=h+(P.y-h-y)+y*cos(a)+z*sin(a);} // 4＝置いた場所で、片足を前へ振り上げる人（蹴鞠）。iW.w＝角度
    if(id==22){float a=s/.95,y=P.y-.95,z=P.z;P.y=.95+y*cos(a)-z*sin(a);P.z=y*sin(a)+z*cos(a);}
    if(ak>0.){sw*=1.-ak;if(uAct.w<1.5){float a=.55*ak,y=P.y-.92,z=P.z;if(y>0.){P.y=.92+y*cos(a)-z*sin(a);P.z=y*sin(a)+z*cos(a);objectNormal.yz=mat2(cos(a),sin(a),-sin(a),cos(a))*objectNormal.yz;}} // 腰から折る
      else if(id==40){float a=2.75*ak,y=P.y-.97,z=P.z;P.y=.97+y*cos(a)-z*sin(a);P.z=y*sin(a)+z*cos(a);objectNormal.yz=mat2(cos(a),sin(a),-sin(a),cos(a))*objectNormal.yz;P.x+=max(0.,P.y-.97)*(-.2+.55*sin(at*9.))*ak;}} // 片手を上げて振る（.97＝近くの形の、腕の付け根）
    if(nk>0.){ // 音楽にのる：はじめは小さく体を揺らし、だんだん大きく。そのうち、うなずく人・手拍子をする人が出る
      float g=nk*(1.-dk)*(1.-ak)*mix(.3,1.,smoothstep(1.,13.,nt)),m=uBeat*3.14159+dh*.9,q=fract(dh*53.),e=smoothstep(6.+dh*8.,9.+dh*8.,nt)*g;bool arm=id==40||id==41;float sd=id==40?-1.:1.;
      sw*=1.-nk;
      if(still&&iW2.x>7.5)arm=false;
      if(arm&&q<.5){bendAt(P,objectNormal,.97,-1.3*e);P.x-=sd*(.1+.14*pow(abs(cos(m)),3.))*clamp((P.z-.05)*3.2,0.,1.)*e;}
      else if(arm&&q>.8)bendAt(P,objectNormal,.97,-(.5+.35*sin(m)*sd)*e);
      if(P.y>1.18)bendAt(P,objectNormal,1.18,(.05+.16*abs(sin(m)))*g);
      P.x+=.12*sin(m)*max(0.,P.y-.25)*g;P.y+=.028*abs(sin(m))*g;}
    if(dk>0.){ // 踊り：0 左右の手を代わる代わる上げる 1 手拍子で左右に踏む 2 両手を上げてくるりと回る
      float m=uBeat*3.14159,s1=sin(m),st=floor(fract(dh*37.)*3.),hop=abs(s1)*.05;bool arm=id==40||id==41;float sd=id==40?-1.:1.;
      if(arm){float a=st<.5?1.55+.95*s1*sd:st<1.5?1.4:2.45+.25*s1*sd;bendAt(P,objectNormal,.97,-a*dk);if(st>.5&&st<1.5)P.x-=sd*(.12+.13*pow(abs(cos(m)),3.))*clamp((P.z-.05)*3.2,0.,1.)*dk;}
      if(id==20||id==21)P.y+=.12*max(0.,s1*(id==20?1.:-1.))*(1.-smoothstep(.3,.8,P.y))*dk;
      if(P.y>.55)bendAt(P,objectNormal,.55,(.06+.05*cos(m*2.))*dk);
      float ty=(st>1.5?6.28318*smoothstep(.55,1.,fract(uBeat/8.+dh*3.)):.32*s1)*dk,tc=cos(ty),ts=sin(ty);P.xz=vec2(P.x*tc+P.z*ts,-P.x*ts+P.z*tc);objectNormal.xz=vec2(objectNormal.x*tc+objectNormal.z*ts,-objectNormal.x*ts+objectNormal.z*tc);
      P.y+=hop*dk;P.x+=(st>.5&&st<1.5?.13:.06)*s1*dk;}
    if(still&&iC.a<3.5&&iW2.x>.5&&ak<=0.&&dk<=0.){ // 仕事のしぐさ（8 笛・笙・篳篥を吹く 9 鼓を打つ。story/hayashi.js）（people/itonami.js）。1 かがんで洗う・炊く 2 掃く 3 槌を打つ・縄を引く 4 立ち話 5 矛で突く 6 手もとの仕事 7 荷を担ぐ
      float w=uT*(.85+.3*fract(iW.z*3.7))+iW.z*60.;int k=int(iW2.x+.5);bool arm=id==40||id==41;float sd=id==40?-1.:1.,up=step(.4,P.y);
      if(k==1){if(arm)bendAt(P,objectNormal,.97,-.75-.3*sin(w*4.+sd*.4));if(P.y>.5)bendAt(P,objectNormal,.5,.42+.06*sin(w*4.));}
      else if(k==2){if(arm)bendAt(P,objectNormal,.97,-.75);if(up>.5){bendAt(P,objectNormal,.6,.16);float a=.38*sin(w*2.4),c=cos(a),s=sin(a);P.xz=vec2(P.x*c+P.z*s,-P.x*s+P.z*c);objectNormal.xz=vec2(objectNormal.x*c+objectNormal.z*s,-objectNormal.x*s+objectNormal.z*c);}}
      else if(k==3){float q=fract(w*.62),a=q<.6?mix(.7,2.3,smoothstep(0.,1.,q/.6)):mix(2.3,.7,smoothstep(0.,1.,(q-.6)/.16));if(arm)bendAt(P,objectNormal,.97,id==40?-a:-.8);if(P.y>.6)bendAt(P,objectNormal,.6,.30-.09*a);}
      else if(k==4){if(id==40)bendAt(P,objectNormal,.97,-.75*max(0.,sin(w*.9))*(.7+.3*sin(w*5.)));if(up>.5)P.x+=.018*sin(w*.7)*(P.y-.4);}
      else if(k==5){float a=max(0.,sin(w*1.7));a*=a;if(arm)bendAt(P,objectNormal,.97,-1.05-.35*a);if(up>.5){P.z+=.2*a*(P.y-.2);}}
      else if(k==6){if(arm)bendAt(P,objectNormal,.97,-.95-.08*sin(w*(id==40?5.:1.3)));if(P.y>.7)bendAt(P,objectNormal,.7,.2+.05*sin(w*.8));}
      else if(k==7&&id==40)bendAt(P,objectNormal,.97,-2.5);
      else if(k==8&&arm){bendAt(P,objectNormal,.97,-2.2);P.x-=sd*.21*clamp((P.y-1.)*4.,0.,1.);}
      else if(k==9&&arm){float b=pow(abs(cos(uBeat*3.14159)),4.);bendAt(P,objectNormal,.97,id==40?-2.0:-1.25-.45*(1.-b));P.x-=sd*(id==40?.02:.2)*clamp((P.z-.05)*3.,0.,1.);}
      else if(k==10){float h=iW2.y;if(arm){bendAt(P,objectNormal,.97,-.9*h);P.x-=sd*.10*h*clamp(P.z*4.,0.,1.);}if(P.y>.54)bendAt(P,objectNormal,.54,.7*h); } // 独楽を両手で構え、離す
    }
    if(iC.a<1.5||own)P.y+=abs(sw)*.03;float fd=held&&uStop.w>-9.?uStop.w-atan(instanceMatrix[2].x,instanceMatrix[2].z):hd;if(ak>0.){vec2 e=uAct.xy-(instanceMatrix*vec4(c.x,0.,c.y,1.)).xz;float t=atan(e.x,e.y)-atan(instanceMatrix[2].x,instanceMatrix[2].z)-hd;fd=hd+atan(sin(t),cos(t))*ak;}else if(nk>0.&&!held){vec2 e=uNori.xy-(instanceMatrix*vec4(c.x,0.,c.y,1.)).xz;float t=atan(e.x,e.y)-atan(instanceMatrix[2].x,instanceMatrix[2].z)-hd;fd=hd+atan(sin(t),cos(t))*nk;}float ch=cos(fd),sh=sin(fd); /* 話している間はこちらを向く */ P.xz=vec2(P.x*ch+P.z*sh,-P.x*sh+P.z*ch);objectNormal.xz=vec2(objectNormal.x*ch+objectNormal.z*sh,-objectNormal.x*sh+objectNormal.z*ch);P.xz+=c;P.y+=c.y*iW2.x;
    if((iC.a<1.5||(own&&iC.a<3.15))&&iW.x>.01){vec3 o=(instanceMatrix*vec4(c.x,c.y*iW2.x,c.y,1.)).xyz-uEye;if(abs(o.y)<3.&&dot(o.xz,o.xz)<mix(25.,400.,uKumo*step(iC.a,1.1)+uKumo*step(1.5,iC.a))){float ku=uKumo*(iC.a>1.1&&iC.a<1.5?0.:1.); /* 牛車のお供は、車のそばを離れない */ ch=cos(hd);sh=sin(hd);vec2 rt=vec2(ch,-sh);vec3 r3=(instanceMatrix*vec4(rt.x,0.,rt.y,0.)).xyz,f3=(instanceMatrix*vec4(sh,0.,ch,0.)).xyz;float sc=length(r3),e=dot(o.xz,r3.xz)/sc,a=dot(o.xz,f3.xz)/sc;P.xz+=rt*(e<0.?-1.:1.)*max(0.,mix(1.05,3.4,ku)-abs(e))*(1.-smoothstep(mix(1.2,3.,ku),mix(4.,16.,ku),abs(a)))/sc;}} // 歩く人は、行く手にこちらがいたら脇へよける（body.js の aside() と同じ式）
    if(iC.a<1.5&&uYako.w>.5&&distance((instanceMatrix*vec4(c.x,0.,c.y,1.)).xz,uYako.xy)<uYako.z)P=vec3(0.); // 百鬼夜行の間は、家に隠れる
    if(iC.a<1.1&&iW.x>.01){vec2 o=(instanceMatrix*vec4(c.x,0.,c.y,1.)).xz;      vec2 h=(instanceMatrix*vec4(sin(hd),0.,cos(hd),0.)).xz;h/=length(h);for(int i=0;i<4;i++){vec4 q=uCar[i];vec2 e=o-q.xy;if(dot(e,e)>200.)continue;vec2 n=vec2(q.w,-q.z);float al=dot(e,q.zw),la=dot(e,n),w=(1.-smoothstep(6.,11.,al))*smoothstep(-8.,-4.,al)*smoothstep(.7,.92,abs(dot(h,q.zw)));
        vec2 mv=n*(la<0.?-1.:1.)*max(0.,2.7-abs(la))*w;vec3 a0=instanceMatrix[0].xyz,a2=instanceMatrix[2].xyz;P.xz+=vec2(dot(mv,a0.xz),dot(mv,a2.xz))/dot(a0,a0);}} // 同じ道を行く牛車には、道の脇へ寄って譲る（body.js の yieldTo() と同じ式）`,
    paint: `if((vM>29.5&&vM<30.5)||(vM>39.&&vM<41.5))C*=vR;if(vM>31.5&&vM<32.5){${AJIRO}} /* 網代（今の版の heianCartTexture と同じ2本飛びの綾） */
    C*=.8+.3*smoothstep(0.,1.4,vL.y);${HI}`,
    fhead: HI_HEAD,
  }),
};
{
  const f = MAT.人.onBeforeCompile;
  MAT.人.onBeforeCompile = (s) => {
    f(s);
    s.fragmentShader = s.fragmentShader.replace('varying vec3 vW,vL;', 'varying vec3 vR;varying vec3 vW,vL;');
  };
}
// 朱雀大路の牛車は通行人と同じ周回シェーダーで動き、素材だけを車体用に重ねる。
const avenueCart = base({ side: THREE.DoubleSide });
avenueCart.userData.shadow = MAT.人.userData.shadow;
avenueCart.onBeforeCompile = (shader) => {
  MAT.人.onBeforeCompile(shader);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform sampler2D uCc0Wood;')
    .replace('diffuseColor.rgb=C;', `${CARRIAGE_REED}${carriageWood(22)}${haulPaint}
if(vM>84.5&&vM<85.5||((vM==23.||vM==24.)&&vQ.x>.99)){
  float skin=fract(vI*11.31), fur=vn(vL.xy*65.+vL.z*49.)-.5;
  vec3 shade=skin<.33?vec3(2.64,1.27,.76):skin<.67?vec3(1.67,1.18,.86):vec3(.93,1.04,1.17);
  C*=shade*(.93+.21*vn(vL.xz*13.+vL.y*4.)+.18*fur*(1.-smoothstep(3.,15.,distance(vW,cameraPosition))));
}
diffuseColor.rgb=C;`);
};
avenueCart.customProgramCacheKey = () => MAT.人.customProgramCacheKey() + '|avenue-cart-finish';
MAT.牛車 = avenueCart;

// 人体を先に描き、垂衣だけを通常のアルファ合成で重ねる。裏側からも衣が透ける。
const silk = base({ side: THREE.DoubleSide, transparent: true, opacity: .49, depthWrite: false, color: 0xfffcf3 });
silk.forceSinglePass = true;
silk.onBeforeCompile = (shader) => {
  MAT.人.onBeforeCompile(shader);
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
    float hem = 1. - smoothstep(.01, .027, vQ.y);
    float selvedge = 1. - smoothstep(.003, .009, min(vQ.x,1.-vQ.x));
    float grazing = 1. - abs(dot(normalize(cameraPosition-vW), wn));
    diffuseColor.a += .14 * max(hem, selvedge) + .15 * grazing * grazing;
    // ひだには空の光も回り込む。裾の縫い代は二重の白にする。
    outgoingLight += vec3(.048,.046,.043) * (.65 + .35*grazing);
    #include <opaque_fragment>`);
};
silk.customProgramCacheKey = () => MAT.人.customProgramCacheKey() + '-silk';
MAT.市女笠 = [MAT.人, silk];
MAT.柳.userData.depth = MAT.柳.userData.shadow;
