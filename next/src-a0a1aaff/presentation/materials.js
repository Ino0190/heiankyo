import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from '../core/core.js';
import { PLANT } from '../environment/season.js';
import { dress } from '../environment/air.js';
import { finish } from '../world/architectural-finishes.js';
import { EAVES } from '../core/ledger.js';

/* 素材：物の種類ごとに1つ。光・霞・かがり火は dress() が全部に同じように着せる */
// 瓦の列・垂木・板目・土壁の染みは、形ではなくここで描く。遠くなると自動で平均の色に溶ける
export const SURFACE = `
vec2 Q=abs(wn.y)>.97?vW.xz:vec2(abs(wn.x)>abs(wn.z)?vW.z:vW.x,vH/max(.25,length(wn.xz))); // 都の建物は東西南北にそろっているので、位置から模様の向きが決まる
float M=vM;vec3 ax=abs(wn.x)>abs(wn.z)?vec3(0.,0.,1.):vec3(1.,0.,0.);if(M>12.5&&M<14.5){ax=M<13.5?vec3(1.,0.,0.):vec3(0.,0.,1.);Q.x=dot(vW,ax);M=1.;} // 隅のねじれた面は、列の向きを焼き込みの番号で決める
C=pow(C,vec3(2.2)); // タイルの色は画面の色（sRGB）で入っている
float px=max(fwidth(Q.x),1e-5),py=max(fwidth(Q.y),1e-5);float g1=fbm(vW.xz*.9+vW.y*.7);
if(M>.5&&M<1.5){
if(wn.y<-.2){float k=1.-smoothstep(.25,.8,px/.30);C=vec3(.20,.085,.05)*mix(.6,.30+.7*step(.42,fract(Q.x/.30)),k);} // 裏＝垂木と野地板
else{float u=Q.x/.30,a=fract(u)-.5,q=a/.29,m=abs(q),k=1.-smoothstep(.12,.42,px/.30),up=1.-smoothstep(.94,1.02,m); // 丸瓦の列と、その間の平瓦の谷
float lean=mix((abs(a)-.5)*-2.2*sign(a)*-1.,q*1.25,up),foot=mix(.42+.45*smoothstep(1.,1.55,m),.98-.40*q*q*q*q,up);
float ky=1.-smoothstep(.06,.22,py/.36),jr=fract(Q.y/.36),jf=fract(Q.y/.18);float row=mix(.72+.28*smoothstep(0.,.35,jf),.78+.22*smoothstep(0.,.05,min(jr,1.-jr)),up);
C*=mix(.74,foot,k)*mix(.95,row,k*ky);C*=.91+.18*mix(.5,h21(vec2(floor(u),floor(Q.y/.36))),k*ky);C*=.78+.5*g1;C=mix(C,vec3(.10,.12,.06),smoothstep(.55,.8,fbm(vW.xz*.35+3.))*.35);
wn=normalize(wn+ax*lean*k);}}
else if(M<2.5&&M>1.5&&wn.y<-.30){ // 檜皮の裏の野地板。柱から張り出す垂木は joinery.js の立体。
 C=vec3(.163,.092,.055)*(.88+.21*vn(vW.xz*2.6)); }
else if(M<2.5&&M>1.5){float k=1.-smoothstep(.3,1.,py/.12);C*=.72+.55*g1;C*=mix(1.,.82+.3*fract(Q.y/.12),k);}
else if(M<3.5&&M>2.5){float u=Q.x/.42,k=1.-smoothstep(.3,1.,px/.42);float id=h21(vec2(floor(u),floor(Q.y/1.8)+floor(vW.x/9.)*7.));C*=mix(.95,.68+.55*id,k)*(.80+.30*h21(floor(vW.xz/9.)))*(.8+.4*g1);C*=mix(1.,smoothstep(0.,.07,fract(u))*.5+.5,k);}
else if(M<4.5&&M>3.5){float u=Q.x/.42,k=1.-smoothstep(.25,.8,px/.42);C*=mix(.55,step(.45,fract(u))*.75+.22,k);}
else if(M<5.5&&M>4.5){C*=.80+.36*fbm(vW.xz*.6+vW.y*vec2(1.7,.9));C*=mix(.62,1.,smoothstep(-.2,1.5,vH));}
else if(M<6.5&&M>5.5){float u=Q.x/.26,k=1.-smoothstep(.3,1.,px/.26);C*=mix(.85,.62+.5*h21(vec2(floor(u),floor(vW.y))),k);}
else if(M<7.5&&M>6.5){vec2 q=Q/vec2(1.1,.5);q.x+=.5*mod(floor(q.y),2.);float k=1.-smoothstep(.2,.7,px);vec2 e=fract(q);C*=mix(.9,(.74+.4*h21(floor(q)))*smoothstep(0.,.06,e.x)*smoothstep(0.,.1,e.y)*.9+.1,k)*(.8+.4*g1);}
else if(M>7.5&&M<8.5){float n=vn(vW.xz*1.7+uT*.3)+vn(vW.xz*3.1-uT*.4);vec3 v=normalize(cameraPosition-vW);wn=normalize(vec3((n-1.)*.10,1.,(vn(vW.zx*2.3+uT*.35)-.5)*.14));C=vec3(.018,.04,.038);glow=mix(uZen,uHaze,.55)*mix(.10,.62,pow(1.-max(v.y,0.),4.))+uSunC*pow(max(dot(reflect(-v,wn),uSun),0.),90.)*.8;}
else if(abs(M-${finish.boardsX}.)<.5 || abs(M-${finish.boardsZ}.)<.5 || abs(M-${finish.edge}.)<.5){ // 使い込んだ床板。q.x が繊維方向、q.y が板幅。
 vec2 q=abs(M-${finish.edge}.)<.5 ? Q : (abs(M-${finish.boardsX}.)<.5 ? vW.xz : vW.zx);
 float row=floor(q.y/.265), along=q.x+2.7*h21(vec2(row,3.)), board=floor(along/4.65);
 vec2 period=vec2(4.65,.265), joint=(.5-abs(fract(vec2(along,q.y)/period)-.5))*period;
 vec2 blur=clamp(fwidth(q)*.60,vec2(.001),vec2(.24,.09));
 vec2 seam=1.-smoothstep(vec2(.005)-blur,vec2(.005)+blur,joint);
 seam*=1.-smoothstep(vec2(.10,.045),vec2(.35,.15),fwidth(q));
 float pick=h21(vec2(board,row)), grain=vn(vec2(q.x*.85,q.y*39.+2.4*vn(q*vec2(.55,3.))));
 float detail=1.-smoothstep(.012,.065,fwidth(q.y));
 C=vec3(.155,.081,.048)*(.84+.29*pick+.11*detail*(2.*grain-1.))*(1.-.38*max(seam.x,seam.y));
}
else if(abs(M-${finish.paving}.)<.5){ // 官衙の石敷き。薄い目地と、石ごとのごく小さな色差。
 vec2 size=vec2(.89,.56); float course=floor(vW.z/size.y);
 vec2 q=vW.xz/size+vec2(mod(course,2.)*.5,0.);
 vec2 e=(.5-abs(fract(q)-.5))*size, aa=clamp(fwidth(vW.xz)*.55,.001,.12);
 vec2 joint=(1.-smoothstep(vec2(.009)-aa,vec2(.009)+aa,e))*(1.-smoothstep(.08,.27,fwidth(vW.xz)));
 float slab=h21(floor(q)), grit=vn(vW.xz*16.)-.5;
 C*=vec3(.96,.99,1.035)*(.86+.18*slab+.15*grit*(1.-smoothstep(.018,.10,max(px,py))))*(1.-.39*max(joint.x,joint.y));
}
else if(abs(M-${finish.plaster}.)<.5){ // 朱の組物の奥へ引いた、温かい白の壁。
 C=vec3(.84,.785,.676)*(.94+.11*vn(Q*1.3));
}
else if(abs(M-${finish.grille}.)<.5){ // 連子の奥の横桟。縦桟は焼成済みの立体にある。
 float course=vW.y/.30, d=abs(fract(course+.5)-.5)*.30, aa=clamp(fwidth(vW.y)*.55,.001,.06);
 float bar=(1.-smoothstep(.020-aa,.020+aa,d))*(1.-smoothstep(.08,.22,fwidth(vW.y)));
 C=mix(vec3(.19,.153,.113),vec3(.54,.255,.129),bar)*(.94+.12*vn(Q*3.));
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
 wn=normalize(wn+(ax*at.x+vec3(0.,at.y,0.))*(1.-smoothstep(.02,.20,e))*.9*k);} // 石の角は丸い
else if(M>14.5){ // 庶民の長屋の壁（今の版の heianRowWallPatch と同じ段）: 下から土台の石（25cm）→ 下見板（縦板・幅34cm）→ 土壁（むらと雨だれ）。柱は約2.2mおき、貫は板と土壁の境
 if(abs(wn.y)<.5){float u=Q.x,h=vH,sd=h21(floor(vW.xz/5.7)),bl=1.0+.25*sd,px2=1.-smoothstep(.3,1.,px/.34);
  float n1=vn(vec2(u*2.2,h*2.2)),n2=vn(vec2(u*11.,h*5.)),st=vn(vec2(u*7.,h*.4+sd*9.));
  vec3 plaster=vec3(.92+.16*n1-.06*n2-.10*st)*(1.-.12*(1.-smoothstep(bl,bl+.5,h)))*(1.-.18*smoothstep(2.2,2.8,h));
  float bi=floor(u/.34),bf=fract(u/.34);vec3 boards=vec3(.80,.66,.50)*(.62+.16*h21(vec2(bi,sd*17.)))*(.9+.14*vn(vec2(u*22.,h*1.2+bi)));boards*=mix(1.,.55+.45*step(.06,bf),px2);
  float si=floor(u/.52),sf=fract(u/.52);vec3 stone=vec3(.50,.48,.44)*(.7+.35*h21(vec2(si,sd*23.)))*(.8+.2*step(.05,sf));
  vec3 wf=mix(plaster,boards,step(.26,h)*(1.-step(bl,h)));wf=mix(wf,stone,1.-step(.26,h));
  float dp=abs(fract(u/2.2+sd)-.5)*2.2,post=(1.-step(.06,dp))*step(.26,h),beam=(1.-step(.05,abs(h-bl)))*step(.26,h);
  wf=mix(wf,vec3(.40,.31,.23)*(.9+.2*vn(vec2(h*6.,u*3.))),clamp(post+beam,0.,1.)*px2);
  C*=mix(vec3(.95),wf,px2*.9+.1);} else C*=.85;}
else if(M>11.5){C=mix(C*.62*(.78+.5*g1),vec3(.105,.055,.035)*(.8+.4*g1),1.-smoothstep(${(EAVES.reach * 0.8).toFixed(1)},${(EAVES.reach * 0.96).toFixed(1)},length(vW-cameraPosition)));} // 茅負（軒の板）。瓦の端は eaves.js が置く。それが見えない遠さでは瓦の色
else if(M>10.5){C*=.80+.45*g1;}
else if(M>9.5){float v=abs(wn.y)<.6?1.:0.,k=v*(1.-smoothstep(.1,.5,px/.30));float j=fract(Q.x/.30+.5*mod(floor(Q.y/.08),2.));C*=(.80+.45*g1)*mix(1.,(.93+.12*h21(vec2(floor(Q.x/.30),floor(Q.y/.08))))*(.84+.16*smoothstep(0.,.05,min(j,1.-j))),k);} // 熨斗瓦の継ぎ目
else if(M>8.5){C=mix(vec3(.38,.305,.20),vec3(.20,.21,.085),smoothstep(.35,.9,g1)*.3);}
if(uNight>.05&&M>4.5&&M<5.5){float on=step(.90,h21(floor(vW.xz/9.)));vec2 q=vec2(fract(Q.x/9.)*9.-4.5,Q.y-1.2);glow+=vec3(1.,.46,.14)*on*uNight*exp(-dot(q,q)*.9)*.5;}`;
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
  建物: dress(base({ side: 2 }), { paint: SURFACE, tile: true }),
  小物: dress(base()),
  // 丸瓦の列。iS=[軒からの距離, 線分の長さ]。36cm ごとの継ぎ目を描く
  丸瓦: dress(base(), {
    head: 'attribute vec2 iS;varying float vR;uniform vec3 uEye;',
    fhead: 'varying float vR;',
    // 描く距離の端では、少しずつ瓦の面から出てくる（一度に出ると、歩くたびに屋根の模様が動いて見えた）
    move: 'float rk=1.-smoothstep('+(EAVES.reach*.62).toFixed(1)+','+(EAVES.reach-1).toFixed(1)+',distance((modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz,uEye));P.xy*=vec2(.35+.65*rk,rk);P.y-=.05*(1.-rk);I=iS.x+iS.y*P.z;vR=dot(instanceMatrix[3].xz,instanceMatrix[0].xz)/.30;',
    paint: `float g1=fbm(vW.xz*.9+vW.y*.7),j=fract(vI/.36),k=1.-smoothstep(.05,.2,fwidth(vI));C*=.91+.18*mix(.5,h21(vec2(floor(vI/.36),floor(vR))),k);C*=mix(.96,.74+.24*smoothstep(0.,.05,min(j,1.-j)),k);C*=mix(.55,1.,smoothstep(-.01,.06,vL.y));C*=.78+.5*g1;C=mix(C,vec3(.10,.12,.06),smoothstep(.55,.8,fbm(vW.xz*.35+3.))*.35);`,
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
    if(id==20||id==21){float o=(id==20?1.:-1.)*sw*.5,y=P.y-.8;P.z+=-y*o*.9;}if(id>39){float o=(id==40||id==42?1.:-1.)*sw*.35;P.z+=-(P.y-1.32)*o;}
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
