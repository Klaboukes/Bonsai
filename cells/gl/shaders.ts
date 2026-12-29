const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
`;
export const NOISE = `
float h1(float n){return fract(sin(n)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n2(p);p=p*2.03+17.;a*=.5;}return s;}
float fbm3(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n3(p);p=p*2.03+17.;a*=.5;}return s;}
vec3 hsv(float h,float s,float v){return v*mix(vec3(1),clamp(abs(fract(h+vec3(1,2./3.,1./3.))*6.-3.)-1.,0.,1.),s);}
`;
const FRAMEBLOCK = `uniform mat4 VP; uniform vec3 eye; uniform vec4 clip; uniform int lens; uniform float sunk; uniform vec2 mid[48];
// A cut follows the middle of the trunk, which stands every 10 mm in mid: how far a place lies in front of it.
float past(vec3 p){ float k=clamp((p.y+60.)/10.,0.,46.99); int i=int(k); vec2 m=mix(mid[i],mid[i+1],k-float(i)); return dot(p-vec3(m.x,0.,m.y),clip.xyz)-clip.w; }
// Rain and years wash the soil away from the foot of the tree, and its upper roots come to light.
float worn(vec2 p){ return sunk*exp(-dot(p,p)/3000.); }
`;

/** The colour of every cell, worked out once when the tree or the lens changes, and kept beside it: it is the same all over a cell, and costly to find. */
export const tintVS = HEAD + NOISE + `
layout(location=1) in vec3 p; layout(location=2) in vec3 n; layout(location=5) in vec4 a; layout(location=6) in vec4 b; uniform vec3 young, old, deep, shootc; uniform vec4 bk; uniform int lens; flat out uint tint;
void main(){ vec3 N=normalize(n); int kd=int(b.y*255.+.5); bool torn=kd>=8; kd&=7; bool root=kd>=4; kd&=3; float cork=a.y*6., age=a.z*a.z*60.;
  // Colour: a green or red shoot turns to bark in some years; in cracks lies young cork.
  float bark=clamp(cork/bk.x,0.,1.), woody=smoothstep(.35,2.6,age), oldy=smoothstep(2.,14.,age+bark*11.); vec3 c=mix(shootc,young,smoothstep(.1,.7,age)); c=mix(c,mix(young,old,oldy),woody);
  float crack=sqrt(oldy)*bk.w*max(torn?1.:0.,.7*(1.-smoothstep(.1,.34,bark))); c=mix(c,deep,crack*.85); c*=.86+.28*b.x;
  float patchy=fbm3(p*.055+3.), stain=fbm3(p*vec3(.05,.016,.05)+30.); c=mix(c,c*vec3(1.16,1.1,1.0)+.012,smoothstep(.45,.7,patchy)*oldy*.8); c*=mix(1.,.66+.5*smoothstep(.3,.62,stain),oldy); float moss=smoothstep(.56,.75,fbm3(p*vec3(.04,.03,.04)+9.))*smoothstep(70.,4.,p.y)*oldy*smoothstep(-.3,.5,N.y+.35); c=mix(c,vec3(.13,.2,.045)*(.7+.6*b.x),moss*.65);
  float lichen=smoothstep(.68,.72,fbm3(p*.11+40.)+.3*(fbm3(p*.9+11.)-.5))*oldy; c=mix(c,vec3(.46,.49,.4)*(.8+.3*b.x),lichen*.4);
  // What of a root lies above the soil has bark like the stem.
  if(root&&kd==0){ vec3 bare=c; c=mix(vec3(.62,.5,.34),c*vec3(.74,.7,.66)*(.8+.45*fbm3(p*vec3(.3,.9,.3))),smoothstep(1.,6.,age)); c=mix(c,bare,smoothstep(-9.,-3.5,p.y)*smoothstep(3.,8.,age)); }
  if(kd==1){ float r=length(vec2(b.x,0.)); c=mix(vec3(.5,.36,.22),mix(vec3(.3,.26,.21),mix(vec3(.34,.3,.25),vec3(.44,.41,.36),bk.z),smoothstep(3.,9.,age)),smoothstep(0.,2.,age))*(.8+.14*sin(b.z*60.)+.1*b.x); }
  if(kd==1&&a.x*2.<.55) c=mix(old,vec3(.2,.13,.08),.6)*(.6+.35*b.x);
  if(kd==1&&root) c=vec3(.085,.055,.032)*(.7+.6*b.x);
  if(kd==2) c=vec3(.25,.14,.07)*(.7+.6*b.x); if(kd==3){ c=root?vec3(.8,.72,.52):mix(shootc*1.1,young*1.25,.5); }
  vec3 L=c; if(lens==1){ L= kd==1?vec3(.75,.6,.42): root?mix(vec3(.75,.45,.2),vec3(.9,.75,.5),b.x): kd==3?vec3(.95,.85,.3): mix(mix(vec3(.25,.5,.16),vec3(.5,.7,.25),b.x),mix(vec3(.55,.28,.14),vec3(.78,.5,.3),b.x),smoothstep(.2,3.,age)); }
  if(lens==2){ float f=b.z; L=f<.02?vec3(.05,.06,.1):mix(mix(vec3(.05,.12,.4),vec3(.1,.75,.65),smoothstep(.05,.4,f)),mix(vec3(.95,.8,.2),vec3(1.,.25,.1),smoothstep(.7,1.,f)),smoothstep(.35,.7,f)); }
  if(lens==3) L=mix(vec3(.95,.9,.35),mix(vec3(.2,.6,.4),vec3(.2,.1,.4),smoothstep(5.,30.,age)),smoothstep(.0,5.,age)); if(lens==4) L=hsv(b.w*.996,.62,.8)*(.75+.35*b.x);
  uvec3 e=uvec3(sqrt(clamp(L,0.,1.))*255.+.5); tint=e.x|e.y<<8|e.z<<16; gl_Position=vec4(2,2,2,1); gl_PointSize=1.;
}`;
export const noFS = HEAD + `void main(){}`;

/** A cell of the sheet: a small patch, bent as the stem is bent under it. MODE 0 depth and colour, 1 adding up, 2 shadow. */
export const cellVS = HEAD + NOISE + FRAMEBLOCK + `
layout(location=0) in vec2 q; layout(location=1) in vec3 p; layout(location=2) in vec3 n; layout(location=3) in vec3 g; layout(location=4) in float k; layout(location=5) in vec4 a; layout(location=6) in vec4 b; layout(location=7) in vec4 tint; layout(location=8) in vec3 size;
uniform vec4 bk; uniform float push, body;
out vec3 vN, vP, vC, vG; out vec2 vQ; out vec4 vM; flat out vec4 vI; flat out int vK;
void main(){
  vec3 N=normalize(n), G=normalize(g-N*dot(g,N)), T=cross(G,N); int kd=int(b.y*255.+.5); bool torn=kd>=8; kd&=7; bool root=kd>=4; kd&=3; float wide=a.x*2., cork=a.y*6., age=a.z*a.z*60.;
  float hu=wide*1.12, hv=1.9*.92; if(kd==1){hu=.62;hv=.62;} if(kd==2){hu=.62;hv=.62;} if(kd==3){hu=wide*.95;hv=wide*1.1;}
  hu*=size.x*255./16.; hv*=size.y*255./16.;
  float skin=size.z*6., K=max(k,0.); K=K/(1.+K*skin); hu*=1.+k*skin*.8; if(body>.0){hu*=mix(1.,.5,body);hv*=mix(1.,.56,body);}
  float s=clamp(q.x*hu*K,-1.45,1.45), R=K>.004?1./K:0.; vec3 off=K>.004?T*sin(s)*R+N*(cos(s)-1.)*R:T*q.x*hu;
  if(kd==3){ float v=q.y*hv; off+=G*v-N*v*v*.35/(wide*size.y*255./16.); } else off+=G*q.y*hv;
  vec3 P=p+N*skin+off; vN=normalize(N*cos(s)+T*sin(s)*(K>.004?1.:0.)+(kd==3?G*q.y*.8:vec3(0))); vG=G; vQ=q; vP=P;
  float bark=clamp(cork/bk.x,0.,1.), oldy=smoothstep(2.,14.,age+bark*11.), crack=torn?oldy*bk.w:0.; vec3 L=tint.rgb*tint.rgb;
  // Seen from within, through a hole: the dry wall of a hollow, not the back of the bark.
  if(kd==0&&dot(N,eye-p)<-.3*length(eye-p)){ vN=-vN; L=vec3(.16,.115,.075)*(.7+.6*b.x); }
  vC=L; vM=vec4(a.w,cork,oldy,root?1.:0.); vI=vec4(b.x,crack,b.z,wide); vK=kd; if(clip.w<1e8&&past(p)>0.) {gl_Position=vec4(2,2,2,1);return;}
  gl_Position=VP*vec4(P+normalize(eye-P)*push,1.);
}`;
/** Fine relief below the size of a cell: fibres and pits of cork, in place in the wood. */
const RELIEF = `float relief(vec3 P,vec3 G,float oldy){ vec3 s=P-G*dot(P,G)*.72; return (n3(s*2.3)*.5+n3(s*5.1+7.)*.3+n3(s*11.+3.)*.2-.5)*mix(.05,.3,oldy); }`;
export const cellFS = HEAD + NOISE + `in vec3 vN, vP, vC, vG; in vec2 vQ; in vec4 vM; flat in vec4 vI; flat in int vK; uniform float body; uniform int lens; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;` + RELIEF + `
void main(){ float r=dot(vQ,vQ); if(body>0.){ vec2 e=pow(abs(vQ),vec2(3.)); r=e.x+e.y; } if(r>(body>0.?1.:.8)) discard; vec3 N=normalize(vN),G=normalize(vG),T=cross(G,N); vec3 c=vC;
  if(body>0.){ N=normalize(N+T*vQ.x*abs(vQ.x)*1.1*body+G*vQ.y*abs(vQ.y)*vQ.y*vQ.y*1.4*body); c*=1.-.45*smoothstep(.55,1.,r); }
  o0=vec4(sqrt(clamp(c,0.,1.)),(body>0.?2.:1.)/8.); o1=vec4(N,.78); o2=vec4(0.,vM.x,.25,lens==2?vI.z*.8:0.); }`;
export const cellAddFS = HEAD + NOISE + `in vec3 vN, vP, vC, vG; in vec2 vQ; in vec4 vM; flat in vec4 vI; flat in int vK; uniform float near; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;` + RELIEF + `
void main(){ float r=dot(vQ,vQ); if(r>1.) discard; float w=(1.-r); w*=w; w=mix(w,w*w*w*w,near)*(1.+2.2*vI.y)+1e-4; vec3 G=normalize(vG); float oldy=vM.z*(1.-vM.w*.4), h=vM.y+relief(vP,G,vK==0?oldy:vK==1?.8:.1)-near*r*.1*(.4+oldy); vec3 c=vC*(1.+relief(vP*1.7,G,1.)*.9*mix(.35,1.,oldy)); if(vK==1){ vec3 s=vP-G*dot(vP,G)*.93; float f=n3(s*1.5)*.6+n3(s*3.7+5.)*.4; c*=.5+f; h+=(f-.5)*.5; } // The grain of bare wood.
  o0=vec4(normalize(vN)*w,w); o1=vec4(c*w,vM.x*w); o2=vec4(h*w,mix(.55,.88,oldy)*w,(vK==3?.5:.2)*w,vI.z*w); }`;
export const shadeFS = HEAD + `in vec2 vQ; void main(){ if(dot(vQ,vQ)>.8) discard; }`;

/** Leaves: the tissue grown in leaf.ts, laid over a blade that folds and droops. */
// The first two leaves of a maple (e.x = 2) are drawn as plain straps.
export const leafVS = HEAD + NOISE + FRAMEBLOCK + `
layout(location=0) in vec2 q; layout(location=1) in vec3 p; layout(location=2) in vec3 d; layout(location=3) in vec3 up; layout(location=4) in vec4 s; layout(location=5) in vec4 h; layout(location=6) in vec2 e;
uniform vec4 frame; uniform float droop; uniform vec3 green[3], autumn[4], spring; uniform int nautumn;
out vec3 vN,vT,vP,vC,vC2; out vec2 vU; out vec4 vM; flat out float vF;
void main(){
  float size=s.x, hue=h.x, lit=h.y, old=h.z, fall=h.w; bool down=e.x>.5&&e.x<1.5; vec3 D=normalize(d); float hang=down?0.:droop*(.7+.6*h1(hue*91.)); vec3 stalk=p+D*s.y*.55+normalize(D+vec3(0,.15-hang*.3,0))*s.y*.45;
  vec3 A=normalize(D*vec3(1,.45,1)+vec3(0,-hang*(.5+.7*h1(hue*17.)),0)+.35*(vec3(h1(hue*3.1),h1(hue*5.3),h1(hue*7.7))-.5)); vec3 U=normalize(up-A*dot(up,A)), S=cross(A,U);
  vec2 l=frame.xy+(q*.5+.5)*frame.z; if(e.x>1.5&&nautumn>3) l=vec2(q.x*.13,(q.y*.5+.5)*.97); vec2 lu=(l-frame.xy)/frame.z; float curl=.25+.5*h1(hue*43.)+(down?.8:0.)+fall*.35, f=mix(1.35,0.,smoothstep(0.,.35,old)); float x=l.x,y=l.y, rr=length(l);
  float z=-curl*rr*rr*.42+abs(x)*(.18+f*.9)*(1.-rr*.3)+.035*sin(x*14.+hue*30.)*rr+.03*sin(y*11.+hue*50.); vec3 dzx=vec3(1.,0.,-curl*.84*x+sign(x)*(.18+f*.9)*(1.-rr*.3)+.035*14.*cos(x*14.+hue*30.)*rr), dzy=vec3(0.,1.,-curl*.84*y+.33*cos(y*11.+hue*50.));
  x*=mix(.45,1.,smoothstep(0.,.35,old)); vec3 P=stalk+(S*x+A*y+U*z)*size; vN=normalize(cross(S*dzx.x+U*dzx.z,A*dzy.y+U*dzy.z)); if(dot(vN,U)<0.)vN=-vN; vT=S; if(down) P.y-=worn(p.xz); vP=P; vU=(vec2(mod(s.z,4.),floor(s.z/4.))+lu)/vec2(4.,2.); vF=fall;
  int gi=int(hue*2.999); vec3 g=green[gi]*(.85+.3*h1(hue*77.)); g*=mix(vec3(.62,.8,.95),vec3(1.22,1.1,.88),smoothstep(.2,.95,lit)); g=mix(mix(spring,g,.35),g,smoothstep(.1,.55,old)); if(e.x>1.5) g=mix(g,vec3(.25,.42,.1),.6); int ai=nautumn>3?(lit*.8+h1(hue*31.)*.7<.62?2:int(h1(hue*31.)*3.999)):int(h1(hue*31.)*float(nautumn)-.001); vec3 au=mix(autumn[ai],autumn[int(h1(floor(p.x*.02)+floor(p.y*.025)*7.+floor(p.z*.02)*13.)*float(nautumn)-.001)],.5);
  if(down) au=mix(au,vec3(.3,.13,.05),.25+.4*h1(hue*5.)); vC=g; vC2=au; vM=vec4(lit,hue,old,down?1.:0.); if((down&&sunk<0.)||(clip.w<1e8&&past(p)>0.)) {gl_Position=vec4(2,2,2,1);return;} gl_Position=VP*vec4(P,1.);
}`;
export const leafFS = HEAD + NOISE + `in vec3 vN,vT,vP,vC,vC2; in vec2 vU; in vec4 vM; flat in float vF; uniform vec3 eye; uniform int lens; uniform sampler2D t0,t1; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
void main(){ vec4 a=texture(t0,vU); if(a.a<.5) discard; vec4 b=texture(t1,vU); vec3 N=normalize(vN),V=normalize(eye-vP); bool back=dot(N,V)<0.; vec3 T=normalize(vT-N*dot(vT,N)),B=cross(N,T); vec2 sl=(b.xy-.5)*vec2(1,1); vec3 M=normalize(N-T*sl.x*.55*(back?-1.:1.)-B*sl.y*.55*(back?-1.:1.)); if(back) M=-M;
  float turn=smoothstep(b.w-.12,b.w+.12,vF*1.35-.12); vec3 c=mix(vC,vC2,turn); c=mix(c,mix(c*vec3(1.5,1.35,1.3)+.02,c*vec3(1.1,.8,.7),turn),a.g*.55); c*=(.88+.24*a.r)*(1.-a.b*.16); if(back) c=mix(c,vec3(dot(c,vec3(.33)))+c*.5,.35); if(vM.w>.5) c*=.8;
  if(lens==1){ c=mix(vec3(.2,.45,.1),vec3(.45,.7,.2),a.r); c*=1.-a.b*.75; c=mix(c,vec3(.8,.85,.5),a.g*.7);} if(lens==2){ c=mix(vec3(.02,.05,.12),vec3(.1,.8,.6),a.g)*(1.-a.b*.5); } if(lens==4||lens==3) c=mix(c,vec3(dot(c,vec3(.33))),.6);
  o0=vec4(sqrt(clamp(c,0.,1.)),3./8.); o1=vec4(M,mix(.42,.6,vF)); o2=vec4(.85*(1.-a.g*.5),vM.x,.5,lens==2?a.g*.35:0.); }`;
export const leafShadeFS = HEAD + `in vec2 vU; uniform sampler2D t0; void main(){ if(texture(t0,vU).a<.5) discard; }`;

/** Needles in pairs, and the stalks of broad leaves: thin three-sided blades. */
export const stalkVS = HEAD + NOISE + FRAMEBLOCK + `
layout(location=0) in vec3 q; layout(location=1) in vec3 p; layout(location=2) in vec3 d; layout(location=3) in vec3 up; layout(location=4) in vec4 s; layout(location=5) in vec4 h; layout(location=6) in vec2 e;
uniform int needle; uniform float droop; uniform vec3 green[3],autumn[4],spring,stalkc; out vec3 vN,vP,vC; out vec4 vM; out vec2 vU;
void main(){ float hue=h.x; vec3 D=normalize(d),U=normalize(up-D*dot(up,D)),S=cross(D,U); bool down=e.x>.5&&e.x<1.5; float u=q.y, side=q.z; vec3 P,N; vec3 c; float w;
  if(needle==1){ float a=e.y, sp=(.05+.07*h1(hue*9.))*(side*2.-1.); vec3 X=S*cos(a)+U*sin(a), A=normalize(D+X*sp), Y=cross(A,X); w=.42*(1.-.75*smoothstep(.82,1.,u)); float len=s.x*(.86+.28*h1(hue*33.+side)); vec3 bend=(U*.10+vec3(0,.12,0))*u*u*len*(h1(hue*51.)*1.2-.1); P=p+A*u*len+bend; N=X*cos(q.x*6.2831853)+Y*sin(q.x*6.2831853); P+=N*w; int gi=int(hue*2.999); c=green[gi]*(.8+.4*h1(hue*77.)); c=mix(mix(spring,c,.4),c,smoothstep(.1,.9,h.z)); c=mix(c,autumn[0],h.w*.95); c=mix(c*vec3(1.6,1.5,1.2),c,smoothstep(0.,.12,u)); }
  else { float hang=down?0.:droop*(.7+.6*h1(hue*91.)); w=mix(.34,.2,u)*sqrt(clamp(s.x/22.,.15,1.2)); vec3 m=p+D*s.y*.55, z=m+normalize(D+vec3(0,.15-hang*.3,0))*s.y*.45; P=mix(p,z,u)+(m-(p+z)*.5)*4.*u*(1.-u)*.5; N=S*cos(q.x*6.2831853)+U*sin(q.x*6.2831853); P+=N*w; c=mix(stalkc,vec3(.4,.05,.04),h.w); if(side>.5) P=vec3(1e5); if(down) P.y-=worn(p.xz); }
  vN=N; vP=P; vC=c; vM=vec4(h.y,hue,h.z,u); vU=vec2(q.x,u); if((down&&sunk<0.)||(clip.w<1e8&&past(p)>0.)) {gl_Position=vec4(2,2,2,1);return;} gl_Position=VP*vec4(P,1.); }`;
export const stalkFS = HEAD + NOISE + `in vec3 vN,vP,vC; in vec4 vM; in vec2 vU; uniform int needle,lens; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; void main(){ vec3 c=vC; if(needle==1){ float files=abs(fract(vU.x*9.)-.5)*2., rows=fract(vU.y*46.+floor(vU.x*9.)*.37); c*=.88+.2*smoothstep(.2,.6,files); if(lens==1){ c=mix(vec3(.2,.45,.2),vec3(.4,.65,.25),h2(vec2(floor(vU.x*9.),floor(vU.y*46.+floor(vU.x*9.)*.37)+vM.y*91.))); c*=smoothstep(0.,.25,files)*smoothstep(0.,.12,rows)*.7+.3; } } o0=vec4(sqrt(c),4./8.); o1=vec4(normalize(vN),.45); o2=vec4(needle==1?.45:.3,vM.x,.5,0.); }`;
export const plainFS = HEAD + `void main(){}`;

/** Wood inside: every cell a small box, flattened against the plane of the cut. */
export const woodVS = HEAD + FRAMEBLOCK + `layout(location=0) in vec3 q; layout(location=1) in vec3 p; layout(location=2) in vec3 n; layout(location=3) in vec3 g; layout(location=4) in vec2 t; uniform float now, size; uniform vec3 early,late,heart; out vec3 vP,vN,vC; out vec3 vQ;
void main(){ vec3 N=normalize(n),G=normalize(g-N*dot(g,N)),T=cross(G,N); vec3 P=p+T*q.x*.40*size+G*q.y*1.0*size+N*(q.z*.2-.1)*size; float d=past(P); if(d>0.) P-=clip.xyz*d; vQ=q; vP=P; vN=d>-.02?clip.xyz:normalize(N*q.z+T*q.x*.5+G*q.y*.3);
 float s=fract(t.x), ageR=now-t.x; vec3 c=mix(early,late,smoothstep(.5,.66,s)); float h=fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5); c=mix(c,heart*(.9+.2*step(.5,s)),smoothstep(14.,24.,ageR)*.6); c*=.86+.28*h; if(lens==3) c=mix(vec3(.95,.9,.35),mix(vec3(.2,.6,.4),vec3(.2,.1,.4),smoothstep(5.,30.,ageR)),smoothstep(0.,5.,ageR))*(.8+.3*h); vC=c; gl_Position=VP*vec4(P,1.); }`;
export const woodFS = HEAD + `in vec3 vP,vN,vC,vQ; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; void main(){ float e=max(abs(vQ.x),max(abs(vQ.y),abs(vQ.z))); vec3 c=vC; o0=vec4(sqrt(c),2./8.); o1=vec4(normalize(vN),.8); o2=vec4(0.,1.,.2,0.); }`;

/** Pot, soil, table, stand, moss. */
export const plainVS = HEAD + FRAMEBLOCK + `layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in float m; out vec3 vP,vN; flat out int vK; void main(){ vP=p;vN=n;vK=int(m+.5); if(vK==1&&sunk>0.){ float w=worn(p.xz); vP.y-=w; vN=normalize(n-vec3(p.x,0.,p.z)*w/1500.); } gl_Position=VP*vec4(vP,1.); }`;
export const thingFS = HEAD + NOISE + `in vec3 vP,vN; flat in int vK; uniform vec3 eye,glaze,glaze2; uniform float gloss; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
vec3 wood(vec2 p,vec3 a,vec3 b,out float hh){ float plank=floor(p.y/86.); p.x+=h1(plank*7.)*900.; float gy=p.y+7.*fbm(vec2(p.x*.006,p.y*.03)+plank*9.); float rings=fbm(vec2(p.x*.0035,gy*.11+plank*31.)); float line=smoothstep(.35,.65,fract(rings*7.)); float fib=n2(vec2(p.x*.05,p.y*2.3)); float pore=smoothstep(.72,.9,n2(vec2(p.x*.09,p.y*1.6+9.))); hh=line*.25+fib*.3-pore*.8; float seam=smoothstep(.0,.8,abs(fract(p.y/86.)-.0)*86.)*smoothstep(0.,.8,(1.-fract(p.y/86.))*86.); hh-=2.*(1.-seam); return mix(a,b,.55*line+.25*fib+.25*h1(plank*3.))*(1.-.35*pore)*(.25+.75*seam); }
void main(){ vec3 N=normalize(vN),c=vec3(.5); float rough=.6,spec=.3,amb=1.,tr=0.; vec3 P=vP;
  if(vK==0){ float ang=atan(P.z/1.0,P.x*.7); float f=fbm3(P*.03),g=fbm3(P*.16+5.); float y=clamp((P.y+66.)/62.,0.,1.); c=mix(glaze,glaze2,smoothstep(.25,.8,y*.75+f*.6-.15)); c*=.82+.36*g; float drip=fbm(vec2(ang*9.,P.y*.02)); c=mix(c,glaze2*1.15,smoothstep(.55,.75,drip)*y*.4); float crz=smoothstep(.02,.0,abs(n3(P*.35)-.5))*.12; c*=1.-crz; N=normalize(N+(vec3(n3(P*.09),n3(P*.09+9.),n3(P*.09+21.))-.5)*.14*(1.-gloss*.4)+(vec3(n3(P*.9),n3(P*.9+9.),n3(P*.9+21.))-.5)*mix(.35,.03,gloss)); float edge=smoothstep(-6.,-1.,P.y); c=mix(c,c*vec3(1.25,1.12,.95)+.03,edge*.35); rough=mix(.75,.16,gloss)+g*.1; spec=mix(.2,1.,gloss); }
  if(vK==1){ float a=fbm(P.xz*.09),b=n2(P.xz*.9),d=n2(P.xz*2.7); c=mix(vec3(.10,.062,.038),vec3(.21,.135,.085),b*.6+d*.4)*(.7+.6*a); float grit=smoothstep(.8,.86,n2(P.xz*1.35+40.)); c=mix(c,vec3(.36,.29,.22),grit*.7); N=normalize(N+vec3(n2(P.xz*1.4)-.5,0.,n2(P.xz*1.4+30.)-.5)*1.3); rough=.95;spec=.1; }
  if(vK==2){ float h; c=wood(P.xz+vec2(0.,40.),vec3(.155,.1,.063),vec3(.25,.168,.108),h); float e=.6; float hx,hy; wood(P.xz+vec2(e,40.),vec3(0),vec3(0),hx); wood(P.xz+vec2(0.,40.+e),vec3(0),vec3(0),hy); N=normalize(N+vec3(h-hx,0.,h-hy)*.35); rough=.5+.12*h; spec=.35; }
  if(vK==3){ float h; vec2 q=abs(N.y)>.5?P.xz:P.xy; c=wood(q*vec2(1.,1.1)+vec2(300.,400.),vec3(.045,.024,.016),vec3(.095,.05,.03),h); rough=.34; spec=.6; }
  if(vK==4){ c=vec3(.2,.1,.06)*(.8+.4*n3(P*.3)); rough=.85; }
  o0=vec4(sqrt(clamp(c,0.,1.)),5./8.); o1=vec4(N,rough); o2=vec4(tr,1.,spec,0.); }`;
export const mossVS = HEAD + NOISE + FRAMEBLOCK + `layout(location=0) in vec3 q; layout(location=1) in vec4 p; layout(location=2) in vec3 n; out vec3 vN,vC; out float vH; void main(){ float r=h1(p.w*91.)*6.283,s=(.75+.7*h1(p.w*37.))*2.1; mat2 R=mat2(cos(r),-sin(r),sin(r),cos(r)); vec3 l=q; l.xz=R*l.xz; vec3 P=p.xyz+(l*vec3(1.1,.85,1.1))*s-vec3(0.,worn(p.xz),0.); vN=normalize(vec3(l.x*1.1,.8,l.z*1.1)+n*.6); vH=q.y; float d=fbm(p.xz*.045); vC=mix(vec3(.045,.07,.017),vec3(.14,.17,.05),h1(p.w*13.)*.45+d*.75)*mix(.35,1.15,q.y)*(.72+.56*fbm(p.xz*.018+3.)); vC=mix(vC,vec3(.19,.155,.06)*(.4+.6*q.y),smoothstep(.5,.72,fbm(p.xz*.03+20.))*.6); gl_Position=VP*vec4(P,1.); }`;
export const mossFS = HEAD + `in vec3 vN,vC; in float vH; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; void main(){ o0=vec4(sqrt(vC),6./8.); o1=vec4(normalize(vN),.8); o2=vec4(.5,mix(.45,1.,vH),.15,0.); }`;

export const fullVS = HEAD + `out vec2 uv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); uv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;
/** Light: sun with a soft shadow, sky, near darkness between things, light through leaves, gloss. */
export const lightFS = HEAD + NOISE + `in vec2 uv; out vec4 o; uniform sampler2D g0,g1,g2,gd,c0,c1,c2; uniform sampler2DShadow sh; uniform mat4 iVP,VP,SM; uniform vec3 eye,sun,sunc,sky,gnd,bgA,bgB,bgC,bok; uniform vec2 res; uniform float frame,still,dusk,relief,far; uniform int lens; uniform vec4 clip;
vec3 at(vec2 u,float d){ vec4 p=iVP*vec4(vec3(u,d)*2.-1.,1.); return p.xyz/p.w; }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
vec3 env(vec3 d,float r){ float y=d.y; vec3 c=mix(gnd,sky,smoothstep(-.25-r*.4,.35+r*.5,y)); float w=smoothstep(.55+r*.1,.8,dot(d,normalize(vec3(-.65,.55,.52)))); float f=smoothstep(.75,.9,dot(d,normalize(vec3(.8,.35,.45)))); return c+sunc*(w*.5+f*.12)*(1.-r*.6); }
vec3 back(vec2 u){ vec2 p=(u-.5)*vec2(res.x/res.y,1.); vec3 c=mix(bgB,bgA,smoothstep(-.25,.45,p.y+.12*fbm(p*2.+3.))); c=mix(c,bgC,smoothstep(.12,-.32,p.y)*.8); c*=.8+.4*fbm(p*1.3+8.); for(int i=0;i<34;i++){ float k=float(i); vec2 q=vec2(h1(k*3.1)-.5,h1(k*7.7)*.62-.06)*vec2(2.3,1.); float r=.035+.055*h1(k*1.9),d=length(p-q); float e=smoothstep(r*1.25,r*.35,d); c+=bok*e*(.012+.05*h1(k*5.3)); } return c*(1.-.35*dot(p,p)); }
void main(){ float d=texture(gd,uv).r; ivec2 px=ivec2(gl_FragCoord.xy); if(d>=1.){ o=vec4(back(uv),1.); return; }
  vec4 A=texelFetch(g0,px,0),B=texelFetch(g1,px,0),C=texelFetch(g2,px,0); int m=int(A.a*8.+.5); vec3 alb=A.rgb*A.rgb,N=normalize(B.xyz); float rough=B.w,tr=C.r,vis=C.g,spec=C.b,glow=C.a; vec3 P=at(uv,d),V=normalize(eye-P); vec3 geo=N;
  if(m==1){ vec4 a=texelFetch(c0,px,0); if(a.w>.004){ vec4 b=texelFetch(c1,px,0),c=texelFetch(c2,px,0); float iw=1./a.w; N=normalize(a.xyz); alb=b.rgb*iw; vis=b.a*iw; rough=c.g*iw; spec=c.b*iw; geo=N; if(lens==2) glow=c.a*iw*.8;
      // Relief from the thickness of the cork: how it changes from pixel to pixel.
      vec4 ax=texelFetch(c0,px+ivec2(1,0),0),ay=texelFetch(c0,px+ivec2(0,1),0); float dx=texelFetch(gd,px+ivec2(1,0),0).r,dy=texelFetch(gd,px+ivec2(0,1),0).r; vec3 X=at(uv+vec2(1./res.x,0.),dx)-P,Y=at(uv+vec2(0.,1./res.y),dy)-P; float lim=4.*length(P-eye)/res.y+.6; if(ax.w>.004&&ay.w>.004&&length(X)<lim&&length(Y)<lim){ float h=c.r*iw,hx=texelFetch(c2,px+ivec2(1,0),0).r/ax.w-h,hy=texelFetch(c2,px+ivec2(0,1),0).r/ay.w-h; vec3 R1=cross(Y,N),R2=cross(N,X); float dt=dot(X,R1); vec3 gr=sign(dt)*(hx*R1+hy*R2)*relief; vec3 M=abs(dt)*N-gr; float l=length(M); if(l>0.){ M/=l; N=normalize(mix(N,M,.85)); } alb*=clamp(1.-(hx*hx+hy*hy)*.0,.5,1.); } } }
  if(dot(N,V)<0.&&m!=3) N=normalize(N-V*dot(N,V)*1.02);
  float j=fract(ign(gl_FragCoord.xy)+frame*.61803399), j2=fract(ign(gl_FragCoord.xy+17.3)+frame*.7548777);
  // Sun.
  float nl=dot(N,sun); vec3 q=P+geo*.55+sun*.35; vec4 s=SM*vec4(q,1.); s.xyz=s.xyz*.5+.5; float shade=0.; for(int i=0;i<8;i++){ float r=sqrt((float(i)+j)/8.)*(still>.5?.0017:.002),t=float(i)*2.39996+j2*6.283; shade+=texture(sh,vec3(s.xy+r*vec2(cos(t),sin(t)),s.z-.0006)); } shade/=8.; if(s.x<0.||s.x>1.||s.y<0.||s.y>1.) shade=1.;
  // Darkness between things that stand close, seen from the picture itself.
  float ao=0.; vec3 T=normalize(abs(geo.y)<.9?cross(geo,vec3(0,1,0)):cross(geo,vec3(1,0,0))),Q=cross(geo,T); vec3 fw=normalize(at(vec2(.5),.9)-eye); float zp=dot(P-eye,fw); for(int i=0;i<10;i++){ float a=(float(i)+j)*2.39996+j2*6.283,u=(float(i)+j2)/10.,r=sqrt(u),R=mix(2.5,42.,fract(j+float(i)*.31)*fract(j2+float(i)*.31)); R*=min(1.,far); vec3 w=(T*cos(a)*r+Q*sin(a)*r+geo*sqrt(1.-u)); vec4 c=VP*vec4(P+geo*.3+w*R,1.); vec2 cu=c.xy/c.w*.5+.5; float cd=texture(gd,cu).r; float sz=dot(at(cu,cd)-eye,fw),tz=c.w; float hit=sz<tz-.25-R*.02?1.:0.; ao+=hit*smoothstep(R*3.+4.,R,tz-sz); } ao=1.-ao/10.; ao=ao*ao*.4+ao*.6;
  float sv=mix(.3,1.,smoothstep(.05,.85,vis)); vec3 amb=mix(gnd,sky,N.y*.5+.5)*1.05+sunc*.09*max(0.,dot(N,normalize(vec3(-.65,.4,.6))))+sky*.12; vec3 col=alb*amb*ao*sv; col+=alb*alb*ao*sv*.12;
  float nd=max(nl,0.); if(m==6||m==3) nd=mix(nd,max(0.,nl*.6+.4),.35); col+=alb*sunc*nd*shade;
  if(tr>0.){ float th=max(0.,-dot(geo,sun))*.8+.2*max(0.,dot(-V,sun)*.5+.5); vec3 tc=pow(alb,vec3(.72))*vec3(1.05,1.1,.6); if(m==3) col+=tc*sunc*th*shade*tr*.62; else col+=alb*sunc*th*shade*tr*.35; col+=tc*sky*tr*.12*sv*ao; }
  // Gloss.
  vec3 H=normalize(sun+V); float nh=max(0.,dot(N,H)),nv=max(.001,dot(N,V)),a2=pow(rough,4.),dd=nh*nh*(a2-1.)+1.,D=a2/(3.14159*dd*dd+1e-6),F=.04+.96*pow(1.-max(0.,dot(H,V)),5.),k=(rough+1.)*(rough+1.)/8.,Gg=1./((nv*(1.-k)+k)*(max(nl,0.)*(1.-k)+k)); col+=sunc*max(nl,0.)*shade*min(D*F*Gg*.25,6.)*spec; float Fr=.04+.5*pow(1.-nv,5.)*(1.-rough*.7); col+=env(reflect(-V,N),rough)*Fr*spec*ao*mix(1.,.5,rough)*sv;
  if(glow>0.) col=col*.55+alb*glow*1.6; float fog=smoothstep(420.,1450.,length(P.xz)); col=mix(col,back(uv),fog); o=vec4(col,1.); }`;
