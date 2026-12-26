import * as THREE from 'three';
import { NOISE } from './glsl.ts';

const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

/** Runs a fragment shader once into a texture. `body` defines `vec4 px(vec2 uv)`. */
export function bake(renderer: THREE.WebGLRenderer, body: string, w: number, h: number, uniforms: Record<string, THREE.IUniform> = {}, opt: { hdr?: boolean; clamp?: boolean; mips?: boolean } = {}): THREE.Texture {
  const rt = new THREE.WebGLRenderTarget(w, h, {
    type: opt.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false,
    generateMipmaps: opt.mips !== false, minFilter: opt.mips === false ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    wrapS: opt.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping, wrapT: opt.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping,
    anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
  });
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: `precision highp float; varying vec2 vUv; ${NOISE}\n${body}\nvoid main(){ gl_FragColor=px(vUv); }`, uniforms, depthTest: false, depthWrite: false });
  quad.material = mat;
  const old = renderer.getRenderTarget(), tm = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setRenderTarget(rt); renderer.render(quad, cam); renderer.setRenderTarget(old);
  renderer.toneMapping = tm;
  mat.dispose();
  return rt.texture;
}

/** Normal (xy), cavity (z) and height (w) from the height stored in a texture's alpha. */
export function bakeNormal(renderer: THREE.WebGLRenderer, src: THREE.Texture, size: number, strength: number): THREE.Texture {
  return bake(renderer, `uniform sampler2D s; uniform float k; float H(vec2 u){return texture2D(s,u).a;}
  vec4 px(vec2 uv){ float e=1./${size.toFixed(1)}; float c=H(uv);
    vec2 g=vec2(H(uv+vec2(e,0))-H(uv-vec2(e,0)),H(uv+vec2(0,e))-H(uv-vec2(0,e)))*.5;
    g+=vec2(H(uv+vec2(3.*e,0))-H(uv-vec2(3.*e,0)),H(uv+vec2(0,3.*e))-H(uv-vec2(0,3.*e)))*.12;
    float ao=0.; for(int i=0;i<12;i++){ float a=float(i)*2.4; float r=(2.+float(i)*1.6)*e; ao+=max(0.,H(uv+vec2(cos(a),sin(a))*r)-c); }
    vec3 n=normalize(vec3(-g*k,1.)); return vec4(n.xy*.5+.5,clamp(1.-ao*.42,0.,1.),c); }`,
  size, size, { s: { value: src }, k: { value: strength } });
}

