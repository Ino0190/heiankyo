// 一棟の正面に部材を置く。u は桁行、v は下端からの高さ、out は外向き、寸法は m。
const oak=0x755640, end=0x9b7957, dark=0x49382c, shadow=0x352d28, iron=0x4a4338, red=0x9d4936;
const boards=[0x896749,0x826047,0x99775a,0x8a6950,0x92715a];
function frame(box,u,v,out,w,h,size,c) {
  for(const sign of [-1,1]) box(u+sign*(w-size)/2,v+h/2,out,size,h,.10,c);
  for(const y of [v+size/2,v+h-size/2]) box(u,y,out,w-2*size,size,.10,c);
}
function boardSlices(u,w,nominal,seed){
  const n=Math.max(2,Math.round(w/nominal)),step=w/n;
  const hash=i=>{
    const q=Math.sin(i*78.233+seed*19.647)*43758.5453;
    return q-Math.floor(q);
  };
  const cut=i=>i===0||i===n?i:i+.34*(hash(i)-.5);
  const spans=[];
  for(let i=0;i<n;i++){
    const a=cut(i),b=cut(i+1);
    spans.push([u-w/2+(a+b)*step/2,(b-a)*step,hash(i+71)]);
  }
  return spans;
}
function leaf(box,u,v,out,w,h,colors) {
  for(const [x,width,shade] of boardSlices(u,w,.23,u+out+h))
    box(x,v+h/2,out,width-.011,h,.048,colors[Math.floor(shade*colors.length)]);
}
function grille(box,u,v,out,w,h,redwood=false) {
  const trim=redwood?red:oak, size=Math.min(.105,h*.14);
  box(u,v+h/2,out,w,h,.036,shadow);
  const count=Math.max(3,Math.round(w/(redwood?.22:.16)));
  for(let i=1;i<count;i++) box(u-w/2+w*i/count,v+h/2,out+.043,.035,h-.06,.055,redwood?0x884737:end);
  box(u,v+h*.48,out+.066,w-.08,.043,.045,trim);
  frame(box,u,v,out+.094,w,h,size,trim);
  box(u,v-.015,out+.106,w+.13,.07,.19,trim);
}
function row(box,w,h,d,coarse) {
  const door=-w*.24, dw=w*.19, base=h*.08, dh=h*.70, face=d*.515;
  // 開き口の元の暗がりを残し、片側に見える板戸とその桟を納める。
  if(coarse) {
    box(door-dw*.175,base+dh/2,face+.06,dw*.65,dh,.048,oak);
    box(.22*w,.70*h,.513*d+.025,.20*w,.13*h,.06,0x514336);
    return;
  }
  const wall=d/2;
  for(const u of [-w/2+.075,0,w/2-.075]) box(u,h*.49,wall+.048,.13,h*.94,.14,oak);
  box(0,h-.19,wall+.08,w,.16,.17,dark);
  const ends=Math.max(4,Math.round(w/.62));
  for(let i=0;i<ends;i++) box(w*((i+.5)/ends-.5),h-.105,wall+d*.032,.075,.09,d*.076,end);
  frame(box,door,base,face+.038,dw+.12,dh+.07,.085,dark);
  const leafW=dw*.65,u=door-dw/2+leafW/2;
  leaf(box,u,base+.04,face+.06,leafW,dh-.04,boards);
  for(const f of [.24,.77]) box(u,base+dh*f,face+.10,leafW,.079,.048,oak);
  box(door,base+.035,face+.07,dw+.22,.08,.24,oak);
  grille(box,.22*w,.635*h,.513*d+.012,.2*w+.07,.13*h+.04);
}
function officer(box,w,h,d,grade,coarse) {
  // 既存の黒柱の割付に合わせる。中級の主屋は細い桟を二段にし、下級は腰高の一段窓。
  const bays=Math.min(8,Math.max(4,Math.round(w/5.5)+1))-1,span=w/bays;
  const face=d/2,head=h-.60, dw=Math.min(2.8,w*.18), dh=h*.58-.60, principal=d>6, upper=d>7.8;
  const at=face+.244, edge=upper?0x644936:oak;
  box(0,.12,face+.053,w,.18,.13,edge);
  box(0,head-.15,face+.08,w,.16,.17,edge);
  const skirt=upper?.69:.58, plaster=upper?0xd6cbbb:0xc5b49b;
  function infill(place,centre,span,hasDoor) {
    place(centre,(head+.04)/2,.013,span-.10,head-.04,.025,plaster,1);
    if(!coarse)for(const [u,width,shade] of boardSlices(centre,span,.30,span+centre+head)){
      if(!hasDoor || Math.abs(u)>dw/2+width/2)
        place(u,skirt/2+.09,.049,width-.012,skirt,.055,boards[Math.floor(shade*boards.length)]);
    }
    // 長押は戸口で切る。
    const left=centre-span/2,right=centre+span/2;
    for(const [a,b] of hasDoor?[[left,Math.min(right,-dw/2)],[Math.max(left,dw/2),right]]:[[left,right]]) {
      if(b-a>.08){
        if(coarse)place((a+b)/2,skirt/2+.09,.049,b-a,skirt,.055,oak);
        place((a+b)/2,skirt+.10,.081,b-a,.08,.10,edge);
      }
    }
  }
  const front=(u,v,out,sw,sh,sd,color,kind)=>box(u,v,face+out,sw,sh,sd,color,kind);
  const back=(u,v,out,sw,sh,sd,color,kind)=>box(-u,v,-face-out,sw,sh,sd,color,kind);
  for(let i=0;i<bays;i++) {
    const u=(i+.5)*span-w/2;
    infill(front,u,span,true); infill(back,u,span,false);
  }
  // 濡れ縁を受ける外桁と床束。束石の底を、各柱位置の地盤高に合わせる。
  for(const sign of [-1,1]) {
    const out=sign*(face+.51);
    box(0,-.315,out,w+1.18,.14,.17,dark);
    for(let i=0;!coarse && i<=bays;i++) {
      const u=span*i-w/2, foot=grade(u,out)-.04, stoneTop=Math.min(foot+.17,-.38);
      if(stoneTop>foot)box(u,(foot+stoneTop)/2,out,.38,stoneTop-foot,.36,0x928a78,1);
      if(-.33>stoneTop)box(u,(-.33+stoneTop)/2,out,.19,-.33-stoneTop,.21,dark);
    }
  }
  const leafW=dw*.486;
  for(const sign of [-1,1]) {
    const u=sign*dw*.25;
    leaf(box,u,.02,at,leafW,dh-.01,boards);
    for(const f of [.22,.78]) box(u,dh*f,at+.04,leafW,.075,.05,dark);
    box(sign*.13,dh*.50,at+.075,.045,.19,.075,iron);
  }
  frame(box,0,0,at+.06,dw+.16,dh+.09,.10,dark);
  for(let i=0;i<bays;i++) {
    const left=i*span-w/2+.32,right=left+span-.64;
    const a=right<=0?left:Math.max(left,dw/2+.33);
    const b=left>=0?right:Math.min(right,-dw/2-.33);
    if(b-a<1.05)continue;
    const u=(a+b)/2, ww=Math.min((b-a)*.75,principal?2.48:1.4), winH=Math.min(upper?1.19:.84,head*.41);
    const sill=Math.max(.34,head*.34);
    if(coarse) box(u,sill+winH/2,face+.08,ww,winH,.08,0x5b4735);
    else grille(box,u,sill,face+.075,ww,winH);
    if(upper && !coarse) {
      leaf(box,u,sill-.43,face+.032,ww-.10,.37,boards);
      box(u,sill-.43,face+.07,ww,.09,.08,edge);
    }
  }
  for(const sign of [-1,1]) {
    const side=(u,v,out,wide,high,deep,color,kind)=>box(sign*(w/2+out),v,-sign*u,deep,high,wide,color,kind);
    side(0,.12,.053,d,.18,.13,edge);
    side(0,head-.15,.08,d,.16,.17,edge);
    const bays=Math.min(6,Math.max(3,Math.round(d/4.8)+1))-1;
    const span=d/bays;
    for(let i=0;i<bays;i++) infill(side,(i+.5)*span-d/2,span,false);
    grille(side,-d/2+span/2,head*.34,.072,Math.min(span*.64,1.84),Math.min(.85,head*.40));
  }
}
function shrine(box,w,h,entrance) {
  const bays=Math.max(3,2*Math.round((w/2.6-1)/2)+1),span=w/bays;
  const stile=.13, sill=.16, top=h-.18;
  for(let i=0;i<bays;i++) {
    const u=(i+.5)*span-w/2;
    if(entrance && i===(bays-1)/2) {
      const doorW=span-.21, doorH=top-sill;
      for(const sign of [-1,1]){
        const x=u+sign*doorW/4;
        leaf(box,x,sill,.075,doorW*.49,doorH,[0x7a4b37,0x784833,0x82523a]);
        for(const f of [.16,.78]) box(x,sill+doorH*f,.126,doorW*.47,.09,.05,0x653d2d);
        for(const f of [.26,.68]) box(u+sign*(doorW*.42),sill+doorH*f,.151,doorW*.15,.076,.038,iron);
        box(u+sign*.15,sill+doorH*.46,.16,.046,.17,.07,iron);
      }
      frame(box,u,sill,.144,span-.06,doorH,.13,red);
    } else {
      leaf(box,u,sill,.042,span-.08,top-sill,[0xb39670,0xa88967,0xb89c78,0xae9271]);
      box(u,sill+(top-sill)*.35,.10,span-.08,.10,.09,0x875b41);
    }
    box(u-span/2+stile/2,h/2,.106,stile,h,.19,red);
    box(u-span/2+.12,h-.25,.14,.32,.14,.23,0x894934);
    box(u-span/2+.16,h-.145,.17,.45,.10,.28,red);
  }
  box(w/2-stile/2,h/2,.106,stile,h,.19,red);
  box(0,sill*.5,.11,w,sill,.20,0x81503c);
  box(0,h-.105,.12,w,.21,.22,red);
}
function templeDoor(box,w,h) {
  // 一枚の朱扉に鏡板と上下の桟。釘隠しは左右対称に並べる。
  leaf(box,0,.055,.035,w-.07,h-.11,[0x994633,0xa24a35,0x9d4634,0xa54e39]);
  frame(box,0,.04,.087,w-.045,h-.08,Math.min(.12,w*.095),0x803b2e);
  for(const f of [.19,.77]) {
    box(0,h*f,.105,w-.12,.10,.075,0x8a4031);
    for(const sign of [-1,1]) box(sign*w*.32,h*f,.156,.058,.058,.034,0x61503b);
  }
}
export function facadeParts([kind,x,z,y,yaw,w,h,d],emit,groundAt=()=>y-.60,coarse=false) {
  const c=Math.cos(yaw),s=Math.sin(yaw);
  const box=(u,v,out,width,height,depth,color,finish=0)=>{
    emit(x+c*u+s*out,y+v,z-s*u+c*out,c,s,width,height,depth,color,finish);
  };
  switch(kind) {
    case 'hallfloor': box(0,h/2,0,w,h,d,0x74553e,2); break;
    case 'body': row(box,w,h,d,coarse); break;
    case 'deck': officer(box,w,h,d,(u,out)=>groundAt(x+c*u+s*out,z-s*u+c*out)-y,coarse); break;
    case 'bars': grille(box,0,0,.012,w,h,true); break;
    case 'leaf': templeDoor(box,w,h); break;
    case 'sanctuary': case 'plankwall': shrine(box,w,h,kind==='sanctuary'); break;
  }
}
