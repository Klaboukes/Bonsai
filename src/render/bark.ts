import * as THREE from 'three';
import { SPECIES, type BarkWay, type SpeciesId } from '../sim/species.ts';

/**
 * Bark, painted by shaders into textures from the seed of one tree, so no two trees share a crack.
 * A painter defines `void bark(vec2 U,out vec3 c,out float h,out float r)`: colour (linear), height and roughness at U,
 * which runs from 0 to 1 over the texture and has to join up at the edges. A texture is ASP times as long as it is wide.
 * Old bark is painted whole. Where it would crack goes in gF: how far a place lies from the nearest crack, 0 in the middle of it.
 * How far the cracks stand open is not painted: that comes from the wood under them, place by place (materials.ts).
 */
const LIB = /* glsl */ `
#define sat(x) clamp(x,0.,1.)
#define ss smoothstep
float gF=1.;
// Random numbers come from a small table made from the seed: working them out here takes the compiler seconds and a phone too long.
uniform sampler2D uRnd; uniform int uNil; // uNil is 0. Loops that count up to it stay loops, which is quicker to prepare than having them written out in full.
vec3 H(vec2 c,float k){ int q=int(k); return texelFetch(uRnd,(ivec2(c)+ivec2(q*89,q*57+q/7*31))&255,0).rgb; }
float gn(vec2 p,vec2 per,float k){ vec2 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.);
  #define G(o) dot(H(mod(i+o,per),k).xy*2.-1.,f-o)
  return mix(mix(G(vec2(0,0)),G(vec2(1,0)),u.x),mix(G(vec2(0,1)),G(vec2(1,1)),u.x),u.y);
  #undef G
}
// Layered noise from -1 to 1, with n cells across and along the whole texture.
float fb(vec2 U,vec2 n,int o,float k){ float a=1.,s=0.,t=0.; for(int i=0;i<o+uNil;i++){ s+=a*gn(U*n,n,k+float(i)); t+=a; a*=.5; n*=2.; } return clamp(s/t*2.3,-1.,1.); }
vec2 warp(vec2 U,vec2 n,int o,float k){ return vec2(fb(U,n,o,k),fb(U,n,o,k+9.)/ASP); }
// Plates: distance to the crack in plate widths, place against the middle, three random numbers.
struct Cell{ float e; vec2 r; vec3 id; };
Cell cellsM(vec2 U,vec2 n,float jit,float k,vec2 m){ vec2 p=U*n,i=floor(p),f=p-i,mg,mr; float md=1e9; Cell c;
  for(int y=-1;y<=1+uNil;y++)for(int x=-1;x<=1+uNil;x++){ vec2 o=vec2(x,y),r=(o+.5+(H(mod(i+o,n),k).xy-.5)*jit-f)*m; float d=dot(r,r); if(d<md){md=d;mr=r;mg=o;} }
  c.r=-mr/m; c.id=H(mod(i+mg,n),k+1.); md=1e9;
  for(int y=-2;y<=2+uNil;y++)for(int x=-2;x<=2+uNil;x++){ vec2 o=mg+vec2(x,y),r=(o+.5+(H(mod(i+o,n),k).xy-.5)*jit-f)*m,q=r-mr; if(dot(q,q)>1e-5) md=min(md,dot(.5*(mr+r),normalize(q))); }
  c.e=md; return c; }
Cell cells(vec2 U,vec2 n,float jit,float k){ return cellsM(U,n,jit,k,vec2(1.,ASP*n.x/n.y)); }
// Slivers along the grain that taper to a point at both ends.
Cell slips(vec2 U,vec2 n,float k){ return cellsM(U,n,1.,k,vec2(1.,1.15)); }
// Lens-shaped spots lying across the stem: how far inside one (0 to 1), its random number, and the place along it.
vec3 spots(vec2 U,vec2 n,float k,vec2 sz,float prob,float rag){ vec2 p=U*n,i=floor(p),f=p-i; vec3 b=vec3(0.);
  for(int y=-1;y<=1+uNil;y++)for(int x=-1;x<=1+uNil;x++){ vec2 o=vec2(x,y),c=mod(i+o,n); vec3 h=H(c,k),g=H(c,k+1.); if(g.x>prob)continue;
    vec2 r=(f-o-.2-.6*h.xy)/(sz*(.45+1.1*vec2(g.y,g.z))); float v=1.-r.x*r.x-abs(r.y)+rag; if(v>b.x)b=vec3(v,h.z,r.x); }
  return b; }
// Thin pieces come off one by one: the lower gF, the sooner. id: a random number of the piece, or some of them together.
float shed(float id,float rag){ return .04+.96*ss(.12,.88,id+rag*.1); }
// The number of a piece, which goes to the middle at its edge e: a number that jumps from one texel to the next would leave a row of dots there.
float lone(float id,float e){ return mix(.5,id,ss(0.,.045,e)); }
// Scales that point up the stem and overlap like tiles: height, place along the scale, random number, distance to its edge.
vec4 scales(vec2 U,vec2 n,float len,float tip,float k){ vec2 p=U*n; float row=floor(p.y); vec4 b=vec4(0.,0.,0.,.5);
  for(int j=0;j<=4;j++){ float r0=row-float(j),t=(p.y-r0)/len; if(t>1.)break; float x=p.x-.5*mod(r0,2.),c=floor(x); vec3 id=H(mod(vec2(c,r0),n),k);
    float e=.56*pow(1.-pow(t,tip),.7)-abs(x-c-.5+(id.x-.5)*.16); if(e>0.)b=vec4(.25+.7*t-.25*ss(.16,0.,e),t,id.y,e); }
  return b; }
`;

/** Flakes that lie on each other in thin layers with lobed edges, as on pine and elm. Gives how many lie here (lay), the lit rim (rim) and the last one's random number. */
const FLAKES = /* glsl */ `
void flakes(vec2 U,vec2 n,int count,float cover,float k,out float lay,out float rim,out float tone){ lay=rim=0.; tone=.5; vec2 q=U+warp(U,n*1.5,3,k)*.16/n.x;
  for(int i=0;i<count+uNil;i++){ float f=float(i); vec2 m=floor(n*(1.+.28*f)); float v=fb(q,m,2,k+20.+f*7.)+cover-.2*f+.12*fb(U,m*6.,2,k+90.+f), e=ss(0.,.05,v); lay+=e; rim=max(rim*(1.-e),e*ss(.3,.03,v)); tone=mix(tone,H(vec2(f,3.),k).x*.6+.4*(.5+.5*fb(U,m,1,k+130.+f)),e); }
  lay/=float(count); }
`;

