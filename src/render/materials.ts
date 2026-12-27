import * as THREE from 'three';
import { NOISE } from './glsl.ts';
import { barkSet } from './bake.ts';
import type { Species } from '../sim/species.ts';

/** Uniforms shared by everything that belongs to one tree. */
export interface TreeUniforms {
  uTime: THREE.IUniform<number>;
  uWind: THREE.IUniform<number>;
  uState: THREE.IUniform<THREE.DataTexture>;
  uPulse: THREE.IUniform<number>;
  uSnow: THREE.IUniform<number>;
  /** 0 shows the tree as it was a moment ago, 1 as it is now; in between it grows. */
  uGrow: THREE.IUniform<number>;
}
const STATE_W = 128, STATE_H = 64;
export function makeTreeUniforms(): TreeUniforms {
  const tex = new THREE.DataTexture(new Uint8Array(STATE_W * STATE_H * 4), STATE_W, STATE_H, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return { uTime: { value: 0 }, uWind: { value: 0.5 }, uState: { value: tex }, uPulse: { value: 0 }, uSnow: { value: 0 }, uGrow: { value: 1 } };
}

const STATE_VERT = `
uniform sampler2D uState; varying float vMark;
float readMark(float id){ int i=int(id+.5); return texelFetch(uState,ivec2(i%${STATE_W},i/${STATE_W}),0).r*255.; }`;
/** Marks: 1 selected (warm light), 2 to be removed (red), 3 worked on (cool green). */
const MARK_FRAG = `
  if(vMark>.5){ vec3 mk = vMark<1.5?vec3(1.,.72,.34):vMark<2.5?vec3(1.,.13,.06):vec3(.55,.95,.6);
    float rim=pow(1.-saturate(dot(normal,normalize(vViewPosition))),1.6);
    float p=.6+.4*uPulse; diffuseColor.rgb=mix(diffuseColor.rgb,mk*.55,vMark<1.5?.22:.6); totalEmissiveRadiance+=mk*(vMark<1.5?.05+.5*rim:.1+.35*rim)*p; }`;

const COT = `
vec3 bumpFrom(vec3 N,vec3 V,vec2 uv,vec3 m){ vec3 q0=dFdx(V),q1=dFdy(V); vec2 a=dFdx(uv),b=dFdy(uv);
  vec3 c1=cross(q1,N),c0=cross(N,q0); vec3 T=c1*a.x+c0*b.x,B=c1*a.y+c0*b.y; float d=max(dot(T,T),dot(B,B)); float s=d==0.?0.:inversesqrt(d);
  return normalize(T*(m.x*s)+B*(m.y*s)+N*m.z); }`;

/** Wood and wire grow from where each point was (aPos0) to where it is. */
const GROW_PARS = 'attribute vec3 aPos0; uniform float uGrow;', GROW_POS = 'vec3 transformed=mix(aPos0,position,uGrow);';
/** Shadows of wood and wire have to grow along with them. */
export function growDepth(u: TreeUniforms): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${GROW_PARS}`).replace('#include <begin_vertex>', GROW_POS); };
  m.customProgramCacheKey = () => 'growdepth';
  return m;
}

export function barkMaterial(r: THREE.WebGLRenderer, sp: Species, u: TreeUniforms): THREE.MeshStandardMaterial {
  const old = barkSet(r, sp.id), young = barkSet(r, 'young'), dead = barkSet(r, 'dead');
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
  const youngCol = { juniper: [0.3, 0.2, 0.12], pine: [0.42, 0.3, 0.18], maple: [0.3, 0.27, 0.15], elm: [0.32, 0.25, 0.18], ficus: [0.5, 0.48, 0.4], azalea: [0.36, 0.24, 0.16], cherry: [0.31, 0.19, 0.14], larch: [0.55, 0.42, 0.26] }[sp.id];
  const shootCol = { juniper: [0.3, 0.42, 0.14], pine: [0.62, 0.6, 0.36], maple: [0.5, 0.16, 0.09], elm: [0.45, 0.36, 0.16], ficus: [0.42, 0.55, 0.2], azalea: [0.45, 0.42, 0.18], cherry: [0.44, 0.26, 0.13], larch: [0.66, 0.55, 0.3] }[sp.id];
  // Grain too fine for the baked bark, drawn only up close: cells across and along one tile of bark, and how strong.
  const grain = { juniper: [760, 44, 1], pine: [420, 300, 0.85], larch: [480, 300, 0.8], maple: [520, 150, 0.6], elm: [500, 380, 0.75], ficus: [460, 210, 0.55], azalea: [640, 90, 0.8], cherry: [300, 720, 0.5] }[sp.id];
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, {
      uGrain: { value: new THREE.Vector3(...grain) },
      tOld: { value: old.map }, tOldN: { value: old.nor }, tYng: { value: young.map }, tYngN: { value: young.nor }, tDead: { value: dead.map }, tDeadN: { value: dead.nor },
      uYoung: { value: new THREE.Vector3(...youngCol) }, uShoot: { value: new THREE.Vector3(...shootCol) },
    });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aData; attribute float aNode; attribute vec3 aJoin; attribute vec4 aWas; ${GROW_PARS} varying vec4 vData; varying vec2 vBk; varying vec3 vJoin; varying vec3 vW; varying vec3 vWN;${STATE_VERT}`)
      .replace('#include <begin_vertex>', `${GROW_POS}
      vData=vec4(mix(aWas.z,aData.x,uGrow),aData.yz,mix(aWas.w,aData.w,uGrow)); vBk=vec2(uv.x,mix(aWas.x,uv.y,uGrow)); vJoin=vec3(aJoin.x,mix(aWas.y,aJoin.y,uGrow),aJoin.z);
      vW=(modelMatrix*vec4(transformed,1.)).xyz; vWN=normalize(mat3(modelMatrix)*normal); vMark=readMark(aNode);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D tOld,tOldN,tYng,tYngN,tDead,tDeadN; uniform vec3 uYoung,uShoot; uniform float uPulse,uSnow; varying vec4 vData; varying vec2 vBk; varying vec3 vJoin; varying vec3 vW; varying vec3 vWN; varying float vMark; ${NOISE} ${COT}
      vec4 bkN,bkN2; float bkAO,bkCut,bkDead,bkJ,bkFine; vec2 bkSlope; uniform vec3 uGrain;
      // Fibres, pores and grit between the texels of the baked bark.
      float grainAt(vec2 u,vec2 f){ vec2 p=fract(u)*f; return vn2(p,f)*.5+vn2(p*2.+17.3,f*2.)*.3+vn2(p*4.+5.1,f*4.)*.2; }
      // Bark of one age at one place of the skin: colour, relief and how dead it is.
      void barkAt(vec2 u,vec2 dx,vec2 dy,float big,out vec3 col,out vec4 n,out float dd){
        vec4 cO=textureGrad(tOld,u,dx,dy), cY=textureGrad(tYng,u,dx,dy), cD=textureGrad(tDead,u,dx,dy); vec4 nO=textureGrad(tOldN,u,dx,dy), nY=textureGrad(tYngN,u,dx,dy), nD=textureGrad(tDeadN,u,dx,dy);
        float ag=smoothstep(.08,.6,vData.x+(cO.a-.5)*.25); vec3 yc=cY.rgb*cY.rgb*uYoung; yc=mix(yc,cY.rgb*cY.rgb*uShoot*1.15,vData.w);
        col=mix(yc,cO.rgb*cO.rgb,ag); n=mix(nY,nO,ag); col*=.8+.4*big;
        dd=smoothstep(.35,.65,vData.y+(cD.a-.5)*.2); vec3 dc=cD.rgb*cD.rgb; dc=mix(dc,dc*vec3(.84,.9,.74),smoothstep(.5,.8,big)*.5); col=mix(col,dc,dd); n=mix(n,nD,dd); }`)
      .replace('#include <map_fragment>', `
      float big=fbm3(vW*3.); vec3 col; barkAt(vBk,dFdx(vBk),dFdy(vBk),big,col,bkN,bkDead); bkJ=0.; bkN2=bkN;
      // Where a branch leaves its parent, the parent's bark runs up over the collar and gives way along its own cracks.
      vec2 jx=dFdx(vJoin.xy), jy=dFdy(vJoin.xy);
      if(vJoin.z>.003){ vec3 c2; float d2; barkAt(vJoin.xy,jx,jy,big,c2,bkN2,d2); bkJ=clamp(vJoin.z+(bkN2.w-.5)*2.4*vJoin.z*(1.-vJoin.z),0.,1.); bkJ=bkJ*bkJ*(3.-2.*bkJ); col=mix(col,c2,bkJ); bkDead=mix(bkDead,d2,bkJ); }
      bkFine=smoothstep(.0019,.0005,max(length(dFdx(vBk)),length(dFdy(vBk))))*(1.-vData.z); bkSlope=vec2(0.);
      if(bkFine>.01){ vec2 gf=bkDead>.5?vec2(900.,48.):uGrain.xy; float gs=bkFine*(bkDead>.5?1.:uGrain.z*(.4+.6*smoothstep(.05,.5,vData.x)));
        float h0=grainAt(vBk,gf), hu=grainAt(vBk+vec2(.4/gf.x,0.),gf), hv=grainAt(vBk+vec2(0.,.4/gf.y),gf);
        bkSlope=vec2(hu-h0,(hv-h0)*gf.y/gf.x)*2.5*gs; col*=1.+(h0-.5)*.55*gs; col*=1.-.25*gs*smoothstep(.42,.2,h0); }
      // moss creeping up from the soil on the shaded side
      float ms=smoothstep(.34,.0,vW.y+.14*fbm3(vW*9.))*smoothstep(.45,.62,fbm3(vW*7.+4.))*step(.02,vData.x)*(1.-bkDead); col=mix(col,vec3(.07,.1,.025),ms*.65);
      col*=mix(.55,1.,smoothstep(-.06,.14,vW.y));
      bkCut=vData.z; if(bkCut>.01){ float d=length(vBk-.5)*2.; float g=.5+.5*sin(d*46.+fbm3(vW*30.)*4.); vec3 cc=mix(vec3(.62,.45,.26),vec3(.44,.29,.15),g*.5+.35*smoothstep(.3,.0,d)); cc*=.85+.3*h21(floor(vBk*180.)); col=mix(col,cc,bkCut); }
      bkAO=mix(.35,1.,mix(bkN.z,bkN2.z,bkJ));
      float sn=uSnow*smoothstep(.35,.8,vWN.y+.35*(fbm3(vW*14.)-.5)); col=mix(col,vec3(.86,.9,.96),sn);
      diffuseColor.rgb=col*bkAO;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=mix(${sp.id === 'cherry' ? '.6' : '.94'},.68,bkDead)+.12*(1.-mix(bkN.z,bkN2.z,bkJ)); roughnessFactor=clamp(roughnessFactor,.2,1.);`)
      .replace('#include <normal_fragment_maps>', `{ float k=(1.-bkCut)*mix(.55,1.,max(vData.x*1.6,bkDead)); vec3 t=vec3(bkN.xy*2.-1.,0.)*k; t.xy-=bkSlope; t.z=sqrt(max(.05,1.-dot(t.xy,t.xy))); vec3 nA=bumpFrom(normal,-vViewPosition,vBk,t);
        if(bkJ>.003){ vec3 t2=vec3(bkN2.xy*2.-1.,0.)*k; t2.z=sqrt(max(.05,1.-dot(t2.xy,t2.xy))); nA=normalize(mix(nA,bumpFrom(normal,-vViewPosition,vJoin.xy,t2),bkJ)); } normal=nA; }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${MARK_FRAG}`);
  };
  m.customProgramCacheKey = () => 'bark' + sp.id;
  return m;
}

