// 御簾のひごと編み糸。vQ は横・縦の実寸(m)。
export const REED_WEAVE = `
  float reeds=vQ.y*78., thread=vQ.x*8.;
  float fine=1.-smoothstep(.18,.65,fwidth(reeds));
  float rib=.5+.5*cos(6.28318*reeds);
  float yarn=(1.-smoothstep(.035,.075,abs(fract(thread+.5)-.5))) * (1.-smoothstep(.18,.55,fwidth(thread)));
  float bundle=vQ.y*18.;
  float band=(.62*cos(6.28318*bundle)+.38*cos(6.28318*(bundle*.47+.23)))
             *(1.-smoothstep(.32,.85,fwidth(bundle)));
  C*=(1.+.22*fine*(rib-.5)+.18*band)*(1.-.16*yarn);
`;
export const REED_LIGHT = `
  float streak=vn(vec2(vQ.x*7.2,floor(reeds)*.31));
  float knots=vn(vec2(vQ.x*13.2+floor(reeds)*.083,floor(reeds)*.19));
  C*=1.+fine*(.20*(streak-.5)-.22*smoothstep(.68,.9,knots));
  float back=max(0.,dot(normalize(vW-cameraPosition),uSun))*max(0.,uSun.y);
  glow+=C*uSunC*back*.16*(.65+.35*rib);
`;