/* ---------- old bark ---------- */
const OLD: Record<SpeciesId, string> = {
  // Blocks split by deep black fissures. Each block is a pile of thin, lobed flakes: grey outside, orange where one has just come off.
  pine: `${FLAKES} void bark(vec2 U,out vec3 c,out float h,out float r){ vec2 w=U+warp(U,vec2(6,11),4,1.)*.035; Cell a=cells(w,vec2(12,12),1.,20.);
    float rg=fb(U,vec2(32,40),4,30.), wall=sat((a.e+rg*.1)/.13); gF=sat(a.e*1.5+rg*.15-.13*fb(U,vec2(7,9),2,40.)+.03);
    float st=wall*3.+fb(U,vec2(40,44),4,50.)*1.1, ter=mix(wall,sat((floor(st)+ss(.35,1.,fract(st)))/3.),.55*ss(.0,.3,wall)); ter=mix(1.,ter,.35+.65*ss(-.45,.25,fb(U,vec2(9,8),2,45.)));
    float lay,rim,tone; flakes(U,vec2(19,20),6,.75+.35*(a.id.x-.5),60.,lay,rim,tone); float fine=fb(U,vec2(120,170),3,200.), mid=fb(U,vec2(36,48),3,210.);
    ter=mix(.62,1.,ter); h=ter*(.36+.5*lay+.05*rim)+.035*mid*ter+.022*fine;
    vec3 fresh=mix(vec3(.31,.165,.095),vec3(.23,.145,.11),tone), grey=mix(vec3(.135,.115,.102),vec3(.285,.25,.222),tone);
    c=mix(fresh,grey,ss(.26,.74,lay+.22*mid+.25*(a.id.y-.5))); c=mix(c,vec3(.38,.33,.29),rim*.35*ter); c*=1.+.22*fine+.16*mid; c*=mix(.6,1.,wall); r=.93; }`,
  // Smaller, thinner scales in long furrowed ridges, brick red where they break.
  larch: `void bark(vec2 U,out vec3 c,out float h,out float r){ vec2 w=U+warp(U,vec2(8,10),4,1.)*.035; Cell a=cells(w,vec2(13,6),1.,20.);
    float rg=fb(U,vec2(36,44),4,30.), wall=mix(.65,1.,ss(-.01,.14,a.e+rg*.1)); gF=sat(a.e*1.5+rg*.15-.13*fb(U,vec2(8,7),2,35.)+.03); vec2 q=U+warp(U,vec2(26,34),3,40.)*.014; Cell b=cells(q,vec2(24,25),1.,50.), d=cells(q+.013,vec2(49,60),1.,55.);
    float fb1=fb(U,vec2(110,150),3,60.), lift=b.id.x+dot(b.r,b.id.yz-.5)*.45, l2=d.id.x+dot(d.r,d.id.yz-.5)*.6, eb=ss(.0,.07,b.e), ed=ss(.0,.1,d.e);
    float top=.45*lift*(.4+.6*eb)+.3*l2*(.4+.6*ed); h=wall*(.3+.85*top)+.04*fb1+.09*rg;
    vec3 red=mix(vec3(.2,.095,.065),vec3(.3,.175,.12),d.id.y), grey=mix(vec3(.24,.2,.17),vec3(.4,.35,.31),l2), tan1=vec3(.42,.32,.23);
    c=mix(red,grey,ss(.08,.42,top+.14*rg)); c=mix(c,tan1,step(.86,d.id.z)*ed*.7); c=mix(c,vec3(.2,.23,.14),ss(.15,.7,fb(U,vec2(4,7),4,70.))*.45*ss(.3,.7,top)); c*=1.+.25*fb1; c*=mix(.5,1.,eb)*mix(.72,1.,ed); c*=wall; r=.95; }`,
  // Long ribbons of fibre that lift at their edges and peel to cinnamon.
  juniper: `void bark(vec2 U,out vec3 c,out float h,out float r){ vec2 w=U+vec2(fb(U,vec2(2,3),3,1.)*.055+fb(U,vec2(7,8),3,5.)*.012,fb(U,vec2(9,5),2,9.)*.03); Cell a=slips(w,vec2(10,3),20.), b=slips(w+.07,vec2(23,6),25.), d=slips(w+.13,vec2(54,13),28.);
    float fib=fb(w,vec2(110,7),4,30.), fi2=fb(w,vec2(260,22),2,40.), fr=fib*.12;
    float ea=ss(-.02,.13,a.e+fr), eb=ss(-.02,.16,b.e+fr), ed=ss(-.03,.2,d.e+fr);
    float A=a.id.x*.8+a.r.x*(a.id.y-.5)*1.3, B=b.id.x+b.r.x*(b.id.y-.5)*1.4, D=d.id.x+d.r.x*(d.id.y-.5)*1.2;
    gF=shed(.6*lone(a.id.z,a.e)+.4*lone(b.id.z,b.e),.12*fib); ea=mix(.45,1.,ea); h=sat(.08+(.36*A+.1)*ea+.27*B*eb+.15*D*ed)+.055*fib+.02*fi2;
    float wea=sat(.5*A*ea+.35*B*eb+.3*D*ed+.2*fib+.25*fb(U,vec2(3,4),3,50.));
    vec3 cin=mix(vec3(.27,.13,.08),vec3(.21,.12,.085),d.id.z), gr=mix(vec3(.22,.17,.135),vec3(.35,.3,.25),B*.5+.5*D);
    c=mix(cin,gr,ss(.1,.62,wea)); c*=(1.+.3*fib+.18*fi2)*mix(.42,1.,ea)*mix(.62,1.,eb)*mix(.8,1.,ed); c=mix(vec3(.05,.027,.018),c,ss(.06,.3,h)); r=.92; }`,
  // A smooth grey skin with fine lines along it, opened by narrow, wavy tan cracks where the trunk has stretched, and pale lichen.
  maple: `void bark(vec2 U,out vec3 c,out float h,out float r){ vec2 w=U+vec2(fb(U,vec2(5,7),4,1.)*.022,0.); float a=fb(U,vec2(4,6),5,10.), st=fb(w,vec2(70,9),4,20.), f=fb(U,vec2(150,210),3,30.), wr=fb(U,vec2(12,90),3,35.);
    float n1=fb(w,vec2(17,3),3,40.), n2=fb(w,vec2(34,7),3,50.), m=ss(-.35,.35,fb(U,vec2(4,5),3,60.));
    float k2=ss(.05,.01,abs(n2))*ss(-.2,.3,fb(U,vec2(9,10),2,70.)); gF=sat(abs(n1)*1.6+.3*ss(.15,-.4,fb(U,vec2(9,6),2,65.)+.25*m));
    h=.62+.07*a+.06*st+.03*wr+.025*f-.14*k2;
    c=mix(vec3(.185,.155,.125),vec3(.35,.31,.26),sat(.5+.38*a+.25*st+.12*f)); c=mix(c,vec3(.25,.255,.17),ss(.1,.8,fb(U,vec2(3,5),4,80.))*.4);
    c=mix(c,c*.5,k2*.8);
    float li=ss(.42,.5,fb(U,vec2(6,11),5,90.)+.07*f), li2=ss(.5,.56,fb(U,vec2(14,24),4,95.)); c=mix(c,vec3(.5,.52,.45)*(1.+.25*f),li*.75); c=mix(c,vec3(.42,.47,.41),li2*.6); h+=(li+li2)*.035; r=.8+.12*li; }`,
  // Lacebark: a smooth pale skin with rust-coloured pores in rows, in thin sheets with lobed edges. Which sheet comes off first is in gF, and what lies under it is in the floor below.
  elm: `void bark(vec2 U,out vec3 c,out float h,out float r){ float f=fb(U,vec2(130,180),3,10.), g=fb(U,vec2(34,52),4,15.), m=fb(U,vec2(5,7),4,18.); vec2 q=U+warp(U,vec2(8,10),4,5.)*.05+warp(U,vec2(30,38),2,7.)*.006;
    Cell a=cells(q,vec2(6,6),1.,20.), b=cells(q+.031,vec2(13,12),1.,25.), d=cells(q+.017,vec2(27,26),1.,30.); float on=ss(.35,.6,a.id.y), on2=ss(.5,.7,b.id.y+.2*m); gF=shed(.45*lone(a.id.x,a.e)+.35*lone(b.id.x,b.e)+.2*lone(d.id.x,d.e),.25*g);
    float ea=ss(.0,.035,a.e+.012*g), eb=mix(1.,ss(.0,.045,b.e+.014*g),on), ed=mix(1.,ss(.0,.07,d.e+.02*g),on2), lay=.5*a.id.z+.3*b.id.z*on+.2*d.id.z*on2;
    vec3 s=spots(U+warp(U,vec2(30,40),2,80.)*.006,vec2(40,64),85.,vec2(.24,.17),.62*ss(-.6,.4,fb(U,vec2(4,7),2,88.)),.12*f), s2=spots(U,vec2(76,116),95.,vec2(.22,.2),.35,.1*f); float p=max(ss(.05,.5,s.x),.7*ss(.05,.5,s2.x));
    h=.42+.44*lay-.2*(1.-ea)-.15*(1.-eb)-.11*(1.-ed)+.05*g+.02*f+.2*p; c=mix(mix(vec3(.3,.285,.235),vec3(.43,.41,.365),lay+.25*m),vec3(.27,.285,.2),ss(.1,.8,fb(U,vec2(4,6),4,40.))*.5);
    c*=(1.+.14*f+.14*g)*mix(.62,1.,ea)*mix(.72,1.,eb)*mix(.8,1.,ed); c=mix(c,mix(vec3(.2,.085,.04),vec3(.36,.16,.08),s.y),p*.8); r=.84; }`,
  // Thin smooth grey skin: fine wrinkles across it, pale pores in rows, old rings, blotches of lichen.
  ficus: `void bark(vec2 U,out vec3 c,out float h,out float r){ vec2 w=U+vec2(0.,fb(U,vec2(4,6),3,1.)*.012); float a=fb(U,vec2(4,7),5,10.), hz=fb(w,vec2(9,90),4,20.), v=fb(U,vec2(60,10),3,25.), f=fb(U,vec2(150,220),3,30.);
    float wr=ss(.09,.0,abs(fb(w,vec2(5,34),3,35.)))*ss(-.2,.5,fb(U,vec2(6,9),2,38.)); vec3 s=spots(w,vec2(44,110),40.,vec2(.36,.26),.42*ss(-.6,.5,fb(w,vec2(3,18),2,45.)),.1*f), s2=spots(w,vec2(90,200),50.,vec2(.34,.3),.3,0.); float p=max(ss(-.1,.8,s.x),.5*ss(.0,.5,s2.x));
    float ring=ss(.05,.0,abs(fract(w.y*7.+.13*fb(U,vec2(3,7),2,55.))-.5))*ss(-.1,.5,fb(w,vec2(3,7),1,58.));
    gF=sat(abs(fb(U+vec2(fb(U,vec2(6,8),3,80.)*.02,0.),vec2(14,3),3,82.))*1.8+.3*ss(.1,-.4,fb(U,vec2(8,6),2,85.))); h=.6+.13*a+.07*hz+.04*v+.03*f-.12*wr+.13*p+.1*ring; c=mix(vec3(.25,.225,.185),vec3(.45,.42,.365),sat(.5+.4*a+.18*hz+.12*v)); c=mix(c,vec3(.27,.275,.185),ss(.05,.75,fb(U,vec2(5,8),4,60.))*.45);
    c*=1.+.13*f; c*=1.-.3*wr; c=mix(c,vec3(.45,.36,.26),p*.55); float li=ss(.36,.44,fb(U,vec2(5,9),5,70.)+.05*f); c=mix(c,vec3(.53,.53,.47),li*.5); h+=li*.03; r=.74+.1*li; }`,
  // Sinewy and thin-skinned: papery slips along the grain, pinkish grey over cinnamon.
  azalea: `void bark(vec2 U,out vec3 c,out float h,out float r){ vec2 w=U+vec2(fb(U,vec2(3,4),4,1.)*.045,fb(U,vec2(8,6),2,6.)*.02); Cell a=slips(w,vec2(19,12),20.), b=slips(w+.05,vec2(44,30),25.); float fib=fb(w,vec2(80,10),4,30.), f=fb(U,vec2(140,190),3,35.), m=fb(U,vec2(4,6),4,40.), mus=fb(w,vec2(6,2),3,45.);
    float A=a.id.x+dot(a.r,a.id.yz-.5)*.8, B=b.id.x+dot(b.r,b.id.yz-.5)*.8, ea=ss(-.02,.07,a.e+.09*fib), eb=ss(-.02,.09,b.e+.09*fib), on=ss(.4,.52,A+.4*m), on2=ss(.42,.56,B+.25*m);
    gF=shed(.5*lone(a.id.z,a.e)+.5*lone(b.id.z,b.e),.1*fib); h=.2+.32*(.5+.5*mus)+.27*on*ea*(.7+.5*A)+.15*on2*eb+.05*fib+.025*f;
    vec3 cin=mix(vec3(.37,.175,.1),vec3(.32,.2,.135),.5+.5*fib), gr=mix(vec3(.3,.235,.19),vec3(.45,.385,.335),B); c=mix(cin,mix(cin,gr,.55),on2*eb); c=mix(c,gr,on*ea*.85); c*=(1.+.22*fib+.14*f)*mix(.6,1.,mix(1.,ea,on))*mix(.78,1.,eb); r=.86; }`,
  // A satin film that stretches around the trunk, torn by bands of corky pores. The oldest parts turn to rough dark scale.
  cherry: `void bark(vec2 U,out vec3 c,out float h,out float r){ vec2 w=U+vec2(0.,fb(U,vec2(3,5),3,1.)*.014); float a=fb(U,vec2(3,8),4,10.), bnd=fb(w,vec2(4,60),4,20.), hz=fb(w,vec2(12,170),3,25.), f=fb(U,vec2(130,190),3,30.), gr=fb(U,vec2(90,120),3,35.);
    vec3 s=spots(w,vec2(4,28),40.,vec2(.62,.17),.72,.16*gr), s2=spots(w,vec2(12,50),45.,vec2(.42,.26),.4,.14*gr), s3=spots(w,vec2(24,70),48.,vec2(.36,.26),.25,.1*gr); float p=max(ss(.1,.42,s.x),max(ss(.1,.5,s2.x),.7*ss(.1,.5,s3.x))), lip=max(ss(-.0,.12,s.x),ss(-.0,.15,s2.x))*(1.-p);
    float rm=ss(.3,.5,fb(U,vec2(3,4),4,50.)+.12*gr); Cell b=cells(U+warp(U,vec2(12,16),3,55.)*.02,vec2(13,17),1.,60.), d=cells(U+warp(U,vec2(24,30),2,56.)*.01,vec2(30,42),1.,62.); float sc=(.35+.4*b.id.x+.25*d.id.x)*ss(.0,.12,b.e)*ss(-.03,.1,d.e);
    vec3 s4=spots(w,vec2(4,28),40.,vec2(.62,.17),.72,.16*gr+.7); gF=sat((1.35-s4.x)/1.35); float film=ss(.32,.36,fb(w,vec2(3,20),3,70.)); h=.42+.05*a+.045*bnd+.02*hz+.06*film+.1*lip+p*(.17+.13*gr); h=mix(h,.25+.7*sc+.05*gr,rm);
    c=mix(vec3(.2,.15,.125),vec3(.37,.325,.29),sat(.5+.35*a+.25*bnd+.12*hz)); c=mix(c,vec3(.27,.12,.085),film*.35+.16*ss(.0,.7,fb(U,vec2(4,9),3,75.))); c*=1.+.1*f; vec3 ck=mix(vec3(.13,.085,.055),vec3(.42,.22,.11),sat(.45+.6*gr+.3*(s.y-.5))); c=mix(c,ck,p*.9); c*=1.-.25*lip;
    vec3 rc=mix(vec3(.07,.05,.04),vec3(.27,.225,.19),sc)*(1.+.3*gr); c=mix(c,rc,rm); r=mix(mix(.46+.1*bnd,.92,p),.95,rm); }`,
};