export function wireMaterial(u: TreeUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.42, 0.21, 0.11), metalness: 0.9, roughness: 0.36, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float aNode; ${GROW_PARS}${STATE_VERT}`).replace('#include <begin_vertex>', `${GROW_POS}\nvMark=readMark(aNode);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vMark; uniform float uPulse;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${MARK_FRAG}`);
  };
  return m;
}

/* ---------- foliage ---------- */

const FLUTTER = `
  float fl=aData.x*6.283+growMat[3].x*2.+growMat[3].z*1.6; float reachK=dot(position,position);
  transformed.y+=(sin(uTime*2.1+fl)+.5*sin(uTime*5.3+fl*3.))*uWind*.055*reachK; transformed.x+=sin(uTime*1.7+fl*2.)*uWind*.04*reachK;`;

/**
 * Foliage looks up its shadow a little towards the light instead of along its normal. A leaf is lit from both sides,
 * so the usual offset pushed the far side into its own shadow, and the finer levels of detail are not the shape that
 * was drawn into the shadow map.
 */
const SHADOW_VERT = THREE.ShaderChunk.shadowmap_vertex.replace('shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias',
  '-normalize( vec3( directionalShadowMatrix[ i ][ 0 ][ 2 ], directionalShadowMatrix[ i ][ 1 ][ 2 ], directionalShadowMatrix[ i ][ 2 ][ 2 ] ) ) * ( directionalLightShadows[ i ].shadowNormalBias * 2.2 )');

/** Shadows on foliage seen up close: an even blur, where the stock filter turns its few scattered samples into a stipple. */
const SHADOW_FRAG = `#include <shadowmap_pars_fragment>
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 0
float leafShadow(sampler2DShadow map,vec2 size,float intensity,float bias,float radius,vec4 c){
  c.xyz/=c.w;
  #ifdef USE_REVERSED_DEPTH_BUFFER
    c.z-=bias;
  #else
    c.z+=bias;
  #endif
  if(c.x<0.||c.x>1.||c.y<0.||c.y>1.||c.z>1.) return 1.;
  vec2 e=radius*.62/size; float s=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) s+=texture(map,vec3(c.xy+vec2(x,y)*e,c.z));
  return mix(1.,s/9.,intensity); }
