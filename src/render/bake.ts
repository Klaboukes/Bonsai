import * as THREE from 'three';
import { NOISE } from './glsl.ts';

const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

type Recipe = [body: string, w: number, h: number, uniforms?: Record<string, THREE.IUniform>, opt?: { hdr?: boolean; clamp?: boolean; mips?: boolean }];
function oven(renderer: THREE.WebGLRenderer, [body, w, h, uniforms = {}, opt = {}]: Recipe) {
  const rt = new THREE.WebGLRenderTarget(w, h, {
    type: opt.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false,
    generateMipmaps: opt.mips !== false, minFilter: opt.mips === false ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    wrapS: opt.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping, wrapT: opt.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping,
    anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
  });
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: `precision highp float; varying vec2 vUv; ${NOISE}\n${body}\nvoid main(){ gl_FragColor=px(vUv); }`, uniforms, depthTest: false, depthWrite: false });
  const inIt = <T>(f: () => T): T => { quad.material = mat; const old = renderer.getRenderTarget(), tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget(rt); const x = f(); renderer.setRenderTarget(old); renderer.toneMapping = tm; return x; };
  return { ready: () => { inIt(() => renderer.compile(quad, cam)); }, draw: () => { inIt(() => renderer.render(quad, cam)); mat.dispose(); return rt.texture; } };
}
/** Runs a fragment shader once into a texture. `body` defines `vec4 px(vec2 uv)`. */
export const bake = (renderer: THREE.WebGLRenderer, ...recipe: Recipe): THREE.Texture => oven(renderer, recipe).draw();
/** The same in two steps: the graphics driver starts on the shader now, and the picture is drawn when what comes back is called. */
export function bakeLater(renderer: THREE.WebGLRenderer, ...recipe: Recipe): () => THREE.Texture { const o = oven(renderer, recipe); o.ready(); return o.draw; }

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

export interface WoodSet { map: THREE.Texture; nor: THREE.Texture }

export function woodSet(r: THREE.WebGLRenderer): WoodSet {
  const map = bake(r, `vec4 px(vec2 u){ vec2 q=u*vec2(1.,3.); float wv=fbm2(u*vec2(2.,3.),vec2(2.,3.),4); float ring=fbm2(vec2(u.x*2.+wv*.35,u.y*14.+wv*2.6),vec2(2.,14.),3); float g=.5+.5*sin((u.y*9.+wv*2.2+ring*.7)*6.283*2.); g=pow(g,1.6);
    float fib=fbm2(u*vec2(8.,240.),vec2(8.,240.),4), f2=fbm2(u*vec2(24.,500.),vec2(24.,500.),2); float pore=smoothstep(.62,.75,fbm2(u*vec2(20.,320.)+4.,vec2(20.,320.),3));
    float v=.55+.32*(1.-g)+.28*(fib-.5)+.14*(f2-.5)-pore*.2; v*=.85+.3*fbm2(u*3.+7.,vec2(3.),4); return vec4(vec3(v,1.-g,pore),.4+.3*(1.-g)+.25*fib-.25*pore); }`, 2048, 2048);
  return { map, nor: bakeNormal(r, map, 2048, 7) };
}