/* ---------- the bark of branches a few years old ---------- */
const MID: Record<SpeciesId, string> = {
  // The feet of the old bracts still stand around the branch in a spiral, flaking.
  pine: `void bark(vec2 U,out vec3 c,out float h,out float r){ vec4 s=scales(U+warp(U,vec2(6,9),4,1.)*.075,vec2(10,16),2.3,2.4,10.); s.x*=.55+.6*s.z; s.w+=.1*fb(U,vec2(24,40),2,15.); float f=fb(U,vec2(70,120),3,20.), g=fb(U,vec2(18,30),4,25.), cr=ss(.07,.0,abs(fb(U,vec2(9,10),3,30.))); h=.62*s.x+.2*g+.1*f-.16*cr;
    c=mix(vec3(.2,.13,.085),vec3(.36,.27,.195),sat(s.y*.7+.35*g+.2*(s.z-.5))); c=mix(c,vec3(.4,.2,.09),ss(.55,.95,s.z+.3*g)*.5); c*=(1.+.22*f)*mix(.38,1.,ss(.0,.13,s.w))*(1.-.4*cr); r=.88; }`,
  // Ridges run down from every needle cushion. Straw turns to grey between them.
  larch: `void bark(vec2 U,out vec3 c,out float h,out float r){ vec4 s=scales(U+vec2(fb(U,vec2(4,6),3,1.)*.05,fb(U,vec2(7,9),2,4.)*.02),vec2(9,8),3.8,6.,10.); float f=fb(U,vec2(70,24),4,20.), g=fb(U,vec2(12,18),4,25.), fl=ss(.05,.12,fb(U+warp(U,vec2(14,18),2,28.)*.03,vec2(8,12),3,30.)); h=.5*s.x+.12*fl+.14*g+.13*f;
    c=mix(vec3(.31,.225,.15),vec3(.47,.375,.27),sat(s.y*.6+.4*g+.2*(s.z-.5))); c=mix(c,vec3(.33,.295,.26),fl*.7); c*=(1.+.18*f)*mix(.45,1.,ss(.0,.14,s.w)); r=.85; }`,
  // Papery tan strips over a smooth red-brown stem.
  juniper: `void bark(vec2 U,out vec3 c,out float h,out float r){ vec2 w=U+vec2(fb(U,vec2(2,3),3,1.)*.09,fb(U,vec2(6,4),2,4.)*.03); Cell a=slips(w,vec2(5,3),10.), b=slips(w+.1,vec2(12,7),14.); float fib=fb(w,vec2(60,6),4,20.), on=ss(.38,.5,a.id.x+.2*fib)*ss(-.02,.08,a.e+.1*fib), o2=ss(.5,.62,b.id.x+.2*fib)*ss(-.02,.12,b.e+.1*fib); h=.25+.38*on*(.7+a.r.x*(a.id.y-.5)*2.)+.2*o2+.08*fib;
    c=mix(vec3(.3,.13,.07),vec3(.36,.19,.11),.5+.5*fib); c=mix(c,vec3(.42,.27,.165),o2*.8); c=mix(c,mix(vec3(.36,.27,.2),vec3(.46,.37,.28),a.id.z),on*.85); c*=1.+.25*fib; c*=1.-.45*(1.-on)*ss(.12,.0,a.e); r=mix(.6,.85,max(on,o2)); }`,
  // Green gone to grey, with pale lines along it and small pores.
  maple: `void bark(vec2 U,out vec3 c,out float h,out float r){ vec2 w=U+vec2(fb(U,vec2(4,5),3,1.)*.03,0.); float a=fb(U,vec2(3,6),4,5.), st=fb(w,vec2(34,6),4,10.), f=fb(U,vec2(80,130),3,20.), ln=ss(.07,.0,abs(fb(w,vec2(9,3),3,30.)))*ss(-.3,.3,fb(U,vec2(5,6),2,33.)); vec3 s=spots(U,vec2(14,36),40.,vec2(.2,.3),.35,.1*f); float p=ss(.0,.5,s.x);
    h=.55+.08*a+.09*st+.04*f+.05*ln+.16*p; c=mix(vec3(.24,.205,.14),vec3(.36,.325,.25),sat(.5+.35*a+.3*st)); c=mix(c,vec3(.24,.265,.13),ss(-.1,.7,fb(U,vec2(2,4),3,50.))*.5); c=mix(c,vec3(.47,.42,.33),ln*.55); c=mix(c,vec3(.5,.42,.32),p*.7); c*=1.+.12*f; r=.68; }`,
  // Grey-brown, finely cracked, with rust-coloured pores and the first flakes.
  elm: `void bark(vec2 U,out vec3 c,out float h,out float r){ float f=fb(U,vec2(80,140),3,10.), g=fb(U,vec2(14,22),4,14.), fl=ss(.0,.06,fb(U+warp(U,vec2(9,14),2,16.)*.04,vec2(4,7),3,18.)-.1), cr=ss(.07,.0,abs(fb(U,vec2(13,6),3,24.))); vec3 s=spots(U,vec2(12,26),30.,vec2(.26,.28),.6,.14*f), s2=spots(U,vec2(26,56),34.,vec2(.24,.24),.35,.1*f); float p=max(ss(.0,.45,s.x),.7*ss(.0,.45,s2.x));
    h=.42+.16*fl+.1*g+.05*f-.14*cr+.24*p; c=mix(vec3(.23,.17,.125),vec3(.35,.3,.24),sat(.5+.5*g)); c=mix(vec3(.38,.25,.155),c,.35+.65*fl); c*=(1.+.2*f)*(1.-.45*cr); c=mix(c,mix(vec3(.3,.12,.055),vec3(.46,.24,.12),s.y),p*.8); r=.86; }`,
  // Grey-tan and nearly smooth: raised pores, and a ring where every leaf once stood.
  ficus: `void bark(vec2 U,out vec3 c,out float h,out float r){ float a=fb(U,vec2(3,6),4,5.), hz=fb(U,vec2(6,60),4,10.), f=fb(U,vec2(80,140),3,20.), y=fract(U.y*3.+.06*fb(U,vec2(2,3),2,25.)), ring=ss(.045,.0,abs(y-.5)), rin2=ss(.02,.0,abs(y-.57)); vec3 s=spots(U,vec2(12,32),30.,vec2(.28,.3),.5,.08*f); float p=ss(.0,.5,s.x);
    h=.5+.08*a+.08*hz+.03*f+.2*ring-.12*rin2+.17*p; c=mix(vec3(.28,.25,.19),vec3(.44,.41,.33),sat(.5+.35*a+.25*hz)); c=mix(c,vec3(.3,.32,.17),ss(-.1,.8,fb(U,vec2(2,3),3,40.))*.4); c=mix(c,vec3(.54,.45,.32),p*.65); c=mix(c,vec3(.26,.19,.13),max(rin2,ring*.35)*.6); c*=1.+.1*f; r=.68; }`,
  // Thin tan shreds along the grain.
  azalea: `void bark(vec2 U,out vec3 c,out float h,out float r){ vec2 w=U+vec2(fb(U,vec2(3,4),3,1.)*.06,0.); float fib=fb(w,vec2(46,8),4,10.), f=fb(U,vec2(80,130),2,15.), g=fb(U,vec2(6,9),3,18.); Cell a=slips(w,vec2(10,9),20.); float on=ss(.4,.52,a.id.x+.2*g)*ss(-.02,.1,a.e+.12*fib); h=.35+.28*on+.14*fib+.04*f+.08*g; c=mix(vec3(.31,.165,.095),vec3(.38,.24,.15),.5+.5*fib); c=mix(c,mix(vec3(.35,.27,.205),vec3(.46,.38,.3),a.id.y),on*.8); c*=1.+.2*fib+.1*f; r=.82; }`,
  // Polished red-brown under a silvery film, with pores drawn out sideways.
  cherry: `void bark(vec2 U,out vec3 c,out float h,out float r){ float a=fb(U,vec2(2,5),4,5.), hz=fb(U,vec2(5,80),4,10.), f=fb(U,vec2(70,120),3,20.), film=ss(-.1,.45,fb(U,vec2(3,9),4,25.)+.2*hz); vec3 s=spots(U,vec2(8,26),30.,vec2(.3,.15),.5,.14*f), s2=spots(U,vec2(17,48),34.,vec2(.24,.2),.35,.1*f); float p=max(ss(.0,.4,s.x),.8*ss(.0,.45,s2.x));
    h=.45+.05*a+.05*hz+.04*film+.24*p+.03*f; c=mix(vec3(.2,.085,.055),vec3(.28,.14,.095),sat(.5+.4*a+.2*hz)); c=mix(c,vec3(.36,.31,.28),film*.62); c=mix(c,mix(vec3(.42,.25,.14),vec3(.55,.42,.29),s.y),p*.8); c*=1.+.08*f; r=mix(.42,.85,p); }`,
};