export const sumFS = HEAD + `in vec2 uv; uniform sampler2D t; uniform float w; out vec4 o; void main(){ vec4 c=texture(t,uv); c.rgb=min(c.rgb,vec3(12.)); o=vec4(c.rgb,1.)*w; }`;
export const showFS = HEAD + NOISE + `in vec2 uv; uniform sampler2D t,bl; uniform vec2 res; uniform float exposure,seed,aa; out vec4 o;
vec3 tone(vec3 c){ c*=exposure; const mat3 a=mat3(.842479,.0423283,.0423756,.0784336,.878469,.0784336,.0792237,.0791661,.879142),b=mat3(1.19688,-.0528968,-.0529716,-.0980209,1.1519,-.0980434,-.0990297,-.0989612,1.15107); c=a*c; c=clamp((log2(max(c,1e-10))+12.47393)/16.5,0.,1.); vec3 x2=c*c,x4=x2*x2; c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232; float l=dot(c,vec3(.2126,.7152,.0722)); c=pow(c,vec3(1.14)); c=mix(vec3(l),c,1.28); return clamp(b*c,0.,1.); }
vec3 get(vec2 u){ vec4 c=texture(t,u); return c.rgb/max(c.a,1e-6); }
void main(){ vec3 c=get(uv); if(aa>.5){ vec2 e=1./res; vec3 n=get(uv+vec2(0,e.y)),s=get(uv-vec2(0,e.y)),a=get(uv+vec2(e.x,0)),b=get(uv-vec2(e.x,0)); vec3 w=vec3(.3,.6,.1); float l=dot(c,w),mn=min(l,min(min(dot(n,w),dot(s,w)),min(dot(a,w),dot(b,w)))),mx=max(l,max(max(dot(n,w),dot(s,w)),max(dot(a,w),dot(b,w)))); float k=smoothstep(.1,.5,(mx-mn)/(mx+.05)); c=mix(c,(c*2.+n+s+a+b)/6.,k*.8); }
  c+=texture(bl,uv).rgb*.05; vec2 p=uv-.5; c*=1.-.55*dot(p,p); c=tone(c); c+=(h2(gl_FragCoord.xy+seed)-.5)/200.; o=vec4(c,1.); }`;
export const blurFS = HEAD + `in vec2 uv; uniform sampler2D t; uniform vec2 dir; uniform float first; out vec4 o; void main(){ vec3 s=vec3(0); float w=0.; for(int i=-8;i<=8;i++){ float k=exp(-float(i*i)/24.); vec4 c=texture(t,uv+dir*float(i)); vec3 v=c.rgb/max(c.a,1e-6); if(first>.5) v=max(v-.6,0.); s+=min(v,vec3(6.))*k; w+=k; } o=vec4(s/w,1.); }`;
