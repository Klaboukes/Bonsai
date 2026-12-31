import * as THREE from 'three';
import { LEAST } from './near.ts';
import { NOISE } from './glsl.ts';
import { grain } from './leaves/grain.ts';
import { DEAD_RELIEF, cloudTable, type TreeBark } from './bark.ts';
import type { Species } from '../sim/species.ts';
import { SCAN_LEAF, scanTexture } from './scan.ts';

/** Uniforms shared by everything that belongs to one tree. */
export interface TreeUniforms {
  uTime: THREE.IUniform<number>;
  /** How the old bark of this tree answers to stretch, and how it folds where two barks meet (LOOKS in bark.ts). */
  uGap: THREE.IUniform<THREE.Vector4>;
  uWay: THREE.IUniform<THREE.Vector4>;
  uFold: THREE.IUniform<THREE.Vector4>;
  uWind: THREE.IUniform<number>;
  uState: THREE.IUniform<THREE.DataTexture>;
  uPulse: THREE.IUniform<number>;
  uSnow: THREE.IUniform<number>;
  /** Time of year, 0..1 from midwinter. */
  uPhase: THREE.IUniform<number>;
  /** 0 shows the tree as it was a moment ago, 1 as it is now; in between it grows. */
  uGrow: THREE.IUniform<number>;
  /** How far the painted bark has come up through the plain one that stands in for it, 0 to 1. */
  uShown: THREE.IUniform<number>;
  /** The old bark of this tree, its colour and height, and how it lifts the mesh: depth against its tile, and the level of detail that suits the mesh. */
  uBark: THREE.IUniform<THREE.Texture | null>;
  uLift: THREE.IUniform<THREE.Vector3>;
  /** The place of the eye for which the wood near it was divided (near.ts) and how long an edge is there against its distance; and how far that has come in, 0 to 1. */
  uNear: THREE.IUniform<THREE.Vector4>;
  uNearK: THREE.IUniform<number>;
  /** Looking inside (scan.ts): numbers for every joint, then whether it is on (x), how fast and which way the bands move, how far the season lets them, and how many there are to a metre; and the colours of the lens. */
  uScan: THREE.IUniform<THREE.DataTexture>;
  uScanK: THREE.IUniform<THREE.Vector4>;
  uScanC: THREE.IUniform<THREE.Vector3[]>;
}
const STATE_W = 128, STATE_H = 64;
export function makeTreeUniforms(): TreeUniforms {
  const tex = new THREE.DataTexture(new Uint8Array(STATE_W * STATE_H * 4), STATE_W, STATE_H, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return { uTime: { value: 0 }, uWind: { value: 0.5 }, uState: { value: tex }, uPulse: { value: 0 }, uSnow: { value: 0 }, uPhase: { value: 0.5 }, uGrow: { value: 1 }, uShown: { value: 1 }, uBark: { value: null }, uGap: { value: new THREE.Vector4() }, uWay: { value: new THREE.Vector4() }, uFold: { value: new THREE.Vector4() }, uLift: { value: new THREE.Vector3(0, 5) }, uNear: { value: new THREE.Vector4(0, 0, 0, 1) }, uNearK: { value: 0 }, uScan: { value: scanTexture() }, uScanK: { value: new THREE.Vector4() }, uScanC: { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector3()) } };
}

export const STATE_VERT = `
uniform sampler2D uState; varying float vMark;
float readMark(float id){ int i=int(id+.5); return texelFetch(uState,ivec2(i%${STATE_W},i/${STATE_W}),0).r*255.; }`;
/** Marks: 1 selected (warm light), 2 to be removed (red), 3 worked on (cool green). */
export const MARK_FRAG = `
  if(vMark>.5){ vec3 mk = vMark<1.5?vec3(1.,.72,.34):vMark<2.5?vec3(1.,.13,.06):vec3(.55,.95,.6);
    float rim=pow(1.-saturate(dot(normal,normalize(vViewPosition))),1.6);
    float p=.6+.4*uPulse; diffuseColor.rgb=mix(diffuseColor.rgb,mk*.55,vMark<1.5?.22:.6); totalEmissiveRadiance+=mk*(vMark<1.5?.05+.5*rim:.1+.35*rim)*p; }`;

/** lev: bark at level n goes 2^n times around the stem where that is wider than a tile, and is as much shorter along it where the stem is thinner. wallOf: for bark that stands o open, between which two values of gF the edge lies, how deep what is under it lies, and how much of its colour shows. wallAt: how much of the bark is left at a place f. */
const CRACK = 'vec2 lev(float n){ return vec2(exp2(max(n,0.)),exp2(max(-n,0.))); } vec4 wallOf(float o){ float w=uGap.x*o,k=mix(uWay.z,1.,smoothstep(0.,.5,o)); return vec4(w*uWay.x-uGap.y*(1.-uWay.y),w+uGap.y*uWay.y,uGap.z*k,min(1.,k*1.5)); } float wallAt(float f,vec4 w){ return 1.-w.z+w.z*smoothstep(w.x,w.y,f); }';
/** Wood and wire grow from where each point was (aPos0) to where it is. */
export const GROW_PARS = 'attribute vec3 aPos0; uniform float uGrow;', GROW_POS = 'vec3 transformed=mix(aPos0,position,uGrow);';
/** Old bark stands out for real: its larger plates and ribbons move the mesh, so the outline and the shadows are as rough as the surface. Wire has none of these attributes and stays as it is. */
const LIFT_PARS = `attribute vec4 aData; attribute vec3 aJoin; attribute vec4 aWas; attribute vec4 aRep; attribute vec4 aFold; attribute vec4 aNor0; attribute vec4 aJoin0; attribute vec4 aFold0; attribute vec4 aData0; uniform sampler2D uBark; uniform vec3 uLift; uniform vec4 uGap,uWay,uFold,uNear; uniform float uNearK; float nearer; ${CRACK}
  // The light a moment ago and now. Wire and what stands still have none of the numbers of a moment ago, and stay as they are.
  vec3 facing(){ vec3 n=mix(aNor0.xyz,normal,uGrow); float l=dot(n,n); return l>1e-4?n/sqrt(l):normal; }
  float liftAt(vec2 b,float tile,vec4 o){ vec4 t=textureLod(uBark,vec2(b.x,b.y*.5),uLift.y-nearer+(tile<.3?1.:0.)); return (t.r*wallAt(t.g,o)-.6)*tile; }
  float liftOn(vec2 b,float L,vec4 o){ float n=floor(L),f=smoothstep(.4,.6,L-n),h=0.; if(f<.99) h=liftAt(b*lev(n),.95*exp2(min(n,0.)),o)*(1.-f); if(f>.01) h+=liftAt(b*lev(n+1.),.95*exp2(min(n+1.,0.)),o)*f; return h; }`;