/* ---------- shoots of this year ---------- */
const SHOOT: Record<SpeciesId, string> = {
  // A candle: cream, silky, clad in papery bracts.
  pine: `void bark(vec2 U,out vec3 c,out float h,out float r){ vec4 s=scales(U,vec2(7,26),2.6,2.2,10.); float hair=fb(U+vec2(fb(U,vec2(4,8),2,1.)*.05,0.),vec2(70,30),3,20.), f=fb(U,vec2(30,60),3,25.); h=.72*s.x+.14*hair; c=mix(vec3(.5,.4,.22),vec3(.66,.6,.45),sat(s.y+.25*hair)); c=mix(c,vec3(.43,.2,.08),ss(.72,.98,s.y)*.75); c*=(1.+.22*hair+.08*f)*mix(.55,1.,ss(.0,.12,s.w)); r=.72; }`,
  // Straw-yellow, grooved between long cushions that end in a needle scar.
  larch: `void bark(vec2 U,out vec3 c,out float h,out float r){ vec4 s=scales(U+vec2(fb(U,vec2(3,8),2,1.)*.02,0.),vec2(6,16),3.6,7.,10.); float f=fb(U,vec2(40,60),3,20.); h=.78*s.x+.05*f; c=mix(vec3(.5,.35,.17),vec3(.66,.5,.28),sat(.3+.6*s.y+.2*(s.z-.5))); c=mix(c,vec3(.33,.15,.07),ss(.9,.99,s.y)); c*=(1.+.1*f)*mix(.5,1.,ss(.0,.13,s.w)); r=.58; }`,
  // Still wrapped in its scale leaves.
  juniper: `void bark(vec2 U,out vec3 c,out float h,out float r){ vec4 s=scales(U,vec2(4,22),2.4,1.7,10.); float f=fb(U,vec2(40,80),3,20.); h=.85*s.x+.03*f; c=mix(vec3(.13,.21,.06),vec3(.28,.4,.13),sat(s.y*.9+.3*(s.z-.4))); c=mix(c,vec3(.42,.4,.17),ss(.85,1.,s.y)*.6); c*=(1.+.1*f)*mix(.42,1.,ss(.0,.14,s.w)); r=.55; }`,
  // Smooth and polished, crimson on the side of the sun, with a faint bloom.
  maple: `void bark(vec2 U,out vec3 c,out float h,out float r){ float a=fb(U,vec2(2,6),3,1.), st=fb(U,vec2(26,12),3,5.), f=fb(U,vec2(60,150),3,10.); vec3 s=spots(U,vec2(12,60),20.,vec2(.18,.24),.3,0.); float p=ss(.0,.6,s.x); h=.5+.05*a+.05*st+.03*f+.12*p; c=mix(vec3(.27,.055,.045),vec3(.25,.22,.08),ss(-.1,.75,a)); c=mix(c,c*1.25+.05,ss(.1,.8,st)*.4); c=mix(c,vec3(.62,.48,.4),p*.6+.12*ss(.3,.8,f)); r=.4; }`,
  // Brown and downy, speckled with pores.
  elm: `void bark(vec2 U,out vec3 c,out float h,out float r){ float f=fb(U,vec2(70,170),3,1.), hair=fb(U,vec2(60,40),3,5.), g=fb(U,vec2(6,18),3,8.); vec3 s=spots(U,vec2(9,48),20.,vec2(.26,.32),.5,.1*f); float p=ss(.0,.5,s.x); h=.42+.1*hair+.07*f+.06*g+.26*p; c=mix(vec3(.29,.155,.085),vec3(.4,.27,.15),sat(.5+.5*g)); c=mix(c,vec3(.56,.47,.37),ss(.25,.9,hair)*.4); c=mix(c,vec3(.56,.33,.16),p*.75); r=.76; }`,
  // Fresh green. The ring at every leaf stands where the leaf stood, see marks in species.ts.
  ficus: `void bark(vec2 U,out vec3 c,out float h,out float r){ float a=fb(U,vec2(2,8),3,1.), f=fb(U,vec2(50,140),3,5.); vec3 s=spots(U,vec2(9,50),20.,vec2(.2,.3),.35,0.); float p=ss(.0,.6,s.x); h=.5+.05*a+.03*f+.12*p; c=mix(vec3(.27,.4,.11),vec3(.42,.52,.2),sat(.5+.4*a+.1*f)); c=mix(c,vec3(.6,.6,.38),p*.6); r=.42; }`,
  // Covered in flat brown bristles that point to the tip.
  azalea: `void bark(vec2 U,out vec3 c,out float h,out float r){ vec4 s=scales(U+vec2(fb(U,vec2(6,14),2,1.)*.05,0.),vec2(15,34),3.4,1.2,10.); float f=fb(U,vec2(40,80),3,20.), b=ss(.45,.6,s.z)*ss(.0,.16,s.w); h=.35+.5*b*s.y+.05*f; c=mix(vec3(.33,.38,.14),vec3(.42,.34,.16),.5+.5*f); c=mix(c,mix(vec3(.31,.14,.06),vec3(.5,.29,.14),s.y),b*.85); r=.66; }`,
  // Bronze and glossy, with pale pores drawn out around it.
  cherry: `void bark(vec2 U,out vec3 c,out float h,out float r){ float a=fb(U,vec2(2,7),3,1.), f=fb(U,vec2(50,150),3,5.); vec3 s=spots(U,vec2(13,64),20.,vec2(.15,.2),.3,.05*f), s2=spots(U,vec2(8,44),24.,vec2(.2,.12),.22,.05*f); float p=max(ss(.0,.5,s.x),.8*ss(.0,.5,s2.x)); h=.48+.05*a+.03*f+.13*p; c=mix(vec3(.3,.12,.06),vec3(.37,.29,.12),ss(-.2,.8,a)); c=mix(c,vec3(.56,.42,.29),p*.6); c*=1.+.08*f; r=.36; }`,
};

