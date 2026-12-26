export const NOISE = /* glsl */ `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 h22(vec2 p){ float n=h21(p); return vec2(n,h21(p+n+7.13)); }
float h31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
float vn2(vec2 p,vec2 per){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  #define W(o) h21(mod(i+o,per)+.37)
  return mix(mix(W(vec2(0,0)),W(vec2(1,0)),f.x),mix(W(vec2(0,1)),W(vec2(1,1)),f.x),f.y);
  #undef W
}
float fbm2(vec2 p,vec2 per,int o){ float a=.5,s=0.,n=0.; for(int i=0;i<8;i++){ if(i>=o)break; s+=a*vn2(p,per); n+=a; p*=2.; per*=2.; a*=.5; } return s/n; }
float vn3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm3(vec3 p){ return vn3(p)*.5+vn3(p*2.03+7.)*.25+vn3(p*4.1+3.)*.125+vn3(p*8.3)*.0625; }
// F1, F2 and cell id of a tileable Voronoi
vec3 voro(vec2 p,vec2 per,float jit){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.,id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 o=vec2(x,y); vec2 c=mod(i+o,per); vec2 r=o+mix(vec2(.5),h22(c+.5),jit)-f; float d=dot(r,r);
    if(d<a){b=a;a=d;id=h21(c+3.7);} else if(d<b)b=d; }
  return vec3(sqrt(a),sqrt(b),id); }
`;