/* Colours are written as sqrt(linear) to keep precision in the darks; the bark shader squares them. */
const BARK_BODY: Record<string, string> = {
  // Thick plates split by deep dark fissures.
  pine: `vec4 px(vec2 u){ vec2 w=u+vec2(fbm2(u*6.,vec2(6.),4)-.5,fbm2(u*6.+3.1,vec2(6.),4)-.5)*.13;
    vec3 v=voro(w*vec2(5.,3.),vec2(5.,3.),.95); vec3 v2=voro(w*vec2(14.,9.)+.3,vec2(14.,9.),.95); float e=v.y-v.x;
    float plate=smoothstep(.0,.2,e); float fl=fbm2(u*vec2(10.,16.),vec2(10.,16.),5);
    float lay=floor(fl*7.)/7.; float h=plate*(.55+.3*lay)+.1*smoothstep(0.,.12,v2.y-v2.x)*plate+.05*fbm2(u*60.,vec2(60.),3);
    vec3 deep=vec3(.035,.022,.016), a=vec3(.21,.155,.12), b=vec3(.32,.19,.125), g=vec3(.33,.3,.27);
    vec3 c=mix(a,b,smoothstep(.35,.7,fbm2(u*5.+9.,vec2(5.),4))); c=mix(c,g,smoothstep(.45,.75,lay)*.75); c*=.7+.6*fl; c=mix(deep,c,smoothstep(.05,.5,plate*(.4+h)));
    c*=.85+.3*v.z; return vec4(sqrt(c),h); }`,
  larch: `vec4 px(vec2 u){ vec2 w=u+vec2(fbm2(u*7.,vec2(7.),4)-.5,fbm2(u*7.+3.1,vec2(7.),4)-.5)*.12;
    vec3 v=voro(w*vec2(7.,5.),vec2(7.,5.),.95); float e=v.y-v.x; float plate=smoothstep(0.,.2,e); float fl=fbm2(u*vec2(14.,20.),vec2(14.,20.),5);
    float h=plate*(.6+.3*fl)+.06*fbm2(u*60.,vec2(60.),3);
    vec3 c=mix(vec3(.24,.17,.14),vec3(.34,.23,.185),fl); c=mix(c,vec3(.33,.31,.29),smoothstep(.5,.8,fbm2(u*8.+4.,vec2(8.),4))*.6); c=mix(vec3(.07,.035,.025),c,smoothstep(.05,.6,plate)); return vec4(sqrt(c*(.85+.3*v.z)),h); }`,
  // Long peeling fibres.
  juniper: `vec4 px(vec2 u){ float wv=(fbm2(vec2(u.x*3.,u.y*2.),vec2(3.,2.),3)-.5)*.07; vec2 q=vec2(u.x+wv,u.y);
    float a=fbm2(q*vec2(22.,2.),vec2(22.,2.),6), b=fbm2(q*vec2(44.,4.)+5.,vec2(44.,4.),4), s=fbm2(q*vec2(9.,1.)+2.,vec2(9.,1.),4);
    float ridge=1.-abs(a*2.-1.); float strip=smoothstep(.42,.6,s); float h=.35*ridge+.3*b+.35*strip*(.6+.4*a);
    vec3 red=vec3(.27,.12,.07), gr=vec3(.27,.21,.165), dk=vec3(.06,.03,.022); vec3 c=mix(red,gr,smoothstep(.35,.7,b*.5+strip*.45)); c=mix(dk,c,smoothstep(.14,.52,h)); c*=.75+.55*b; return vec4(sqrt(c),h); }`,
  maple: `vec4 px(vec2 u){ float a=fbm2(u*vec2(5.,3.),vec2(5.,3.),6), st=fbm2(u*vec2(26.,3.)+4.,vec2(26.,3.),4), f=fbm2(u*48.,vec2(48.),3);
    float cr=smoothstep(.0,.035,abs(fbm2(u*vec2(12.,2.)+8.,vec2(12.,2.),4)-.5)); float h=.45+.22*a+.12*st+.07*f-.16*(1.-cr);
    vec3 c=mix(vec3(.24,.225,.17),vec3(.39,.36,.29),a); c=mix(c,vec3(.31,.33,.22),smoothstep(.5,.72,fbm2(u*4.+2.,vec2(4.),5))*.5);
    float li=smoothstep(.66,.74,fbm2(u*9.+1.,vec2(9.),5)); c=mix(c,vec3(.5,.52,.44),li*.55); c*=.78+.4*st; c*=mix(.6,1.,cr); return vec4(sqrt(c),h+li*.04); }`,
  // Lace bark: thin flakes lifting to orange beneath.
  elm: `vec4 px(vec2 u){ vec2 w=u+vec2(fbm2(u*5.,vec2(5.),4)-.5,fbm2(u*5.+2.3,vec2(5.),4)-.5)*.16; vec3 v=voro(w*vec2(8.,8.),vec2(8.),1.), v2=voro(w*vec2(19.,17.)+.2,vec2(19.,17.),1.);
    float f=fbm2(u*22.,vec2(22.),5); float lift=smoothstep(.42,.5,v.z)*.5+smoothstep(.6,.66,v2.z)*.3; float edge=smoothstep(0.,.09,v.y-v.x);
    float h=.3+lift*edge+.16*f-.1*(1.-smoothstep(0.,.08,v2.y-v2.x)); vec3 c=mix(vec3(.36,.2,.11),vec3(.31,.28,.23),smoothstep(.2,.6,lift+.2*f)); c=mix(c,vec3(.27,.29,.2),smoothstep(.55,.7,fbm2(u*4.+6.,vec2(4.),4))*.5);
    c*=.68+.6*f; c*=mix(.5,1.,edge); return vec4(sqrt(c),h); }`,
  ficus: `vec4 px(vec2 u){ float a=fbm2(u*vec2(4.,4.),vec2(4.),6), hz=fbm2(u*vec2(5.,40.),vec2(5.,40.),4), f=fbm2(u*50.,vec2(50.),3);
    vec3 v=voro(u*vec2(20.,26.),vec2(20.,26.),1.); float len=smoothstep(.2,.1,v.x)*step(.62,v.z); float h=.5+.15*a+.13*hz+.07*f+len*.12;
    vec3 c=mix(vec3(.3,.27,.22),vec3(.47,.435,.37),a); c=mix(c,vec3(.34,.33,.25),smoothstep(.55,.75,fbm2(u*6.+3.,vec2(6.),4))*.5); c*=.82+.32*hz; c=mix(c,vec3(.52,.42,.31),len*.6); return vec4(sqrt(c),h); }`,
  azalea: `vec4 px(vec2 u){ vec2 w=u+vec2(fbm2(u*6.,vec2(6.),4)-.5,0.)*.1; float a=fbm2(w*vec2(14.,4.),vec2(14.,4.),5), s=smoothstep(.45,.53,fbm2(w*vec2(9.,3.)+5.,vec2(9.,3.),5)), f=fbm2(u*40.,vec2(40.),3);
    float h=.3+.35*s+.25*a+.08*f; vec3 c=mix(vec3(.33,.16,.1),vec3(.38,.31,.25),s*.8); c*=.6+.75*a; return vec4(sqrt(c),h); }`,
  // Horizontal lenticels on a satin skin.
  cherry: `vec4 px(vec2 u){ float a=fbm2(u*vec2(4.,8.),vec2(4.,8.),5), bnd=fbm2(u*vec2(3.,26.),vec2(3.,26.),4), f=fbm2(u*44.,vec2(44.),3); vec2 q=u*vec2(6.,22.); q.x+=h21(vec2(mod(floor(q.y),22.),3.))*6.;
    vec3 v=voro(q,vec2(6.,22.),.8); float l=smoothstep(.5,.3,abs(v.x))*step(.45,v.z)*smoothstep(.3,.6,bnd+.1); float h=.45+.14*bnd+.08*a+.05*f+l*.24;
    vec3 c=mix(vec3(.2,.115,.09),vec3(.34,.25,.21),a); c*=.75+.45*bnd; c=mix(c,vec3(.46,.33,.24),l*.75); return vec4(sqrt(c),h); }`,
  young: `vec4 px(vec2 u){ float a=fbm2(u*vec2(12.,3.),vec2(12.,3.),5), f=fbm2(u*40.,vec2(40.),3); vec3 v=voro(u*vec2(9.,13.),vec2(9.,13.),1.); float l=smoothstep(.17,.08,v.x)*step(.5,v.z);
    float h=.5+.2*a+.08*f+l*.14; return vec4(sqrt(vec3(.62+.5*a)*mix(1.,1.35,l)*.62),h); }`,
  // Silvered grain with checks.
  dead: `vec4 px(vec2 u){ float wv=(fbm2(u*vec2(3.,2.),vec2(3.,2.),4)-.5)*.14; vec2 q=vec2(u.x+wv,u.y); float a=fbm2(q*vec2(26.,2.),vec2(26.,2.),5), b=fbm2(q*vec2(70.,4.)+3.,vec2(70.,4.),3), s=fbm2(q*vec2(10.,1.)+6.,vec2(10.,1.),4);
    float ck=smoothstep(0.,.05,abs(s-.5)); float h=.3+.35*a+.2*b+.2*ck; vec3 c=mix(vec3(.5,.45,.37),vec3(.78,.75,.68),smoothstep(.25,.7,a*.7+b*.35)); c=mix(vec3(.16,.13,.1),c,.25+.75*ck); return vec4(sqrt(c),h); }`,
};
export interface BarkSet { map: THREE.Texture; nor: THREE.Texture }
const cache = new Map<string, BarkSet>();
export function barkSet(r: THREE.WebGLRenderer, kind: string): BarkSet {
  let s = cache.get(kind);
  if (!s) {
    const map = bake(r, BARK_BODY[kind], 1024, 1024);
    const k = ({ pine: 34, larch: 28, juniper: 26, elm: 20, dead: 20, azalea: 20, cherry: 12, maple: 12, ficus: 11, young: 10 } as Record<string, number>)[kind];
    s = { map, nor: bakeNormal(r, map, 1024, k) }; cache.set(kind, s);
  }
  return s;
}

export function woodSet(r: THREE.WebGLRenderer): BarkSet {
  const map = bake(r, `vec4 px(vec2 u){ vec2 q=u*vec2(1.,3.); float wv=fbm2(u*vec2(2.,3.),vec2(2.,3.),4); float ring=fbm2(vec2(u.x*2.+wv*.35,u.y*14.+wv*2.6),vec2(2.,14.),3); float g=.5+.5*sin((u.y*9.+wv*2.2+ring*.7)*6.283*2.); g=pow(g,1.6);
    float fib=fbm2(u*vec2(8.,240.),vec2(8.,240.),4), f2=fbm2(u*vec2(24.,500.),vec2(24.,500.),2); float pore=smoothstep(.62,.75,fbm2(u*vec2(20.,320.)+4.,vec2(20.,320.),3));
    float v=.55+.32*(1.-g)+.28*(fib-.5)+.14*(f2-.5)-pore*.2; v*=.85+.3*fbm2(u*3.+7.,vec2(3.),4); return vec4(vec3(v,1.-g,pore),.4+.3*(1.-g)+.25*fib-.25*pore); }`, 2048, 2048);
  return { map, nor: bakeNormal(r, map, 2048, 7) };
}