/** Bare wood: silver grain with long drying cracks that follow its twist. */
const DEAD = `void bark(vec2 U,out vec3 c,out float h,out float r){ vec2 w=U+vec2(fb(U,vec2(2,3),4,1.)*.07,0.); float g=fb(w,vec2(26,3),5,10.), f=fb(w,vec2(120,8),4,20.), f2=fb(w,vec2(300,26),2,25.), n1=fb(w,vec2(8,2),4,30.), n2=fb(w,vec2(22,5),3,35.);
  float w1=.05*ss(-.3,.5,fb(U,vec2(3,4),2,40.)), k1=ss(w1,w1*.2,abs(n1))*step(.004,w1), k2=ss(.05,.0,abs(n2))*ss(-.1,.5,fb(U,vec2(7,6),2,45.)); h=.55+.2*g+.1*f+.03*f2-.5*k1-.2*k2;
  c=mix(vec3(.42,.38,.32),vec3(.74,.71,.65),sat(.5+.32*g+.28*f+.1*f2)); c=mix(c,vec3(.52,.42,.29),ss(.1,.8,fb(U,vec2(3,4),4,50.))*.35); c=mix(c,vec3(.09,.07,.055),k1*.9); c*=1.-.5*k2; r=.74; }`;

/** The finest grain, too small for the other textures. Red is its height, green how light it is. */
const FINE: Record<'fibre' | 'cork' | 'skin', string> = {
  fibre: 'void bark(vec2 U,out vec3 c,out float h,out float r){ vec2 w=U+vec2(fb(U,vec2(3,2),3,1.)*.05,0.); float a=fb(w,vec2(26,3),4,5.), b=fb(w,vec2(70,9),3,10.), g=fb(U,vec2(90,90),2,15.); h=.5+.28*a+.17*b+.06*g; c=vec3(.5+.22*a+.18*b+.08*g); r=.5; }',
  cork: 'void bark(vec2 U,out vec3 c,out float h,out float r){ vec2 q=U+warp(U,vec2(9,9),3,1.)*.05; Cell a=cells(q,vec2(13,13),1.,5.), b=cells(q,vec2(33,33),1.,8.); float g=fb(U,vec2(40,40),4,15.); h=.25+.3*a.id.x*ss(.0,.12,a.e)+.22*b.id.x*ss(.0,.2,b.e)+.2*g; c=vec3(.38+.18*a.id.y+.12*b.id.x+.22*g); r=.5; }',
  skin: 'void bark(vec2 U,out vec3 c,out float h,out float r){ float a=fb(U,vec2(7,34),4,1.), v=fb(U,vec2(40,9),3,5.), g=fb(U,vec2(80,80),3,10.), k=ss(.05,.0,abs(fb(U,vec2(12,18),3,15.))); h=.5+.14*a+.12*v+.12*g-.14*k; c=vec3(.5+.1*a+.1*v+.16*g-.1*k); r=.5; }',
};