const LIFT = `bool sh=aRep.y<0.,cutf=sh&&aJoin.z<-.5; vec3 nrm=facing(); vec4 dat=aData,fld=mix(aFold0*8.,aFold,uGrow); float rep2=aRep.z; vec3 lj=aJoin; if(!sh&&lj.z>0.) lj.y=mix(aWas.y,lj.y,uGrow); if(sh){ dat.y=mix(aNor0.w,aData.y,uGrow); if(cutf){ dat.z=mix(aJoin0.z,aData.z,uGrow); lj=aJoin; } else { lj=mix(aJoin0.xyz,aJoin,uGrow); rep2=mix(aJoin0.w,aRep.z,uGrow); } } nearer=uNearK>0.?uNearK*clamp(log2(.02/max(${LEAST},uNear.w*distance(position,uNear.xyz))),0.,3.):0.; vec4 was=sh?vec4(aWas.x,aData0.xyz):aWas; { vec2 lb=vec2(uv.x,uv.y); if(sh) lb-=aWas.zw*(1.-uGrow); else lb.y=mix(aWas.x,uv.y,uGrow); vec4 lo=wallOf(sh?mix(was.y,-1.-aRep.y,uGrow):uGap.w); float lk=smoothstep(.12,.6,mix(was.z,aData.x,uGrow))*(1.-dat.y)*(1.-dat.z)*uLift.x;
  if(lk>.0004){ float lh=sh?liftOn(lb,mix(aWas.x,aRep.x,uGrow),lo):liftAt(lb,aRep.y,lo); if(lj.z>.003){ float l2=sh?liftOn(lj.xy,rep2,lo):liftAt(lj.xy,aRep.w,lo); lh=mix(lh,l2,mix(lj.z,smoothstep(.3,.7,lj.z),uLift.z)); } transformed+=nrm*lh*lk; }
  // Bark that is pushed up stands out.
  transformed+=nrm*uFold.x*(fld.x*fld.x+fld.y*(smoothstep(1.1,.35,length(fld.zw))-.7*exp(-fld.z*fld.z*30.)*smoothstep(.9,.5,abs(fld.w)))); }`;