#else
  #define leafShadow getShadow
#endif`;

/**
 * Fine detail drawn by the fragment shader on the closer levels of detail, so it stays sharp at any zoom.
 * Geometry for it carries `uv` and `aLeaf`, read as vQ and vLeaf; what they mean is up to the kind of leaf.
 *  - `pre` runs before the colour of the season: it must declare `vec4 tx` (r shade around .6, g veins, b special, a 1)
 *    and may set lfH (height, in units of the leaf), lfR (roughness factor) and lfAO.
 *  - `post` runs after it and may change col, lfT (how much light passes) and lfTC (its colour).
 */
export interface LeafDetail { key: string; pars: string; pre: string; post: string }
export interface LeafLook { kind: 'blade' | 'spray' | 'tuft' | 'petal'; tex?: THREE.Texture; colors?: THREE.Color[]; detail?: LeafDetail }

export function leafMaterial(sp: Species, u: TreeUniforms, look: LeafLook): { mat: THREE.MeshStandardMaterial; depth: THREE.MeshDepthMaterial } {
  const petal = look.kind === 'petal', textured = !!look.tex, det = look.detail;
  const f = sp.foliage;
  const au = [0, 1, 2, 3].map((i) => new THREE.Vector3(...f.autumn[i % f.autumn.length]));
  const m = new THREE.MeshStandardMaterial({
    roughness: petal ? 0.7 : { juniper: 0.7, pine: 0.5, ficus: 0.34, azalea: 0.55, maple: 0.62, elm: 0.52, cherry: 0.55, larch: 0.62 }[sp.id], metalness: 0, side: THREE.DoubleSide,
    map: look.tex ?? null, alphaTest: textured ? 0.42 : 0, alphaToCoverage: textured,
  });
  const petals = (look.colors ?? []).concat(Array(3).fill(new THREE.Color(1, 1, 1))).slice(0, 3).map((c) => new THREE.Vector3(c.r, c.g, c.b));
  // Every leaf grows from where and how big it was a moment ago (aMat0) to where it is: three.js reads its place from growMat instead of instanceMatrix.
  const patchVert = (vs: string) => vs.replace(/#include <(\w+)>/g, (m, n: string) => { const c = (THREE.ShaderChunk as Record<string, string>)[n]; return c && c.includes('instanceMatrix') ? c.replaceAll('instanceMatrix', 'growMat') : m; })
    .replace('#include <common>', `#include <common>
      attribute vec4 aData; attribute vec4 aData0; attribute mat4 aMat0; uniform float uTime,uWind,uGrow;`)
    .replace('void main() {', 'void main() {\n mat4 growMat=mat4(mix(aMat0[0],instanceMatrix[0],uGrow),mix(aMat0[1],instanceMatrix[1],uGrow),mix(aMat0[2],instanceMatrix[2],uGrow),mix(aMat0[3],instanceMatrix[3],uGrow));')
    .replace('#include <begin_vertex>', `#include <begin_vertex>${FLUTTER}`);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, {
      uSpring: { value: new THREE.Vector3(...f.spring) }, uSummer: { value: new THREE.Vector3(...f.summer) }, uAut: { value: au }, uPetal: { value: petals },
      uTrans: { value: petal ? 0.75 : { juniper: 0.28, pine: 0.22, ficus: 0.42, azalea: 0.45, maple: 0.72, elm: 0.66, cherry: 0.8, larch: 0.55 }[sp.id] },
    });
    s.vertexShader = patchVert(s.vertexShader).replace('attribute vec4 aData;', `attribute vec4 aData; attribute vec3 aTint; varying vec4 vData; varying vec3 vTint; varying vec3 vLP; varying float vUpN;${det ? ' attribute vec4 aLeaf; varying vec4 vLeaf; varying vec2 vQ; varying float vSc;' : ''}${STATE_VERT}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vData=vec4(aData.x,mix(aData0.y,aData.y,uGrow),aData.z,mix(aData0.w,aData.w,uGrow)); vTint=aTint; vLP=position; vMark=readMark(aData.z); vUpN=normalize(mat3(growMat)*normal).y;${det ? ' vLeaf=aLeaf; vQ=uv; vSc=length(growMat[2].xyz);' : ''}`)
      .replace('#include <shadowmap_vertex>', SHADOW_VERT);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec3 uSpring,uSummer,uAut[4],uPetal[3]; uniform float uTrans,uPulse,uSnow; varying vec4 vData; varying vec3 vTint; varying vec3 vLP; varying float vMark; varying float vUpN; ${NOISE}
      float lfT; vec3 lfTC=${petal ? 'vec3(1.1,.9,.98)' : 'vec3(1.25,1.2,.62)'}; float lfH=0.,lfR=1.,lfAO=1.;
      ${det ? `varying vec4 vLeaf; varying vec2 vQ; varying float vSc;
${det.pars}` : ''}`)
      .replace('#include <map_fragment>', `
      ${det ? det.pre : textured ? 'vec4 tx=texture2D(map,vMapUv); diffuseColor.a=tx.a;' : 'vec4 tx=vec4(1.,.5,0.,1.);'}
      ${petal ? `
      vec3 col=mix(uPetal[0],uPetal[1],smoothstep(.25,.75,vData.x)); col=mix(col,uPetal[2],tx.g*.75); col*=.82+.25*tx.r; col=mix(col,vec3(.75,.5,.14),tx.b); lfT=uTrans*(1.-tx.b);
      ` : `
      float sm=clamp(vData.y,0.,1.), at=clamp(vData.y-1.,0.,1.);
      vec3 col=mix(uSpring,uSummer,smoothstep(.15,.95,sm));
      int ai=int(vData.x*3.99); vec3 ac=uAut[ai]; float edge=clamp(length(vLP.xz)*.8,0.,1.); at=clamp(at*1.7-.35*(1.-edge)-.3*tx.g,0.,1.);
      vec3 yl=vec3(.62,.5,.1); col=mix(col,mix(yl,ac,smoothstep(.3,.9,at)),smoothstep(0.,.5,at));
      col*=.72+.56*fract(vData.x*7.31); col=mix(col,col*vec3(1.18,1.02,.7),fract(vData.x*13.7)*.4);
      col*=vTint; col=mix(col,vec3(.34,.25,.12),smoothstep(.2,1.,vData.w)*(.4+.6*edge));
      ${textured ? 'col*=.62+.62*tx.r; col=mix(col,col*1.45+vec3(.035,.04,.012),tx.g*.55);' : ''}
      lfT=uTrans*(1.-.5*vData.w)*(1.-.35*tx.g);`}
      ${det ? det.post : ''}
      float sn=uSnow*smoothstep(.2,.7,abs(vUpN)); col=mix(col,vec3(.86,.9,.96),sn*.85);
      diffuseColor.rgb=col*lfAO;`)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
      // Light through the leaf: the far side glows in the leaf's own, warmer colour.
      void RE_Leaf(const in IncidentLight l,const in vec3 p,const in vec3 n,const in vec3 v,const in vec3 cn,const in PhysicalMaterial mt,inout ReflectedLight rl){
        RE_Direct_Physical(l,p,n,v,cn,mt,rl);
        float b=saturate(-dot(n,l.direction)); float fwd=pow(saturate(dot(-v,l.direction)),3.);
        vec3 tc=mt.diffuseColor*lfTC; rl.directDiffuse+=l.color*tc*lfT*(b*.85+fwd*.5+.08)*RECIPROCAL_PI*1.6; }
      #undef RE_Direct
      #define RE_Direct RE_Leaf`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${MARK_FRAG}`);
    if (det) s.fragmentShader = s.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(roughness*lfR,.06,1.);')
      // Relief from the height the detail gave, after Mikkelsen's bump mapping of unparametrised surfaces.
      .replace('#include <normal_fragment_maps>', `{ float h=lfH*vSc; vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition); vec3 r1=cross(sy,normal), r2=cross(normal,sx);
        float dt=dot(sx,r1)*faceDirection; vec3 g=sign(dt)*(dFdx(h)*r1+dFdy(h)*r2); normal=normalize(abs(dt)*normal-g); }`);
    let lights = THREE.ShaderChunk.lights_fragment_begin;
    if (det) { lights = lights.replace(/getShadow\( directionalShadowMap/g, 'leafShadow( directionalShadowMap'); s.fragmentShader = s.fragmentShader.replace('#include <shadowmap_pars_fragment>', SHADOW_FRAG); }
    // Petals are thin enough to stay bright in each other's shade.
    if (petal) lights = lights.replace(/\? (getShadow|leafShadow)\(/g, '? .5+.5*$1(');
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', lights);
  };
  m.customProgramCacheKey = () => 'leaf' + sp.id + look.kind + (det?.key ?? '');
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: look.tex ?? null, alphaTest: textured ? 0.42 : 0, side: THREE.DoubleSide });
  depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = patchVert(s.vertexShader); };
  depth.customProgramCacheKey = () => 'leafdepth' + look.kind;
  return { mat: m, depth };
}