/** How far each stage of bark stands out, against the width of its texture. Old bark, branch, shoot. */
const RELIEF: Record<SpeciesId, [number, number, number]> = {
  pine: [0.03, 0.05, 0.05], larch: [0.027, 0.04, 0.055], juniper: [0.026, 0.032, 0.07], maple: [0.012, 0.012, 0.012], elm: [0.017, 0.018, 0.02], ficus: [0.011, 0.016, 0.022], azalea: [0.015, 0.018, 0.035], cherry: [0.022, 0.018, 0.014],
};
const GRAIN: Record<SpeciesId, [keyof typeof FINE, number]> = {
  pine: ['cork', 1], larch: ['cork', 1], juniper: ['fibre', 1], maple: ['skin', 0.7], elm: ['cork', 0.6], ficus: ['skin', 0.6], azalea: ['fibre', 0.6], cherry: ['skin', 0.5],
};
export const DEAD_RELIEF = 0.03;
/** What happens to old bark where it is drawn out, by the way of the species: where the wall between bark and what lies under it begins and ends as it opens (as a share of the width, and of the soft edge), how much of the depth a closed crack has, and how smooth the ground is. In a crack the wall widens from its middle. Of what comes off in pieces each one goes whole. */
const WAYS: Record<BarkWay, [number, number, number, number]> = { plates: [0.35, 1, 0.12, 0], furrows: [0.35, 1, 0.12, 0], bands: [0.7, 1, 0, 0], smooth: [0.35, 1, 0.1, 0.3], strips: [1, 0, 1, 0.1], flakes: [1, 0, 1, 0.35] };
/** gap: how far in gF it goes when fully open, how wide the edge is, how deep it lies as a share of the bark (below 0 it stands out), and how open it is on thin wood that knows nothing of its stretch. floor: the colour of what is seen there, and the one that turns to with the years. lip: that of the bark on wood that a lip has just rolled over, and how much that counts. fold: how high bark that is pushed up stands, how many folds there are in a fork, how dark its crease is, and how many lie around a closed wound.
 *  sap, heart: the colour of fresh sapwood and of the heartwood inside it, on a sawn face. ring: how dark the late wood of a year stands against the early, how far the wide pores of spring show as a band of their own, and how clearly the rays run across. */