/** Shadows of wood and wire have to grow along with them. */
export function growDepth(u: TreeUniforms): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${GROW_PARS}${LIFT_PARS}`).replace('#include <begin_vertex>', GROW_POS + LIFT); };
  m.customProgramCacheKey = () => 'growdepth';
  return m;
}

/** Bark without its painting, by age, for as long as that is not ready: the mean colour of what is painted for a shoot, a branch, old bark and bare wood. */
const PLAIN_PARS = 'uniform vec3 uPlain[4]; uniform float uShown; vec3 plainBark(vec4 d,vec3 sap){ vec3 c=mix(mix(uPlain[1],uPlain[0],smoothstep(.12,.75,d.w)*smoothstep(.4,.15,d.y)),uPlain[2],smoothstep(.1,.6,d.x)); return mix(mix(c,uPlain[3],smoothstep(.35,.65,d.y)),sap*.8,smoothstep(.03,.4,d.z)); }';
export function plainMaterial(look: TreeBark['look'], plain: readonly THREE.Vector3[], u: TreeUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, { uPlain: { value: plain }, uSap: { value: new THREE.Vector3(...look.sap) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float aNode; attribute vec4 aData; varying vec4 vData; ${GROW_PARS}${STATE_VERT}`).replace('#include <begin_vertex>', `${GROW_POS}\nvData=aData; vMark=readMark(aNode);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vMark; varying vec4 vData; uniform float uPulse; uniform vec3 uSap; ${PLAIN_PARS}`).replace('#include <map_fragment>', 'diffuseColor.rgb=plainBark(vData,uSap);').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${MARK_FRAG}`);
  };
  m.customProgramCacheKey = () => 'plain';
  return m;
}

/** How much lichen and green film old bark carries. */
const LICHEN = { juniper: 0.35, pine: 0.3, maple: 0.25, elm: 0.2, ficus: 0.2, azalea: 0.25, cherry: 0.45, larch: 0.6 };

/** steps: how finely the depth of the cracks is followed up close. None on slow machines. */
export function barkMaterial(bark: TreeBark, sp: Species, u: TreeUniforms, seed: number, steps: number): THREE.MeshStandardMaterial {
  u.uBark.value = bark.rel; u.uGap.value.set(...bark.look.gap); u.uWay.value.set(...bark.way); u.uFold.value.set(...bark.look.fold); u.uLift.value.set(bark.relief[0] * 1.15, Math.log2(bark.width / 2048) + 5.5, sp.plates ?? 0);
  const plates = (sp.plates ?? 0) > 0.5, m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 }), t = (x: THREE.Texture) => ({ value: x });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, {
      uPlain: { value: bark.plain }, uFloor: { value: new THREE.Vector3(...bark.look.floor) }, uAged: { value: new THREE.Vector3(...bark.look.aged) }, uLip: { value: new THREE.Vector4(...bark.look.lip) }, tOld: t(bark.old.map), tOldN: t(bark.old.nor), tMid: t(bark.mid.map), tMidN: t(bark.mid.nor), tSho: t(bark.shoot.map), tShoN: t(bark.shoot.nor), tDead: t(bark.dead.map), tDeadN: t(bark.dead.nor), tFine: t(bark.fine), tCloud: t(cloudTable()), uSap: { value: new THREE.Vector3(...bark.look.sap) }, uHeart: { value: new THREE.Vector3(...bark.look.heart) }, uRing: { value: new THREE.Vector3(...bark.look.ring) }, uScar: { value: new THREE.Vector4(...sp.marks.scar, sp.leavesPerNode >= 2 ? 1 : 0) }, uGird: { value: new THREE.Vector4(...sp.marks.ring, sp.marks.every ? 1 : 0) },
      uRel: { value: new THREE.Vector4(bark.relief[0], DEAD_RELIEF, bark.grain, LICHEN[sp.id]) }, uOwn: { value: new THREE.Vector3((seed % 977) * 0.37, (seed % 613) * 0.53, (seed % 389) * 0.71) }, uTexW: { value: bark.width }, uPlates: { value: sp.plates ?? 0 },
    });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute float aNode; ${GROW_PARS}${LIFT_PARS} varying vec4 vData; varying vec2 vBk; varying vec3 vJoin; varying vec4 vRep; varying vec4 vFold; varying vec3 vW; varying vec3 vWN; varying float vNear; float lifted;${STATE_VERT}`)
      // Facets of lifted bark would fall into their own shadow in blocks. The cracks draw their own.
      .replace('#include <shadowmap_vertex>', THREE.ShaderChunk.shadowmap_vertex.replace('directionalLightShadows[ i ].shadowNormalBias', 'mix( directionalLightShadows[ i ].shadowNormalBias + lifted, directionalLightShadows[ i ].shadowNormalBias * .3, vNear )'))
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=facing();').replace('#include <begin_vertex>', `${GROW_POS}${LIFT}
      vData=vec4(mix(was.z,aData.x,uGrow),dat.yz,mix(was.w,aData.w,uGrow)); vBk=sh?uv-aWas.zw*(1.-uGrow):vec2(uv.x,mix(aWas.x,uv.y,uGrow)); vJoin=lj; vRep=aRep; vRep.z=rep2; vFold=fld; if(sh) vRep.xy=vec2(mix(aWas.x,aRep.x,uGrow),-1.-mix(was.y,-1.-aRep.y,uGrow)); if(sh&&aData.z<.5) vRep.w=mix(aData0.w,aRep.w,uGrow); lifted=smoothstep(.12,.6,vData.x)*min(.016,uLift.x*(sh?.95*exp2(min(vRep.x,0.)):aRep.y)*.5);
      vW=(modelMatrix*vec4(transformed,1.)).xyz; vWN=normalize(mat3(modelMatrix)*nrm); vNear=smoothstep(.5,3.,nearer); vMark=readMark(aNode);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec4 uGap,uWay,uFold,uLip,uScar,uGird; uniform vec3 uFloor,uAged,uSap,uHeart,uRing; ${CRACK} uniform sampler2D uBark,tOld,tOldN,tMid,tMidN,tSho,tShoN,tDead,tDeadN,tFine,tCloud; uniform vec4 uRel; uniform vec3 uOwn; uniform float uPlates; ${PLAIN_PARS} uniform float uPulse,uSnow,uTexW; varying float vNear; varying vec4 vData; varying vec2 vBk; varying vec3 vJoin; varying vec4 vRep; varying vec4 vFold; varying vec3 vW; varying vec3 vWN; varying float vMark; ${NOISE}
      // The same noise as vn3 and fbm3, looked up instead of worked out: this material asks for it so often that phones feel it.
      float cn3(vec3 p){ vec3 i=floor(p),f=p-i; f=f*f*(3.-2.*f); vec2 a=textureLod(tCloud,fract(i.z*vec2(.14453125,.58984375))+(i.xy+f.xy+.5)/256.,0.).rg; return mix(a.x,a.y,f.z); }
      float cf3(vec3 p){ return cn3(p)*.5+cn3(p*2.03+7.)*.25+cn3(p*4.1+3.)*.125+cn3(p*8.3)*.0625; }
      vec3 bkU,bkV,bjU,bjV,bkN0,bkS,bkN1; vec2 bkB,bkE; vec4 bkQ,bkG; float bkO,bkW,bkAO,bkR,bkD,bkOld,bkIn,bkFade,bkZ,bkLod,bkCut,bkDead;
      // How often the finer stages repeat within a tile this wide, as packReps in build.ts has it.
      float packAt(float w){ return clamp(floor(w/.4+.5),1.,15.)+16.*clamp(floor(w/.16+.5),1.,15.)+256.*clamp(floor(w/.13+.5),1.,60.); }
      // How bark coordinates run over the surface: movement along these vectors changes u and v.
      void grads(vec3 N,vec3 q0,vec3 q1,vec2 a,vec2 b,out vec3 gu,out vec3 gv){ vec3 c1=cross(q1,N),c0=cross(N,q0); float d=dot(q0,c1); d=abs(d)<1e-14?0.:1./d; gu=(c1*a.x+c0*b.x)*d; gv=(c1*a.y+c0*b.y)*d; }
      float heightOf(vec2 b){ vec4 t=textureLod(uBark,vec2(b.x,b.y*.5),bkLod); float h=t.r*wallAt(t.g,bkG); return bkD>.02?mix(h,textureLod(tDead,vec2(b.x,b.y*.5),max(0.,bkLod-1.)).a,bkD):h; }
      // Which of two fine barks shows, 0 for its own and 1 for the other: the higher one a little more.
      float pick(float h1,float h2){ float z=bkW,j=clamp(z+(h2-h1)*2.4*z*(1.-z),0.,1.); return j*j*(3.-2.*j); }
      // Height of the bark a step s away along the surface.
      float heightAt(vec3 s){ return heightOf(bkB+vec2(dot(bkU,s),dot(bkV,s))); }
      // The cracks throw their own shadow, too fine for the shadow map.
      float bkSun(vec3 L){ if(bkFade<.02||bkZ<.02) return 1.; float nl=dot(bkN0,L); if(nl<.03) return 1.; vec3 lt=(L-bkN0*nl)/max(nl,.22)*bkIn; float o=0.;
        for(int i=1;i<=${Math.max(4, Math.round(steps * 0.4))};i++){ float k=float(i)/${Math.max(4, Math.round(steps * 0.4)).toFixed(1)},z=bkZ*(1.-k); o=max(o,(heightAt(bkS+lt*(bkZ-z))-(1.-z))*(1.6-k)); } return 1.-sat1(o*7.)*.88*bkFade; }
      // One stage of bark: slope, openness and roughness from its second texture.
      void lay(vec4 c,vec4 n,float k,inout vec3 col,inout vec2 sl,inout float ao,inout float ro){ vec2 g=n.xy*2.-1.; g=-g/sqrt(max(.08,1.-dot(g,g))); col=mix(col,c.rgb*c.rgb,k); sl=mix(sl,g,k); ao=mix(ao,n.z,k); ro=mix(ro,n.w,k); }
      // Bark at one place: shoot, branch and old bark by age, or bare wood. rep holds how often the finer stages repeat within a tile of old bark.
      void barkAt(vec2 b,vec2 dx,vec2 dy,float rep,float big,out vec3 col,out vec2 sl,out float ao,out float ro,out float h){
        rep=floor(rep+.5); float km=mod(rep,16.),ks=mod(floor(rep/16.),16.); const vec2 A=vec2(1.,.5);
        vec4 rl=textureGrad(uBark,b*A,dx*A,dy*A); float hO=rl.r, ag=smoothstep(.1,.6,vData.x+(hO-.5)*.3), yo=vJoin.z<-.5?0.:smoothstep(.12,.75,vData.w)*smoothstep(.4,.15,vData.y); col=vec3(0.); sl=vec2(0.); ao=1.; ro=.8; h=hO;
        bkDead=smoothstep(.35,.65,vData.y+(hO-.5)*.25);
        if(ag<.999){ vec2 A2=A*km; vec4 c=textureGrad(tMid,b*A2,dx*A2,dy*A2); h=mix(c.a,hO,ag); lay(c,textureGrad(tMidN,b*A2,dx*A2,dy*A2),1.,col,sl,ao,ro);
          if(yo>.001){ A2=vec2(1.,.25)*ks; lay(textureGrad(tSho,b*A2,dx*A2,dy*A2),textureGrad(tShoN,b*A2,dx*A2,dy*A2),yo,col,sl,ao,ro); } }
        if(ag>.001){ lay(textureGrad(tOld,b*A,dx*A,dy*A),textureGrad(tOldN,b*A,dx*A,dy*A),ag,col,sl,ao,ro);
          // Open as far as the wood under it has stretched the bark: what lies under it shows there.
          float x=clamp((rl.g-bkG.x)/(bkG.y-bkG.x),0.,1.); if(x<1.){ float w=x*x*(3.-2.*x),wl=1.-bkG.z+bkG.z*w; vec2 g=rl.ba*2.-1.; g=-g/sqrt(max(.08,1.-dot(g,g)));
            sl=mix(sl,sl*wl*mix(1.-uWay.w,1.,w)+g*rl.r*bkG.z*6.*x*(1.-x)/(bkG.y-bkG.x),ag); h*=mix(1.,wl,ag); col=mix(col,mix(uFloor,uAged,smoothstep(.02,.24,bkG.y-rl.g))*(.7+.6*rl.r),(1.-smoothstep(.02,.8,w))*bkG.w*ag); ao*=mix(1.,.45+.55*w,max(0.,bkG.z)*ag); } }
        // No bark is the same shade all around: sun, rain and age, then a green film and lichen on the weather side.
        col*=.74+.52*big; col=mix(col,col*vec3(1.1,1.,.88),smoothstep(.4,.8,big)*.5);
        if(bkDead>.001){ vec4 c=textureGrad(tDead,b*A,dx*A,dy*A); vec3 dc=c.rgb*mix(vec3(1.),vec3(.92,.95,.86),smoothstep(.5,.8,big)*.5); dc=mix(dc,sqrt(uSap)*(.7+.45*c.a),clamp(vData.w,0.,1.)*.92); lay(vec4(dc,c.a),textureGrad(tDeadN,b*A,dx*A,dy*A),bkDead,col,sl,ao,ro); h=mix(h,c.a,bkDead); } }`.replaceAll('sat1(', 'saturate('))
      .replace('#include <map_fragment>', `
      vec3 col; float bkH; vec2 bkSl; vec4 bkC; vec3 bkP=-vViewPosition; bkN0=normalize(vNormal); vec3 q0=dFdx(bkP),q1=dFdy(bkP); vec2 dx=dFdx(vBk),dy=dFdy(vBk),jx=dFdx(vJoin.xy),jy=dFdy(vJoin.xy); bkB=vBk; bkE=vJoin.xy; bkW=vJoin.z; bkQ=vRep; bkO=uGap.w;
      // On the sheet the bark goes a whole number of times around the stem. Where that number changes, plates of the one size give way to those of the next in a narrow band.
      if(vRep.y<0.){ bkO=clamp(-1.-vRep.y,0.,1.); float L=vRep.x+(cn3((vW+uOwn)*7.)-.5)*.12,f=fract(L),n=floor(L)+step(.5,f),hb=.07*(1.-smoothstep(0.,.1,bkW))*smoothstep(.012,.008,max(length(dx),length(dy))),wl=vData.z>.02||hb<.001?0.:max(0.,.5-abs(f-.5)/hb*.5),n2; vec2 a=lev(n); 
        if(vData.z<.02){ if(wl>.003){ n2=n+(f<.5?1.:-1.); vec2 c=lev(n2); bkE=vBk*c; jx=dx*c; jy=dy*c; bkW=wl; } else { n2=floor(vRep.z+.5); vec2 c=lev(n2); bkE*=c; jx*=c; jy*=c; } } else { n2=0.; bkW=0.; }
        bkB*=a; dx*=a; dy*=a; bkQ=vec4(packAt(.95*exp2(min(n,0.))),.95*exp2(min(n,0.)),packAt(.95*exp2(min(n2,0.))),.95*exp2(min(n2,0.))); }
      // The other bark is as dear as the first. Plates do not mix: a look at both heights says whose stands here, they part along a crack, and only that one is worked out. The way for two is left out of their shader altogether, for its mere length slows down the rest. Fine bark mixes; on the sheet only where that can show, and from afar the nearer of the two will do.
      bkCut=smoothstep(.03,.4,vData.z); bkD=smoothstep(.3,.7,vData.y); bkG=wallOf(bkO); float bkK=0.; if(vData.z<.02&&bkW>.003){ float ft=max(length(dx),length(dy)),q=bkW;
        ${plates ? `float e=bkW*(1.-bkW); if(abs(bkW-.5)<.45){ bkLod=max(0.,log2(ft*uTexW)+.2); q+=(cn3((vW+uOwn)*19.)-.5)*3.*e*clamp((bkQ.w-bkQ.y)/max(bkQ.w,bkQ.y)*3.,-1.,1.)+(heightOf(bkE)-heightOf(bkB))*1.5*e; bkK=(1.-smoothstep(.0,.13,abs(q-.5)))*smoothstep(.0,.12,e)*(1.-bkD); }
        if(q>.5){ bkB=bkE; dx=jx; dy=jy; bkQ.xy=bkQ.zw; }` : `bool one=ft>.008; if(vRep.y<0.){ if(one?q>.5:q>.95){ bkB=bkE; dx=jx; dy=jy; bkQ.xy=bkQ.zw; bkW=0.; } else if(one||q<.05) bkW=0.; }`} }
      ${plates ? 'bkW=0.; const bool jn=false;' : 'bool jn=bkW>.003;'}
      grads(bkN0,q0,q1,dx,dy,bkU,bkV); bjU=bjV=vec3(0.); if(jn) grads(bkN0,q0,q1,jx,jy,bjU,bjV);
      bkOld=smoothstep(.12,.6,vData.x)*(1.-bkD)*(1.-bkCut); float foot=max(length(dx),length(dy)); bkLod=max(0.,log2(foot*uTexW)+.2);
      bkIn=(uRel.x*bkOld+uRel.y*bkD*(1.-bkCut))/max(length(bkU),1e-4); bkFade=smoothstep(.006,.0025,foot)*smoothstep(.02,.2,bkOld+bkD)*(1.-smoothstep(.0,.05,bkCut)); bkS=vec3(0.); bkZ=0.;
      // Near the eye the mesh itself goes down into the wider cracks, and only the rest is left to follow.
      bkIn*=(1.-.6*vNear)*uShown;
      // Fine bark lies flat where it runs into another, so that both sides see the same.
      if(jn) bkIn*=1.-2.*min(bkW,1.-bkW);
      // Look down into the cracks: follow the ray from the eye until it meets the bark.
      ${steps ? `if(bkFade>.02){ vec3 V=normalize(vViewPosition); float nv=max(dot(bkN0,V),.24); vec3 vt=-(V-bkN0*dot(bkN0,V))/nv*bkIn*bkFade; float z=0.,pz=0.,pd,dz=(vNear>.5?2.:1.)/${steps.toFixed(1)};
        pd=1.-heightAt(vec3(0.)); for(int i=0;i<${steps};i++){ float d=1.-heightAt(vt*z)-z; if(d<=0.){ z=mix(pz,z,pd/max(pd-d,1e-4)); break; } pz=z; pd=d; z+=dz; } z=min(z,1.); bkS=vt*z; bkZ=z; }` : ''}
      vec2 b1=bkB+vec2(dot(bkU,bkS),dot(bkV,bkS)); vec3 pW=vW+uOwn; float big=.5; col=vec3(.5); bkSl=vec2(0.); bkAO=1.; bkR=.8; bkH=.5; bkDead=0.;
      // On the face of a cut there is no bark, and it is not worked out.
      if(bkCut<.999){ big=cf3(pW*2.6); barkAt(b1,dx,dy,bkQ.x,big,col,bkSl,bkAO,bkR,bkH); } vec3 bn=bkSl.x*normalize(bkU+1e-9)+bkSl.y*normalize(bkV+1e-9);
      // Where a branch leaves its parent, the parent's bark runs up over the collar and gives way along its own cracks.
      if(jn){ vec2 b2=bkE+vec2(dot(bjU,bkS),dot(bjV,bkS)); vec3 c2; vec2 s2; float a2,r2,h2,dd=bkDead; barkAt(b2,jx,jy,bkQ.z,big,c2,s2,a2,r2,h2); float j=pick(bkH,h2); col=mix(col,c2,j); bkAO=mix(bkAO,a2,j); bkR=mix(bkR,r2,j); bkH=mix(bkH,h2,j); bkDead=mix(dd,bkDead,j); bn=mix(bn,s2.x*normalize(bjU+1e-9)+s2.y*normalize(bjV+1e-9),j); }
      // Wood that has dried for years is split along its grain, in cracks as long as a hand.
      if(bkDead>.3&&vData.z<.02&&foot<.03){ vec2 cg=b1*vec2(6.,.5)+vec2((cn3(vec3(b1.y*3.,1.,5.))-.5)*.3+(cn3(vec3(b1.y*14.,b1.x*2.,8.))-.5)*.1,0.); float ci=mod(floor(cg.x),6.),cy=cg.y+cn3(vec3(ci*7.3+.5,2.5,9.5))*9.,cj=floor(cy),cf=cy-cj,ch=cn3(vec3(ci*3.7+.5,mod(cj,64.)*5.3+.5,4.5)),cw=.085*sin(cf*3.1416)*smoothstep(.3,.7,ch),cx=fract(cg.x)-.5-(ch-.5)*.4; if(cw>.004){ float k=smoothstep(cw,cw*.35,abs(cx))*bkDead*(1.-clamp(vData.w,0.,1.))*smoothstep(.03,.012,foot); col*=1.-.8*k; bkAO*=1.-.7*k; bn+=normalize(bkU+1e-9)*sign(cx)*1.4*k*(1.-k); bkH*=1.-.6*k; } }
      col*=1.-.8*bkK; bkAO*=1.-.5*bkK;
      // Bark that a lip has just laid over a wound is thin, smooth and of its own colour.
      if(vRep.y<0.&&(vData.z<.02||vJoin.z<-.5)){ float lp=smoothstep(0.,.55,vJoin.z<-.5?vFold.z:vRep.w)*(1.-bkDead); if(lp>.01){ col=mix(col,uLip.rgb*(.62+.55*bkH+.25*big),lp*uLip.w); bn*=1.-.55*lp; bkAO=mix(bkAO,1.,.4*lp); }
      }
      // Folds: over a closed wound beside the slit where the lips have met, each side in its own time and most where they came in across the grain, in a fork along the line where two barks press on each other, with a dark crease in it.
      // No slope is taken inside these two branches, here and at the face of a cut: with one in it the card works a branch out for every point of the bark.
      float ph=0.,am=0.,hh=0.,sm=0.,fr=0.; if((vFold.x>.02||vFold.y>.02)&&foot<.02&&bkDead<.9){ float fn=cf3(pW*17.)-.47,ey=length(vec2(vFold.z,vFold.w*.8))+fn*.5,side=step(0.,vFold.z),ea=abs(vFold.z)/(1.08-.6*min(1.,vFold.w*vFold.w))+fn*.45+(cn3(pW*8.+side*9.)-.5)*.9,hr=smoothstep(.02,.3,vFold.y)*smoothstep(1.25,.8,ey); fr=smoothstep(.02,.4,vFold.x); ph=(fr>hr?uFold.y*(vFold.x+fn*.45):uFold.w*(.7+.6*cn3(pW*2.5+side*5.))*ea)*6.283; am=max(fr,hr*smoothstep(1.05,.4,abs(vFold.w+fn*.4))*smoothstep(.25,.6,cn3(pW*14.+side*4.))*.8)*(1.-.5*uPlates)*(.2+1.3*cn3(pW*11.+3.));
        float w2=.05+.12*cn3(pW*23.),sl=smoothstep(w2,w2*.3,abs(vFold.z+fn*.22))*smoothstep(.62,.4,abs(vFold.w+fn*.3))*hr; sm=max(fr*smoothstep(.62,.95,vFold.x+fn*.5),sl);
        hh=sin(ph); }
      vec2 pd=vec2(dFdx(ph),dFdy(ph)); if(am>0.){ vec3 ez,no; grads(bkN0,q0,q1,vec2(pd.x,0.),vec2(pd.y,0.),ez,no); float gl=length(ez); if(gl>1e-3) bn+=cos(ph)*ez/gl*.6*am*smoothstep(1.6,.5,abs(pd.x)+abs(pd.y));
        col*=(1.-uFold.z*(.4+.25*fr)*am*(.5-.5*hh))*(1.-uFold.z*sm); bkAO*=1.-.5*sm; bn*=1.-.4*sm; }
      // Fibre, cork and pores, once they are large enough to see.
      { float kf=max(1.,floor(floor(bkQ.x+.5)/256.)),ff=smoothstep(.02,.004,foot*kf)*uRel.z*(1.-bkCut)*(.45+.55*max(bkOld,bkD)); if(ff>.01){ vec4 f=textureGrad(tFine,b1*kf,dx*kf,dy*kf); vec2 g=f.xy*2.-1.; bn-=(g.x*normalize(bkU+1e-9)+g.y*normalize(bkV+1e-9))*ff*.75; col*=1.+(f.z-.45)*1.1*ff; } }
      bkN1=normalize(bkN0-bn*(1.-bkCut));
      // Lichen in pale rosettes and a green film, on old bark that stays damp.
      float od=smoothstep(.3,.8,vData.x)*(1.-bkDead*.7)*uRel.w*(1.-bkCut); if(od>.01){ float sh=smoothstep(.15,-.6,vWN.x*.7+vWN.z*.5)*.6+.4; float fl=cf3(pW*5.+9.),gr=cn3(pW*90.); col=mix(col,vec3(.13,.16,.065)*(.7+.6*gr),smoothstep(.5,.72,fl+.08*gr+.12*(bkH-.5))*od*sh*.55);
        float r1=cf3(pW*17.+31.+vec3(fl,big,fl-big)*4.)+.09*gr,li=smoothstep(.665,.7,r1)*od; col=mix(col,mix(vec3(.4,.44,.36),vec3(.5,.5,.4),cn3(pW*7.))*(.75+.5*gr),li*.8*step(.3,bkH)); bkR=mix(bkR,.97,li); }
      // moss creeping up from the soil on the shaded side, first in the cracks
      if(vW.y<.5&&vData.x>.02&&bkCut<.999){ float mg=cn3(pW*110.),ms=smoothstep(.3,.02,vW.y+.12*cf3(pW*9.)+.34*(bkH-.45))*smoothstep(.4,.66,cf3(pW*7.+4.)+.1*(mg-.5))*(1.-bkDead); col=mix(col,vec3(.13,.17,.045)*(.55+.9*mg),ms*.7); }
      col*=mix(.55,1.,smoothstep(-.06,.14,vW.y));
      // A young shoot that died: brown when it dried out, black from frost.
      if(vData.w<-.01){ float k=-vData.w; col=mix(col,mix(vec3(.13,.085,.045),vec3(.036,.028,.02),smoothstep(.5,1.,k))*(.75+.5*cn3(vW*60.)),smoothstep(0.,.5,k)*.93); bkAO=mix(bkAO,1.,.5); bkR=.9; }
      float cz=0.,mk=0.; vec2 cjx=dFdx(vJoin.xy),cjy=dFdy(vJoin.xy); float cwx=dFdx(vRep.w),cwy=dFdy(vRep.w);
      // On a thin shoot join points to the side where a leaf stood and rep.w counts the marks along it, see Mark in build.ts: the nearest one is at the nearest whole number, and y, how far beyond it this is, follows from how fast that count runs over the bark. There the leaf has left a scar of cork, with a dot for every strand that ran into it, and the scales of an end bud a ring of fine lines.
      if(vRep.y>=0.&&vJoin.z<-.24&&vData.z<.02){ float mw=length(vJoin.xy),px=max(length(q0),length(q1)),du=vRep.w-floor(vRep.w+.5),qa=dot(q0,q0),qb=dot(q0,q1),qc=dot(q1,q1),run=sqrt(max(0.,cwy*cwy*qa-2.*cwx*cwy*qb+cwx*cwx*qc)/max(1e-24,qa*qc-qb*qb)); mk=smoothstep(.15,.45,mw)*smoothstep(.5,.36,abs(du))*(1.-bkD)*(1.-smoothstep(.12,.55,vData.x)); if(mk>.01&&px<.0016){ float yr=max(uGird.w,smoothstep(1.1,1.4,mw)),y=du/max(run,1e-3),wob=cn3(vW*160.)-.5;
        if(uGird.x>0.&&yr>.01){ float wide=cn3(vW*47.+3.)-.5,g=(y+wob*.0014)/uGird.y+wide*1.1,on=smoothstep(0.,.25,g+.25)*smoothstep(uGird.x+.25,uGird.x,g)*smoothstep(uGird.y,uGird.y*.35,px)*uGird.z*yr*(.55+.9*cn3(vW*90.+9.)),f=fract(g),l=smoothstep(.5,.1,abs(f-.5)); cz+=on*l*.55; col=mix(col,col*mix(vec3(.5,.42,.36),vec3(1.12,1.04,.94),l),on*.85); }
        if(uScar.y>0.){ float sx=uScar.w>.5?abs(vJoin.x):vJoin.x,an=atan(abs(vJoin.y),sx)/uScar.x,v=(y+uScar.y*(1.3-uScar.z*1.6*an*an)+wob*.0004)/uScar.y,e=1.-length(vec2(an,v)),aa=px/uScar.y+.05,on=smoothstep(-aa,aa,e)*smoothstep(uScar.y*1.2,uScar.y*.5,px),rim=smoothstep(.3,.05,abs(e-.05)),dt=smoothstep(.17,.09,length(vec2((an-.55*floor(an/.55+.5))*1.1,v*.55-.05)))*step(an,.8);
          col=mix(col,mix(vec3(.4,.3,.2)*(.75+.5*cn3(vW*420.)),vec3(.1,.065,.045),max(rim*.55,dt*.75)),on*.9); cz+=on*(.35+.4*rim-.35*dt); bkR=mix(bkR,.9,on); } }
        else mk=0.; }
      if(bkCut>.01){ vec2 q=vJoin.xy; float d=length(q-.5)*2.; vec3 cc;
        // A face of sawn wood shows the tree's own rings: q is the place in its wood as if every year were as wide as the next, vRep.z how many there are, vRep.w how long it has dried, and vData.w how far out its heartwood reaches.
        if(vRep.z>.05){ vec2 e=(q-.5)*2./max(d,1e-4); float px=2.*(abs(dot(e,cjx))+abs(dot(e,cjy))),age=vRep.w,yw=d*vRep.z,see=smoothstep(.9,.3,px*vRep.z),u=yw+(cn3(vW*22.)*.7+cn3(vW*51.)*.3-.5)*.3*smoothstep(0.,1.5,yw),n=floor(u),yr=u-n,y1=cn3(vec3(n*7.31+.5,3.5,1.5)),gn=cn3(vW*300.),soft=max(.05,3.*px*vRep.z);
          // The end of a year is a sharp line, but no sharper than a point on the screen: narrower than that its relief comes out as a row of bright dots.
          float late=smoothstep(.45+.3*y1,.93,yr)*smoothstep(1.,1.-soft,yr)*see,por=0.,hw=smoothstep(.1,-.1,d-vData.w); if(hw>0.&&hw<1.) hw=smoothstep(.02,-.02,d-vData.w*(1.+.1*(cn3(vec3(e*2.3,2.5))-.5)));
          if(uRing.y>0.&&yr<.34) por=smoothstep(.0,.03,yr)*smoothstep(.34,.2,yr)*step(.55,cn3(vW*800.))*see;
          cc=mix(uSap,uHeart,hw)*(.92+.16*y1)*(1.-.42*uRing.x*late*(.7+.6*y1)); cc*=1.-.4*uRing.y*por; if(uRing.z>.2) cc*=1.+.1*uRing.z*(cn3(vec3(e*70.,d*5.))-.5)*2.*smoothstep(.05,.3,d); cc=mix(cc,cc*vec3(.6,.48,.38),smoothstep(.55,.2,u)*.8);
          // Sun and rain take the colour out of it within some years, the soft wood of spring first.
          float dry=smoothstep(.2,5.,age),gl=dot(cc,vec3(.3,.55,.15)); cc=mix(cc,cc*vec3(.86,.74,.6),smoothstep(.05,1.,age)*.55); cc=mix(cc,vec3(1.,.95,.87)*(.12+.62*gl)*(.86+.22*cn3(vW*62.)),dry*.8); cz=late*dry*.22+.25*(gn-.5)*(.25+dry);
          // As it dries it shrinks around more than towards its heart, and splits: from the heart outward, widest in the sapwood. A few cracks take most of it, and fine ones stand between them.
          float an=atan(e.y,e.x)*.15915+.5,ck=0.; for(int k=0;k<2;k++){ float m=k<1?5.:19.,z=fract(an+uOwn.x)*m,i=floor(z),r1=cn3(vec3(i*3.7+.5,uOwn.y+float(k)*9.,1.5)),r2=cn3(vec3(i*5.1+.5,uOwn.z+float(k)*5.,7.5)),open=smoothstep(.15+3.*r2,3.+7.*r2,age)*(k<1?1.:.45),from=k<1?.03+.3*smoothstep(.5,.9,r2):.4+.4*r1,to=k<1?1.3:.75+.5*r2;
            // What lies too far from the line of a crack for it to reach, however it strays, is done.
            float bow=.11/(.4+d)+.025,far=z-i-.5-(r1-.5)*.7,wide=6.283/m*d; if(open<=0.||(abs(far)-bow)*wide>px*.7+(k<1?.012+.15*r1*r1+.006:.012)) continue;
            float off=(far-(cn3(vec3(d*5.+i*9.,uOwn.xy))-.5)*.22/(.4+d)-(cn3(vec3(d*24.+i*5.,uOwn.yz))-.5)*.05)*wide,w=open*(k<1?(.012+.075*r1*r1*2.)*smoothstep(from,1.,d)+.006:.012)*smoothstep(from,from+.12,d)*smoothstep(to,to-.12,d); ck=max(ck,smoothstep(w+px*.7,max(0.,w*.55-px*.3),abs(off))*smoothstep(0.,px*.6,w)); }
          cc=mix(cc,vec3(.05,.037,.027),ck*.93); cz-=ck*3.; }
        // Torn wood parts along its fibres: q is a place among them, slow along and quick across. Bundles of them broke off at different heights, with gaps between; what is finer than a point on the screen is left out. Pale at first, then grey as the face of a cut. Below -2 vRep.z says how deep it lies among what stands out, and vData.w how much of it is heartwood.
        else if(vRep.z<-1.5){ float px=length(vec2(length(cjx),length(cjy))),s1=smoothstep(.6,.2,px*330.),s2=smoothstep(.6,.2,px*1000.),f1=mix(.5,cn3(vec3(q*330.,2.5)),s1),f2=mix(.5,cn3(vec3(q*1000.,6.5)),s2),f3=cn3(vec3(q*110.,9.5)),f4=cn3(vec3(q*165.,4.5)),tuft=smoothstep(.36,.46,f4)+smoothstep(.56,.64,f4),dry=smoothstep(.2,5.,vRep.w); cc=mix(uSap,uHeart,clamp(vData.w,0.,1.)*.85+.12*f3)*(.58+.42*f1+.3*f2+.1*tuft); float gl=dot(cc,vec3(.3,.55,.15)); cc=mix(cc,cc*vec3(.86,.74,.6),smoothstep(.05,1.,vRep.w)*.45); // Weathered it has the grey of the bare wood behind it, and that has worn deep between the fibres and split along them.
          float g1=smoothstep(.25,.75,f1),g2=smoothstep(.3,.7,f2),ck=dry*max(smoothstep(.06,.015,abs(f4-.5))*smoothstep(.35,.55,f3),.8*smoothstep(.05,.01,abs(f3-.46))); cc=mix(cc,vec3(.56,.55,.525)*(.52+.34*g1+.18*g2),dry*.96); cc*=1.-.85*ck;
          cc*=(1.-(.7-.3*dry)*smoothstep(.32,.14,f1)*smoothstep(.3,.6,f3))*(1.-(.45-.2*dry)*smoothstep(.4,.3,f4))*(1.-clamp(-2.-vRep.z,0.,1.)*(1.-.3*dry)); cz=((1.8*f1+.8*f2+1.6*tuft)*(1.-.85*dry)-.35*ck)*smoothstep(.5,.15,px*165.); }
        // The end of an old jin: grey, with cracks that run out from the heart.
        else if(vRep.z<-.5){ float a=atan(q.y-.5,q.x-.5)*1.1141,i=floor(a+.5),j=cn3(vec3(i<-3.?4.:i,3.,7.)+uOwn),w=abs(a-i-(j-.5)*.5+(cn3(vW*60.)-.5)*.12)*d,k=smoothstep(.02+.1*d*j,.0,w)*smoothstep(.02,.12,d+.1*j); float g=cf3(vW*vec3(60.)),ri=.5+.5*sin(d*52.+g*5.);
          cc=mix(vec3(.27,.2,.145),vec3(.58,.53,.46),.1+.3*ri*smoothstep(1.,.3,d)+.75*smoothstep(.6,1.,d)*(.5+g)+.2*g); cc*=1.-.88*k; }
        else { float g=.5+.5*sin(d*46.+cf3(vW*30.)*4.); cc=mix(vec3(.62,.45,.26),vec3(.44,.29,.15),g*.5+.35*smoothstep(.3,.0,d)); }
        cc*=.9+.2*cn3(vW*620.);
        // Wood that has rotted is dark and soft: vData.y of a cut face is how far it has gone.
        if(vData.y>0.){ cc=mix(cc,vec3(.12,.095,.07)*(.6+.8*cf3(vW*70.)),clamp(vData.y*4.,0.,1.)*.88); }
        col=mix(col,cc,bkCut); bkAO=mix(bkAO,1.,bkCut); bkR=mix(bkR,.7,bkCut);
      }
      vec2 cd=vec2(dFdx(cz),dFdy(cz)); if(bkCut>.01||mk>.01){ vec3 cu,cv; grads(bkN0,q0,q1,vec2(cd.x,0.),vec2(cd.y,0.),cu,cv); cu*=.0012; bkN1=normalize(bkN1-cu/(1.+length(cu)*.8)*max(bkCut,mk)); }
      // Snow lies on what faces up, down to the ledges of single plates, and fills the cracks under it.
      float sn=0.; if(uSnow>.001){ float sg=cn3(vW*85.),up=mix(vWN.y,inverseTransformDirection(bkN1,viewMatrix).y,.4)+.4*(cf3(vW*13.)-.5)+.14*(sg-.5)+.16*(.5-bkH); sn=smoothstep(0.,.13,up-mix(1.1,.5,uSnow));
        col=mix(col,vec3(.84,.88,.95)*(.94+.1*sg),sn); bkR=mix(bkR,.85,sn); bkAO=mix(bkAO,1.,sn*.8); bkFade*=1.-sn*.9; vec3 sl=vec3(cn3(vW*38.),cn3(vW*38.+7.),cn3(vW*38.+13.))-.5; bkN1=normalize(mix(bkN1,normalize(bkN0+sl*.35),sn*.85)); }
      diffuseColor.rgb=col*mix(.3,1.,bkAO); if(uShown<1.){ diffuseColor.rgb=mix(plainBark(vData,uSap),diffuseColor.rgb,uShown); bkN1=normalize(mix(bkN0,bkN1,uShown)); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(bkR+.15*(1.-bkAO),.2,1.);')
      .replace('#include <normal_fragment_maps>', 'normal=bkN1;')
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color*=bkSun(directLight.direction);'))
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${MARK_FRAG}`);
  };
  m.customProgramCacheKey = () => 'bark' + steps + plates;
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

/** Every leaf moves in the wind at its own beat. Leaves that say how they are held (`vert` of their detail) bend; the others are only pushed about. */
const BEAT = 'float fl=aData.x*6.283+growMat[3].x*2.+growMat[3].z*1.6;';
const FLUTTER = `
  float reachK=dot(position,position);
  transformed.y+=(sin(uTime*2.1+fl)+.5*sin(uTime*5.3+fl*3.))*uWind*.055*reachK; transformed.x+=sin(uTime*1.7+fl*2.)*uWind*.04*reachK;`;

/**
 * Foliage looks up its shadow a little towards the light instead of along its normal. A leaf is lit from both sides,
 * so the usual offset pushed the far side into its own shadow, and the finer levels of detail are not the shape that
 * was drawn into the shadow map.
 */
const SHADOW_VERT = THREE.ShaderChunk.shadowmap_vertex.replace('shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias',
  '-normalize( vec3( directionalShadowMatrix[ i ][ 0 ][ 2 ], directionalShadowMatrix[ i ][ 1 ][ 2 ], directionalShadowMatrix[ i ][ 2 ][ 2 ] ) ) * ( directionalLightShadows[ i ].shadowNormalBias * 2.2 )');

/** Shadows on foliage seen up close: an even blur, where the stock filter turns its few scattered samples into a stipple. */
const shadowFrag = (plain: boolean) => `#include <shadowmap_pars_fragment>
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
  ${plain ? 'for(int y=0;y<=1;y++)for(int x=0;x<=1;x++) s+=texture(map,vec3(c.xy+(vec2(x,y)-.5)*1.5*e,c.z));\n  return mix(1.,s/4.,intensity); }' : 'for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) s+=texture(map,vec3(c.xy+vec2(x,y)*e,c.z));\n  return mix(1.,s/9.,intensity); }'}
#else
  #define leafShadow getShadow
#endif`;

/**
 * Fine detail drawn by the fragment shader on the closer levels of detail, so it stays sharp at any zoom.
 * Geometry for it carries `uv` and `aLeaf`, read as vQ and vLeaf; what they mean is up to the kind of leaf.
 *  - `pre` runs before the colour of the season: it must declare `vec4 tx` (r shade around .6, g veins, b special, a 1)
 *    and may set lfH (height, in units of the leaf), lfR (roughness factor), lfAO and lfDeep (how deep the green is).
 *  - `post` runs after it and may change col, lfT (how much light passes) and lfTC (its colour).
 *  - `vert` is for the vertex shader: `void leafMorph(inout vec3 p,inout vec3 n,float fl)`, which holds each leaf its own
 *    way. It may read aData (chance, season, node, dryness), aData0, aLeaf, uGrow, uTime, uWind and uPhase (the time of year), and
 *    declare attributes of its own; fl is the leaf's beat in the wind.
 *  - `plain` marks a look for leaves seen small: their shadows are looked up with four samples instead of nine.
 *  All of them may read tGrain, the noise of leaves/grain.ts.
 */
export interface LeafDetail { key: string; pars: string; pre: string; post: string; vert?: string; plain?: boolean }
export interface LeafLook { kind: 'blade' | 'spray' | 'tuft' | 'petal'; tex?: THREE.Texture; colors?: THREE.Color[]; detail?: LeafDetail }

export function leafMaterial(sp: Species, u: TreeUniforms, look: LeafLook): { mat: THREE.MeshStandardMaterial; depth: THREE.MeshDepthMaterial } {
  const petal = look.kind === 'petal', textured = !!look.tex, det = look.detail;
  const f = sp.foliage;
  const au = [0, 1, 2, 3].map((i) => new THREE.Vector3(...f.autumn[i % f.autumn.length]));
  const m = new THREE.MeshStandardMaterial({
    roughness: petal ? 0.7 : { juniper: 0.7, pine: 0.5, ficus: 0.34, azalea: 0.55, maple: 0.62, elm: 0.52, cherry: 0.55, larch: 0.62 }[sp.id], metalness: 0, side: look.kind === 'tuft' || look.kind === 'spray' ? THREE.FrontSide : THREE.DoubleSide, // needles and cords are closed shapes: their far sides need not be drawn
    map: look.tex ?? null, alphaTest: textured ? 0.42 : 0, alphaToCoverage: textured,
  });
  const petals = (look.colors ?? []).concat(Array(3).fill(new THREE.Color(1, 1, 1))).slice(0, 3).map((c) => new THREE.Vector3(c.r, c.g, c.b));
  // Every leaf grows from where and how big it was a moment ago (aMat0) to where it is: three.js reads its place from growMat instead of instanceMatrix.
  const patchVert = (vs: string) => vs.replace(/#include <(\w+)>/g, (m, n: string) => { const c = (THREE.ShaderChunk as Record<string, string>)[n]; return c && c.includes('instanceMatrix') ? c.replaceAll('instanceMatrix', 'growMat') : m; })
    .replace('#include <common>', `#include <common>
      attribute vec4 aData; attribute vec4 aData0; attribute mat4 aMat0; uniform float uTime,uWind,uGrow,uPhase;${det?.vert ? ` attribute vec4 aLeaf;${det.vert}` : ''}`)
    .replace('void main() {', `void main() {\n mat4 growMat=mat4(mix(aMat0[0],instanceMatrix[0],uGrow),mix(aMat0[1],instanceMatrix[1],uGrow),mix(aMat0[2],instanceMatrix[2],uGrow),mix(aMat0[3],instanceMatrix[3],uGrow)); ${BEAT}${det?.vert ? ' vec3 mP=position,mN=normal; leafMorph(mP,mN,fl);' : ''}`)
    .replace('#include <beginnormal_vertex>', det?.vert ? 'vec3 objectNormal=mN;' : '#include <beginnormal_vertex>')
    .replace('#include <begin_vertex>', det?.vert ? 'vec3 transformed=mP;' : `#include <begin_vertex>${FLUTTER}`);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, {
      uSpring: { value: new THREE.Vector3(...f.spring) }, uSummer: { value: new THREE.Vector3(...f.summer) }, uAut: { value: au }, uPetal: { value: petals },
      tGrain: { value: grain() },
      uTrans: { value: petal ? 0.75 : { juniper: 0.28, pine: 0.22, ficus: 0.42, azalea: 0.45, maple: 0.72, elm: 0.66, cherry: 0.8, larch: 0.55 }[sp.id] },
    });
    s.vertexShader = patchVert(s.vertexShader).replace('attribute vec4 aData;', `attribute vec4 aData; attribute vec3 aTint; varying vec4 vData; varying vec3 vTint; varying vec3 vLP; varying float vUpN;${det ? `${det.vert ? '' : ' attribute vec4 aLeaf;'} varying vec4 vLeaf; varying vec2 vQ; varying float vSc;` : ''}${STATE_VERT}${SCAN_LEAF.vertPars}`)
      .replace(det?.vert ? 'vec3 transformed=mP;' : '#include <begin_vertex>', `${det?.vert ? 'vec3 transformed=mP;' : '#include <begin_vertex>'}
      vData=vec4(aData.x,mix(aData0.y,aData.y,uGrow),aData.z,mix(aData0.w,aData.w,uGrow)); vTint=aTint; vLP=position; vMark=readMark(aData.z); ${SCAN_LEAF.vert} vUpN=normalize(mat3(growMat)*objectNormal).y;${det ? ' vLeaf=aLeaf; vQ=uv; vSc=length(growMat[2].xyz);' : ''}`)
      .replace('#include <shadowmap_vertex>', SHADOW_VERT);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec3 uSpring,uSummer,uAut[4],uPetal[3]; uniform float uTrans,uPulse,uSnow,uPhase; uniform sampler2D tGrain; varying vec4 vData; varying vec3 vTint; varying vec3 vLP; varying float vMark; varying float vUpN; ${SCAN_LEAF.fragPars} ${NOISE}
      float lfT; vec3 lfTC=${petal ? 'vec3(1.1,.9,.98)' : 'vec3(1.25,1.2,.62)'}; float lfH=0.,lfR=1.,lfAO=1.,lfDeep=1.;
      ${det ? `varying vec4 vLeaf; varying vec2 vQ; varying float vSc;
${det.pars}` : ''}`)
      .replace('#include <map_fragment>', `
      ${det ? det.pre : textured ? 'vec4 tx=texture2D(map,vMapUv); diffuseColor.a=tx.a;' : 'vec4 tx=vec4(1.,.5,0.,1.);'}
      ${petal ? `
      vec3 col=mix(uPetal[0],uPetal[1],smoothstep(.25,.75,vData.x)); col=mix(col,uPetal[2],tx.g*.75); col*=.82+.25*tx.r; col=mix(col,vec3(.75,.5,.14),tx.b); lfT=uTrans*(1.-tx.b);
      ` : `
      float sm=clamp(vData.y,0.,1.), at=clamp(vData.y-1.,0.,1.);
      vec3 col=mix(uSpring,uSummer,smoothstep(.15,.95,sm))*lfDeep;
      int ai=int(vData.x*3.99); vec3 ac=uAut[ai]; float edge=clamp(length(vLP.xz)*.8,0.,1.); at=clamp(at*1.7-.35*(1.-edge)-.3*tx.g,0.,1.);
      vec3 yl=vec3(.62,.5,.1); col=mix(col,mix(yl,ac,smoothstep(.3,.9,at))*mix(1.,lfDeep,.7),smoothstep(0.,.5,at));
      col*=.72+.56*fract(vData.x*7.31); col=mix(col,col*vec3(1.18,1.02,.7),fract(vData.x*13.7)*.4);
      col*=vTint; col=mix(col,vec3(.34,.25,.12),smoothstep(.2,1.,vData.w)*(.4+.6*edge));
      ${textured ? 'col*=.62+.62*tx.r; col=mix(col,col*1.45+vec3(.035,.04,.012),tx.g*.55);' : ''}
      lfT=uTrans*(1.-.5*min(1.,vData.w))*(1.-.35*tx.g*${det?.vert ? '0.' : '1.'});`}
      ${det ? det.post : ''}
      ${petal ? '' : 'float iced=smoothstep(1.,1.7,vData.w); col=mix(col,vec3(.045,.036,.026)*(.7+.6*fract(vData.x*7.31)),.93*iced); lfT*=1.-.9*iced;'}
      // Snow lies in patches on the side that faces the sky, not as a wash over both sides.
      float sn=0.; if(uSnow>.001){ sn=smoothstep(0.,.22,(gl_FrontFacing?vUpN:-vUpN)+.55*(fbm3(vLP*5.+vData.x*37.)-.5)+.2*(vn3(vLP*31.)-.5)-mix(1.1,.52,uSnow)); col=mix(col,vec3(.86,.9,.96),sn*.92); lfT*=1.-sn; }
      diffuseColor.rgb=col*mix(lfAO,1.,sn*.6);`)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
      // Light through the leaf: the far side glows in the leaf's own, warmer colour.
      void RE_Leaf(const in IncidentLight l,const in vec3 p,const in vec3 n,const in vec3 v,const in vec3 cn,const in PhysicalMaterial mt,inout ReflectedLight rl){
        RE_Direct_Physical(l,p,n,v,cn,mt,rl);
        float b=saturate(-dot(n,l.direction)); float fwd=pow(saturate(dot(-v,l.direction)),3.);
        vec3 tc=mt.diffuseColor*lfTC; rl.directDiffuse+=l.color*tc*lfT*(b*.85+fwd*.5+.08)*RECIPROCAL_PI*1.6; }
      #undef RE_Direct
      #define RE_Direct RE_Leaf`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${MARK_FRAG}`).replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${SCAN_LEAF.frag}`);
    if (det) s.fragmentShader = s.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(roughness*lfR,.06,1.);')
      // Relief from the height the detail gave, after Mikkelsen's bump mapping of unparametrised surfaces.
      .replace('#include <normal_fragment_maps>', `{ float h=lfH*vSc; vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition); vec3 r1=cross(sy,normal), r2=cross(normal,sx);
        float dt=dot(sx,r1)*faceDirection; vec3 g=sign(dt)*(dFdx(h)*r1+dFdy(h)*r2), nb=abs(dt)*normal-g; float l2=dot(nb,nb); if(l2>1e-16&&l2<1e16) normal=nb*inversesqrt(l2); }`)
      // A part thinner than a pixel can have no usable slope at all: one such pixel must not come out as no number, or the blur of the lens spreads it over the picture.
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n if(any(isnan(gl_FragColor))||any(isinf(gl_FragColor))) gl_FragColor=vec4(0.,0.,0.,1.);');
    let lights = THREE.ShaderChunk.lights_fragment_begin;
    if (det) { lights = lights.replace(/getShadow\( directionalShadowMap/g, 'leafShadow( directionalShadowMap'); s.fragmentShader = s.fragmentShader.replace('#include <shadowmap_pars_fragment>', shadowFrag(!!det.plain)); }
    // Petals are thin enough to stay bright in each other's shade.
    if (petal) lights = lights.replace(/\? (getShadow|leafShadow)\(/g, '? .5+.5*$1(');
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', lights);
  };
  m.customProgramCacheKey = () => 'leaf' + sp.id + look.kind + (det?.key ?? '') + (textured ? 't' : '');
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: look.tex ?? null, alphaTest: textured ? 0.42 : 0, side: THREE.DoubleSide });
  depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = patchVert(s.vertexShader); };
  depth.customProgramCacheKey = () => 'leafdepth' + look.kind + (det?.vert ? det.key : '');
  return { mat: m, depth };
}