interface Look { sap: [number, number, number]; heart: [number, number, number]; ring: [number, number, number]; gap: [number, number, number, number]; floor: [number, number, number]; aged: [number, number, number]; lip: [number, number, number, number]; fold: [number, number, number, number] }
const LOOKS: Record<SpeciesId, Look> = {
  pine: { gap: [0.19, 0.15, 0.95, 0.45], floor: [0.03, 0.02, 0.015], aged: [0.03, 0.02, 0.015], lip: [0.3, 0.19, 0.12, 0.6], fold: [0.004, 1.2, 0.5, 2.5], sap: [0.7, 0.55, 0.33], heart: [0.5, 0.31, 0.16], ring: [1, 0, 0.1] },
  larch: { gap: [0.16, 0.14, 0.9, 0.4], floor: [0.07, 0.03, 0.02], aged: [0.06, 0.03, 0.02], lip: [0.33, 0.15, 0.09, 0.65], fold: [0.004, 1.2, 0.5, 2.5], sap: [0.72, 0.54, 0.31], heart: [0.46, 0.22, 0.11], ring: [1, 0, 0.1] },
  juniper: { gap: [0.45, 0.09, 0.5, 0.35], floor: [0.17, 0.075, 0.045], aged: [0.21, 0.135, 0.1], lip: [0.27, 0.12, 0.075, 0.6], fold: [0.003, 1.5, 0.45, 2.5], sap: [0.7, 0.57, 0.39], heart: [0.4, 0.19, 0.13], ring: [0.5, 0, 0.1] },
  maple: { gap: [0.15, 0.09, 0.3, 0.35], floor: [0.38, 0.3, 0.21], aged: [0.38, 0.3, 0.21], lip: [0.42, 0.24, 0.13, 0.6], fold: [0.006, 2.2, 0.6, 3.5], sap: [0.74, 0.61, 0.44], heart: [0.66, 0.5, 0.34], ring: [0.4, 0, 0.6] },
  elm: { gap: [0.42, 0.03, 0.34, 1.5], floor: [0.4, 0.235, 0.125], aged: [0.35, 0.32, 0.24], lip: [0.44, 0.38, 0.3, 0.6], fold: [0.005, 1.8, 0.55, 3.5], sap: [0.68, 0.53, 0.34], heart: [0.4, 0.25, 0.14], ring: [0.35, 0.9, 0.4] },
  ficus: { gap: [0.16, 0.12, 0.25, 0.05], floor: [0.4, 0.34, 0.25], aged: [0.4, 0.34, 0.25], lip: [0.46, 0.4, 0.28, 0.6], fold: [0.007, 2.2, 0.5, 3.5], sap: [0.69, 0.6, 0.42], heart: [0.6, 0.48, 0.32], ring: [0.25, 0, 0.3] },
  azalea: { gap: [0.46, 0.06, 0.4, 0.2], floor: [0.4, 0.2, 0.115], aged: [0.36, 0.25, 0.18], lip: [0.42, 0.24, 0.14, 0.6], fold: [0.004, 1.5, 0.4, 2.5], sap: [0.7, 0.55, 0.38], heart: [0.58, 0.4, 0.26], ring: [0.35, 0, 0.3] },
  cherry: { gap: [0.34, 0.12, -0.2, 0.25], floor: [0.2, 0.11, 0.065], aged: [0.2, 0.11, 0.065], lip: [0.25, 0.15, 0.11, 0.5], fold: [0.007, 2, 0.65, 2.5], sap: [0.68, 0.5, 0.32], heart: [0.44, 0.21, 0.11], ring: [0.55, 0.2, 0.5] },
};

interface Skin { map: THREE.Texture; nor: THREE.Texture }
/** All bark of one tree. `width` is that of the old bark's texture. */
export interface TreeBark { old: Skin; /** Of the old bark: height, distance from a crack, and which way that runs. */ rel: THREE.Texture; look: Look; way: [number, number, number, number]; mid: Skin; shoot: Skin; dead: Skin; fine: THREE.Texture; relief: [number, number, number]; grain: number; width: number; plain: THREE.Vector3[]; /** Has the graphics driver start on the painters. */ ready(): void; /** Paints one piece of it and says whether there is more to do. The textures are there from the start, but black. */ paint(): boolean; dispose(): void }

/** The mean colour of a shoot, a branch, old bark and bare wood as painted. Measured with scripts/plain.mjs. */
const PLAIN: Record<SpeciesId, [number, number, number][]> = {
  pine: [[0.514, 0.435, 0.295], [0.224, 0.151, 0.1], [0.177, 0.143, 0.122], [0.53, 0.496, 0.44]],
  larch: [[0.55, 0.405, 0.221], [0.321, 0.256, 0.191], [0.248, 0.195, 0.162], [0.53, 0.496, 0.44]],
  juniper: [[0.182, 0.268, 0.084], [0.334, 0.217, 0.146], [0.201, 0.145, 0.113], [0.53, 0.496, 0.44]],
  maple: [[0.273, 0.091, 0.058], [0.301, 0.27, 0.194], [0.27, 0.237, 0.195], [0.53, 0.496, 0.44]],
  elm: [[0.352, 0.217, 0.12], [0.307, 0.216, 0.148], [0.325, 0.285, 0.23], [0.53, 0.496, 0.44]],
  ficus: [[0.347, 0.459, 0.158], [0.359, 0.328, 0.251], [0.345, 0.317, 0.266], [0.53, 0.496, 0.44]],
  azalea: [[0.363, 0.296, 0.127], [0.354, 0.238, 0.164], [0.335, 0.237, 0.184], [0.53, 0.496, 0.44]],
  cherry: [[0.317, 0.159, 0.076], [0.264, 0.15, 0.11], [0.252, 0.194, 0.161], [0.53, 0.496, 0.44]],
};

const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const VERT = 'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
/** The painters stay ready for the next tree: preparing one takes longer than painting with it. */
const ready = new Map<string, THREE.ShaderMaterial>();
const painter = (frag: string) => { let m = ready.get(frag); if (!m) ready.set(frag, m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: `precision highp float; precision highp int; in vec2 vUv;\n${frag}`, uniforms: { uRnd: { value: null }, uNil: { value: 0 }, uPart: { value: 0 }, s: { value: null }, k: { value: 0 }, z: { value: new THREE.Vector3() } }, depthTest: false, depthWrite: false })); return m; };
function run(r: THREE.WebGLRenderer, to: THREE.WebGLRenderTarget, frag: string, set: Record<string, unknown>) {
  const m = painter(frag); for (const k in set) m.uniforms[k].value = set[k];
  const was = r.getRenderTarget(), tm = r.toneMapping; quad.material = m; r.toneMapping = THREE.NoToneMapping; r.setRenderTarget(to); r.render(quad, cam); r.setRenderTarget(was); r.toneMapping = tm; m.uniforms.s.value = m.uniforms.uRnd.value = null;
}
/** A table of 256 by 256 random colours. */
function table(seed: number): THREE.DataTexture {
  const a = new Uint32Array(65536); let x = seed | 0; for (let i = 0; i < a.length; i++) { x = (x + 0x6d2b79f5) | 0; let h = Math.imul(x ^ (x >>> 15), 1 | x); h ^= h + Math.imul(h ^ (h >>> 7), 61 | h); a[i] = h ^ (h >>> 14); }
  const t = new THREE.DataTexture(new Uint8Array(a.buffer), 256, 256); t.needsUpdate = true; return t;
}
let clouds: THREE.DataTexture | undefined;
/** Smooth noise in space for the bark material, one look-up a point: green holds red as it is one layer further on. */
export function cloudTable(): THREE.DataTexture {
  if (clouds) return clouds; const t = clouds = table(1), d = t.image.data as Uint8Array; for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) d[(y * 256 + x) * 4 + 1] = d[(((y + 151) & 255) * 256 + ((x + 37) & 255)) * 4];
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; return t;
}
/** Prepare all painters of a species in one go, so the graphics driver can work on them side by side. */
function prepare(r: THREE.WebGLRenderer, frags: string[]) {
  const all = new THREE.Group(), to = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }), was = r.getRenderTarget(), tm = r.toneMapping; for (const f of frags) all.add(new THREE.Mesh(quad.geometry, painter(f)));
  r.toneMapping = THREE.NoToneMapping; r.setRenderTarget(to); r.compile(all, cam); r.setRenderTarget(was); r.toneMapping = tm; to.dispose();
}
const tiled = (r: THREE.WebGLRenderer) => ({ depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: Math.min(8, r.capabilities.getMaxAnisotropy()) }) as const;

/** Draws colour and height, or with uPart what is worked out from the height, one after the other: on Windows a shader that fills two textures at once is prepared twice, the second time while everything waits. */
const paints = (body: string, asp: number) => `#define ASP ${asp.toFixed(1)}\n${LIB}\n${body}\nuniform int uPart; out vec4 o; void main(){ vec3 c; float h,r; bark(vUv,c,h,r); h=sat(h); o=uPart<1?vec4(sqrt(max(c,0.)),h):vec4(h,r,c.r,sat(gF)); }`;
/** z: height against width, width in points, and whether this is the fine grain. */
const SLOPES = `uniform sampler2D s; uniform float k; uniform vec3 z; out vec4 o; float h(vec2 u){ return texture(s,u).r; }
    void main(){ vec2 e=vec2(1.,1./z.x)/z.y; vec4 c=texture(s,vUv);
      vec2 g=vec2(h(vUv+vec2(e.x,0.))-h(vUv-vec2(e.x,0.)),h(vUv+vec2(0.,e.y))-h(vUv-vec2(0.,e.y)))*k*z.y*.5; g*=1./max(1.,length(g)/2.6); vec3 n=normalize(vec3(-g,1.));
      float ao=0.; for(int i=1;i<7;i++){ float l=float(i); ao+=clamp((textureLod(s,vUv,l).r-c.r)*k*z.y/exp2(l),0.,1.2); }
      o=vec4(n.xy*.5+.5,z.z>.5?c.br:vec2(1./(1.+.75*ao),c.g)); }`;
/** Height and distance from a crack side by side, and the slope of the second as in SLOPES: one look-up tells how deep a place lies. */
const CRACKED = `uniform sampler2D s; uniform float k; uniform vec3 z; out vec4 o; float h(vec2 u){ return texture(s,u).a; }
    void main(){ vec2 e=vec2(1.,1./z.x)/z.y; vec4 c=texture(s,vUv); vec2 g=vec2(h(vUv+vec2(e.x,0.))-h(vUv-vec2(e.x,0.)),h(vUv+vec2(0.,e.y))-h(vUv-vec2(0.,e.y)))*k*z.y*.5; g*=1./max(1.,length(g)/2.6); o=vec4(c.r,c.a,normalize(vec3(-g,1.)).xy*.5+.5); }`;

/** What it takes to paint one stage, put behind `todo`. The map holds sqrt(colour) and height; nor holds slope (xy), openness (z) and roughness (w). */
function paint(r: THREE.WebGLRenderer, todo: (() => void)[], body: string, w: number, asp: number, seed: number, relief: number, bin: THREE.WebGLRenderTarget[], fine = false, cracks?: (rel: THREE.Texture) => void): Skin {
  const t = new THREE.WebGLRenderTarget(w, w * asp, { ...tiled(r), type: THREE.HalfFloatType }), map = fine ? null : new THREE.WebGLRenderTarget(w, w * asp, tiled(r)), draw = (to: THREE.WebGLRenderTarget, uPart: number) => { const rnd = table(seed); run(r, to, paints(body, asp), { uRnd: rnd, uPart }); rnd.dispose(); };
  todo.push(() => draw(t, 1)); // Slopes need finer heights than eight bits.
  const n = new THREE.WebGLRenderTarget(w, w * asp, tiled(r));
  todo.push(() => { run(r, n, SLOPES, { s: t.texture, k: relief, z: new THREE.Vector3(asp, w, fine ? 1 : 0) }); if (!cracks) t.dispose(); });
  if (!map) { bin.push(n); return { map: n.texture, nor: n.texture }; }
  if (cracks) { const c = new THREE.WebGLRenderTarget(w, w * asp, tiled(r)); todo.push(() => { run(r, c, CRACKED, { s: t.texture, k: relief, z: new THREE.Vector3(asp, w, 0) }); t.dispose(); }); bin.push(c); cracks(c.texture); }
  todo.push(() => draw(map, 0)); bin.push(map, n); return { map: map.texture, nor: n.texture };
}

export function treeBark(r: THREE.WebGLRenderer, id: SpeciesId, seed: number, width: number): TreeBark {
  const bin: THREE.WebGLRenderTarget[] = [], relief = RELIEF[id], s = Math.imul(seed | 0, 0x9e3779b1) >>> 0, small = Math.max(512, width / 2), [grain, amount] = GRAIN[id];
  const todo: (() => void)[] = [], frags = [paints(OLD[id], 2), paints(MID[id], 2), paints(SHOOT[id], 4), paints(DEAD, 2), paints(FINE[grain], 1), SLOPES, CRACKED];
  let rel!: THREE.Texture; const old = paint(r, todo, OLD[id], width, 2, s, relief[0], bin, false, (x) => { rel = x; });
  return {
    old, rel, look: LOOKS[id], way: WAYS[SPECIES[id].bark.way], mid: paint(r, todo, MID[id], small, 2, s + 1e6, relief[1], bin), shoot: paint(r, todo, SHOOT[id], small / 2, 4, s + 2e6, relief[2], bin), dead: paint(r, todo, DEAD, small, 2, s + 3e6, DEAD_RELIEF, bin),
    fine: paint(r, todo, FINE[grain], 512, 1, s + 4e6, 0.05, bin, true).map, relief, grain: amount, width, plain: PLAIN[id].map((c) => new THREE.Vector3(...c)), ready: () => prepare(r, frags), paint: () => { todo.shift()?.(); return todo.length > 0; }, dispose() { for (const t of bin) t.dispose(); },
  };
}
