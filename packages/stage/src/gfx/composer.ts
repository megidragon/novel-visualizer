/**
 * Draws a frame.
 *
 *   shadow map → light (colour + pen lines) → shapes (normals, ids, depth) →
 *   occlusion → edges → blur chain → painterly smoothing → art style →
 *   transition → screen
 *
 * A style only pays for the passes it declares.
 */
import {
  Color, DepthTexture, FloatType, GLSL3, HalfFloatType, LessEqualCompare, LinearFilter, Matrix4, Mesh, NearestFilter, NoBlending, OrthographicCamera, PlaneGeometry,
  RGBAFormat, Scene, ShaderMaterial, UnsignedByteType, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget, type Camera, type InstancedMesh, type IUniform, type Object3D, type PerspectiveCamera, type SkinnedMesh, type Texture, type WebGLRenderer,
} from 'three';
import { COLOR, HASH_NOISE, UNPACK_NORMAL } from './glsl.ts';
import { NOISE } from './noise-texture.ts';
import type { ArtStyle } from './styles.ts';
import { shadowMaterial, shapeMaterial, type Shape, type WorldUniforms } from './world-material.ts';

/** Objects on this layer cast shadows. */
export const CASTS = 1;

const QUAD_VERTEX = /* glsl */ `out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

class Pass {
  private static readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private static readonly quad = new PlaneGeometry(2, 2);
  readonly material: ShaderMaterial;
  private readonly scene = new Scene();

  constructor(fragment: string, uniforms: Record<string, IUniform>) {
    this.material = new ShaderMaterial({
      glslVersion: GLSL3, vertexShader: QUAD_VERTEX, uniforms: { ...uniforms, uNoiseTex: NOISE }, depthTest: false, depthWrite: false, blending: NoBlending,
      fragmentShader: `precision highp float; precision highp int; in vec2 vUv; layout(location = 0) out vec4 o;\n${fragment}`,
    });
    const mesh = new Mesh(Pass.quad, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  run(renderer: WebGLRenderer, target: WebGLRenderTarget | null): void {
    renderer.setRenderTarget(target);
    renderer.render(this.scene, Pass.camera);
  }

  /** Asks the driver for the program without waiting for it. */
  compile(renderer: WebGLRenderer): void {
    renderer.compile(this.scene, Pass.camera);
  }

  dispose(): void {
    this.material.dispose();
  }
}

/** Each kind of mesh needs its own program, and changing programs inside one material is slow. */
const kindOf = (mesh: Mesh): string => ((mesh as InstancedMesh).isInstancedMesh ? 'i' : (mesh as SkinnedMesh).isSkinnedMesh ? 's' : 'p');

const u = <T>(value: T): IUniform<T> => ({ value });

const VIEW_POS = /* glsl */ `
uniform sampler2D tDepth; uniform mat4 uInvProj;
vec3 viewPos(vec2 uv){ vec4 p = uInvProj*vec4(vec3(uv, texture(tDepth, uv).r)*2.-1., 1.); return p.xyz/p.w; }
float linDepth(vec2 uv){ return -viewPos(uv).z; }
`;

const AO_FRAGMENT = /* glsl */ `
${HASH_NOISE}${UNPACK_NORMAL}${VIEW_POS}
uniform sampler2D tInfo; uniform vec2 uRes; uniform float uRadius; uniform mat4 uProj;
void main(){
  vec4 info = texture(tInfo, vUv); if (info.a < .0005){ o = vec4(1.); return; }
  vec3 P = viewPos(vUv); vec3 N = unpackNormal(info.rg); float turn = hash12(gl_FragCoord.xy)*6.2831; float occ = 0.;
  float persp = uProj[3][3] > .5 ? 1. : 1./max(.5, -P.z); float r = clamp(uRadius*uProj[1][1]*.5*persp, .004, .16);
  const int S = 14;
  for (int i = 0; i < S; i++){ float a = (float(i)+.5)/float(S); float t = turn+a*6.2831*5.; vec2 off = vec2(cos(t)*uRes.y/uRes.x, sin(t))*a*r; vec3 Q = viewPos(vUv+off); vec3 v = Q-P; float d2 = dot(v, v); occ += max(0., dot(v, N)-.02-.0015*-P.z)/(d2+.02)*step(d2, uRadius*uRadius*2.5); }
  o = vec4(clamp(1.-occ*uRadius*1.35/float(S), 0., 1.));
}`;

const AO_BLUR = /* glsl */ `
${VIEW_POS}
uniform sampler2D tAO; uniform vec2 uRes;
void main(){ float d = linDepth(vUv), s = 0., w = 0.; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++){ vec2 q = vUv+vec2(x,y)/uRes; float k = exp(-abs(linDepth(q)-d)*6./(1.+d*.1)); s += texture(tAO, q).r*k; w += k; } o = vec4(s/w); }`;

/** r = object borders, g = creases, b = pen lines drawn by the surface pattern, a = 1 - fog. */
const EDGE_FRAGMENT = /* glsl */ `
${HASH_NOISE}${UNPACK_NORMAL}${VIEW_POS}
uniform sampler2D tInfo, tColor; uniform vec2 uRes; uniform float uPx, uStep; uniform vec4 uEdge; uniform float uFogDensity, uFogStart;
void main(){
  vec2 px = vUv*uRes/uPx; vec2 wob = (vec2(vnoise(px*.045+uStep*3.1), vnoise(px*.045+40.-uStep*2.3))-.5)*uEdge.w*uPx/uRes; vec2 c = vUv+wob;
  vec4 i0 = texture(tInfo, c); float d0 = linDepth(c); vec3 n0 = unpackNormal(i0.rg); bool sky0 = i0.a < .0005;
  float t = uEdge.x*uPx*mix(1., .5, smoothstep(9., 46., d0)); if (sky0) t = uEdge.x*uPx*.75; t = max(t, .6);
  float idE = 0., nE = 0., dE = 0.; float leafy = step(i0.b, -.5), fine = step(i0.b, -1.5); float dMin = d0;
  for (int i = 0; i < 4; i++){ float a = float(i)*.7854; vec2 off = vec2(cos(a), sin(a))*t/uRes;
    vec4 p = texture(tInfo, c+off), q = texture(tInfo, c-off); float dp = linDepth(c+off), dq = linDepth(c-off);
    idE = max(idE, max(step(.0006, abs(p.a-i0.a)), step(.0006, abs(q.a-i0.a))));
    leafy = max(leafy, max(step(p.b, -.5), step(q.b, -.5))); fine = max(fine, max(step(p.b, -1.5), step(q.b, -1.5)));
    dE = max(dE, abs(dp+dq-2.*d0)/(min(d0, min(dp, dq))*.05+.05)); dMin = min(dMin, min(dp, dq));
    nE = max(nE, max(1.-dot(n0, unpackNormal(p.rg)), 1.-dot(n0, unpackNormal(q.rg)))); }
  float outer = max(idE, smoothstep(.8, 1.6, dE*uEdge.y)*(1.-leafy*.75))*(1.-fine*.92); float inner = smoothstep(.22, .6, nE*uEdge.z)*(1.-leafy);
  float fade = exp(-max(0., dMin-uFogStart)*uFogDensity*1.25);
  float a = texture(tColor, c).a; float seen = clamp(a/16., 0., 1.); seen *= seen;
  o = vec4(vec3(outer, inner, clamp(a-16., 0., 1.))*seen, fade);
}`;

const DOWN = /* glsl */ `uniform sampler2D tMap; uniform vec2 uTexel;
void main(){ vec3 s = texture(tMap, vUv).rgb*4.; s += texture(tMap, vUv+uTexel*vec2(1,1)).rgb+texture(tMap, vUv+uTexel*vec2(-1,1)).rgb+texture(tMap, vUv+uTexel*vec2(1,-1)).rgb+texture(tMap, vUv+uTexel*vec2(-1,-1)).rgb; s /= 8.; o = vec4(min(s, vec3(12.)), 1.); }`;
const UP = /* glsl */ `uniform sampler2D tMap, tFine; uniform vec2 uTexel; uniform float uMix;
void main(){ vec3 s = vec3(0.); s += texture(tMap, vUv+uTexel*vec2(-1,0)).rgb*2.; s += texture(tMap, vUv+uTexel*vec2(1,0)).rgb*2.; s += texture(tMap, vUv+uTexel*vec2(0,1)).rgb*2.; s += texture(tMap, vUv+uTexel*vec2(0,-1)).rgb*2.; s += texture(tMap, vUv+uTexel*vec2(1,1)).rgb+texture(tMap, vUv+uTexel*vec2(-1,1)).rgb+texture(tMap, vUv+uTexel*vec2(1,-1)).rgb+texture(tMap, vUv+uTexel*vec2(-1,-1)).rgb; o = vec4(mix(texture(tFine, vUv).rgb, s/12., uMix), 1.); }`;

/** Direction of the brush at each point: the smoothed structure tensor of the image. */
const TENSOR = /* glsl */ `${COLOR} uniform sampler2D tMap; uniform vec2 uTexel;
float L(vec2 q){ return sqrt(lum(softClip(texture(tMap, vUv+q*uTexel).rgb))); }
void main(){ float a = L(vec2(-1,-1)), b = L(vec2(0,-1)), c = L(vec2(1,-1)), d = L(vec2(-1,0)), e = L(vec2(1,0)), f = L(vec2(-1,1)), g = L(vec2(0,1)), h = L(vec2(1,1)); float gx = (c+2.*e+h-a-2.*d-f)*.25, gy = (f+2.*g+h-a-2.*b-c)*.25; o = vec4(gx*gx, gy*gy, gx*gy, 1.); }`;
const TENSOR_BLUR = /* glsl */ `uniform sampler2D tMap; uniform vec2 uTexel; void main(){ vec3 s = vec3(0.); float w = 0.; for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++){ float k = exp(-float(x*x+y*y)/9.); s += texture(tMap, vUv+vec2(x,y)*uTexel*1.6).rgb*k; w += k; } o = vec4(s/w, 1.); }`;

/** Anisotropic Kuwahara filter: flattens detail into strokes that follow the shapes. */
const KUWAHARA = /* glsl */ `${COLOR} uniform sampler2D tMap, tTensor; uniform vec2 uTexel; uniform float uRadius;
void main(){
  vec3 g = texture(tTensor, vUv).rgb; float tr = g.x+g.y; float ds = sqrt(max(0., (g.x-g.y)*(g.x-g.y)+4.*g.z*g.z)); float l1 = .5*(tr+ds), l2 = .5*(tr-ds);
  vec2 dir = vec2(l1-g.x, -g.z); dir = dot(dir,dir) > 1e-9 ? normalize(dir) : vec2(0.,1.); float A = l1+l2 > 1e-6 ? (l1-l2)/(l1+l2) : 0.;
  float a = uRadius*(1.+A), b = uRadius/(1.+A); vec2 nrm = vec2(-dir.y, dir.x);
  const float ZETA = .3, ETA = 3.8;
  vec4 m[8]; vec3 s[8]; for (int k = 0; k < 8; k++){ m[k] = vec4(0.); s[k] = vec3(0.); }
  const int N = 4; for (int y = -N; y <= N; y++) for (int x = -N; x <= N; x++){ vec2 v = vec2(x,y)/float(N); if (dot(v,v) > 1.05) continue;
    vec2 off = dir*v.x*a+nrm*v.y*b; vec3 c = softClip(texture(tMap, vUv+off*uTexel).rgb); vec2 q = v*.5; float w[8]; float z; float sum = 0.;
    float vxx = ZETA-ETA*q.x*q.x, vyy = ZETA-ETA*q.y*q.y;
    z = max(0., q.y+vxx); w[0] = z*z; z = max(0., -q.x+vyy); w[2] = z*z; z = max(0., -q.y+vxx); w[4] = z*z; z = max(0., q.x+vyy); w[6] = z*z;
    vec2 p = .70711*vec2(q.x-q.y, q.x+q.y); vxx = ZETA-ETA*p.x*p.x; vyy = ZETA-ETA*p.y*p.y;
    z = max(0., p.y+vxx); w[1] = z*z; z = max(0., -p.x+vyy); w[3] = z*z; z = max(0., -p.y+vxx); w[5] = z*z; z = max(0., p.x+vyy); w[7] = z*z;
    for (int k = 0; k < 8; k++) sum += w[k]; float gs = exp(-3.125*dot(q,q))/max(sum, 1e-5);
    for (int k = 0; k < 8; k++){ float wk = w[k]*gs; m[k] += vec4(c*wk, wk); s[k] += c*c*wk; } }
  vec4 r = vec4(0.); for (int k = 0; k < 8; k++){ vec3 mean = m[k].rgb/max(m[k].w, 1e-5); vec3 var = abs(s[k]/max(m[k].w, 1e-5)-mean*mean); float sg = var.r+var.g+var.b; float w = 1./(1.+pow(900.*sg, 3.)); r += vec4(mean*w, w); }
  o = vec4(r.rgb/r.w, 1.);
}`;

const FINAL = /* glsl */ `${HASH_NOISE}
uniform sampler2D tNow, tBefore; uniform float uProgress; uniform int uKind; uniform vec2 uRes; uniform float uPx, uBlack; uniform vec3 uTint; uniform float uFlash; uniform vec3 uFlashCol;
void main(){
  vec4 now = texture(tNow, vUv); vec3 c = now.rgb;
  if (uProgress < 1.){
    float p = uProgress; vec2 px = vUv*uRes/uPx; vec3 before = texture(tBefore, vUv).rgb; float k = 0.; vec3 edge = vec3(0.); float rim = 0.;
    if (uKind == 0){ k = smoothstep(0., 1., p); }
    else if (uKind == 1){ /* ink or water spreading over paper */ float d = length((vUv-.5)*vec2(uRes.x/uRes.y, 1.)); float n = fbm(px*.0045)*.75+fbm(px*.02)*.25; float f = p*1.9-d*.55-n*.75; k = smoothstep(0., .07, f); rim = smoothstep(-.05, .02, f)*(1.-smoothstep(.02, .13, f)); edge = uTint; }
    else if (uKind == 2){ /* page or panel sliding in */ float e = 1.-pow(1.-p, 3.); float x = vUv.x+vUv.y*.12; float f = e*1.14-(1.12-x); k = step(0., f); rim = (1.-smoothstep(0., .012, abs(f)))*step(p, .98); edge = uTint; if (f < 0.) before *= 1.-.55*exp(f*14.); }
    else if (uKind == 3){ /* iris */ float d = length((vUv-.5)*vec2(uRes.x/uRes.y, 1.)); float r = p < .5 ? (1.-p*2.)*1.05 : (p*2.-1.)*1.05; vec3 s = p < .5 ? before : c; k = 1.; c = mix(uTint, s, smoothstep(0., .006, r-d)); }
    else if (uKind == 4){ /* blocks */ vec2 b = floor(vUv*vec2(uRes.x/uRes.y, 1.)*26.); float h = hash12(b)*.6+(b.y/26.)*.4; k = step(h, p*1.05); }
    else if (uKind == 5){ /* glitch */ float row = floor(vUv.y*34.); float t = floor(p*14.); float sh = (hash12(vec2(row, t))-.5)*.22*sin(p*3.1416); vec2 q = vec2(fract(vUv.x+sh), vUv.y); vec3 a = texture(tBefore, q).rgb, b2 = vec3(texture(tNow, q+vec2(.012*sin(p*3.14),0.)).r, texture(tNow, q).g, texture(tNow, q-vec2(.012*sin(p*3.14),0.)).b); k = 1.; c = mix(a, b2, step(hash12(vec2(row*1.7, t+4.)), p*1.1)); }
    else if (uKind == 6){ /* burning or tarnishing away */ float n = fbm(px*.007)*.8+fbm(px*.05)*.2; float f = p*1.25-n; k = smoothstep(0., .01, f); rim = smoothstep(-.09, 0., f)*(1.-step(0., f)); before = mix(before, before*vec3(.35,.2,.1), smoothstep(-.16, -.02, f)); edge = uTint; }
    c = mix(before, c, k); c = mix(c, edge, clamp(rim, 0., 1.));
  }
  c = mix(c, uFlashCol, uFlash); c *= 1.-uBlack; o = vec4(c, 1.);
}`;

export type TransitionKind = 'dissolve' | 'bleed' | 'page' | 'iris' | 'blocks' | 'glitch' | 'burn';
const KINDS: TransitionKind[] = ['dissolve', 'bleed', 'page', 'iris', 'blocks', 'glitch', 'burn'];

const target = (w: number, h: number, options: ConstructorParameters<typeof WebGLRenderTarget>[2] = {}): WebGLRenderTarget =>
  new WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, generateMipmaps: false, ...options });

export interface Look {
  paper: Color;
  ink: Color;
  accent: Color;
  /** The five colours that define the place. */
  palette: Color[];
  exposure: number;
  /** Where the main light sits on screen, for rays and glows. */
  sun: Vector3;
  /** 0 = airy, 1 = oppressive. */
  gloom: number;
}

const probe = new Vector3();
/** Where a light infinitely far away falls on the screen; `z` fades to 0 as it leaves the picture. */
export function onScreen(camera: PerspectiveCamera, towards: Vector3, strength: number, out: Vector3): Vector3 {
  probe.copy(towards).transformDirection(camera.matrixWorldInverse);
  if (probe.z > -0.05) return out.set(0.5, 1.4, 0);
  probe.applyMatrix4(camera.projectionMatrix);
  const x = probe.x * 0.5 + 0.5, y = probe.y * 0.5 + 0.5, away = Math.max(0, Math.abs(probe.x) - 1, Math.abs(probe.y) - 1);
  return out.set(x, y, strength * Math.max(0, 1 - away * 1.6));
}

export class Composer {
  readonly renderer: WebGLRenderer;
  private readonly shared: WorldUniforms;
  readonly lightCamera = new OrthographicCamera(-12, 12, 12, -12, 1, 90);
  private readonly shadowTarget: WebGLRenderTarget;
  private readonly shadowMats = new Map<string, ShaderMaterial>();
  private readonly shapeMats = new Map<string, ShaderMaterial>();
  private readonly swapped: { mesh: Mesh; material: ShaderMaterial }[] = [];

  private width = 1;
  private height = 1;
  private color!: WebGLRenderTarget;
  private info!: WebGLRenderTarget;
  private aoRaw!: WebGLRenderTarget;
  private ao!: WebGLRenderTarget;
  private edge!: WebGLRenderTarget;
  private smooth!: WebGLRenderTarget;
  private tensorA!: WebGLRenderTarget;
  private tensorB!: WebGLRenderTarget;
  private down: WebGLRenderTarget[] = [];
  private up: WebGLRenderTarget[] = [];
  private now!: WebGLRenderTarget;
  private before!: WebGLRenderTarget;

  private readonly aoPass: Pass;
  private readonly aoBlurPass: Pass;
  private readonly edgePass: Pass;
  private readonly downPass: Pass;
  private readonly upPass: Pass;
  private readonly tensorPass: Pass;
  private readonly tensorBlurPass: Pass;
  private readonly kuwaharaPass: Pass;
  private readonly finalPass: Pass;
  private readonly stylePasses = new Map<string, Pass>();
  private readonly styleUniforms: Record<string, IUniform>;

  look: Look = {
    paper: new Color('#f3ead8'), ink: new Color('#16151a'), accent: new Color('#b3322c'), palette: ['#c9b48a', '#6c8d74', '#28324e', '#b98a3a', '#7b2230'].map(c => new Color(c)), exposure: 1, sun: new Vector3(0.5, 0.7, 1), gloom: 0.3,
  };
  private progress = 1;

  constructor(renderer: WebGLRenderer, shared: WorldUniforms) {
    this.renderer = renderer;
    this.shared = shared;
    renderer.autoClear = false;

    this.shadowTarget = new WebGLRenderTarget(2048, 2048, { depthBuffer: true });
    const depth = new DepthTexture(2048, 2048, FloatType);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = LinearFilter;
    depth.magFilter = LinearFilter;
    this.shadowTarget.depthTexture = depth;
    shared.uShadowMap.value = depth;
    this.lightCamera.layers.set(CASTS);

    const res = u(new Vector2()), px = u(1), invProj = u(new Matrix4()), proj = u(new Matrix4()), step = u(0);
    this.styleUniforms = {
      tColor: u(null), tInfo: u(null), tDepth: u(null), tEdge: u(null), tSmooth: u(null), tAO: u(null), tBlur1: u(null), tBlur2: u(null), tBlur3: u(null), tBlur4: u(null), tTensor: u(null),
      uRes: res, uPx: px, uInvProj: invProj, uTime: shared.uTime, uStep: step, uPaper: u(this.look.paper), uInk: u(this.look.ink), uAccent: u(this.look.accent), uPal: u(this.look.palette), uExposure: u(1),
      uSun: u(this.look.sun), uGloom: u(0.3), uNight: shared.uNight, uFogDensity: shared.uFogDensity, uFogStart: shared.uFogStart, uSkyLow: shared.uSkyLow, uSkyMid: shared.uSkyMid, uSkyTop: shared.uSkyTop, uFocus: u(8), uSeed: u(0),
    };
    this.aoPass = new Pass(AO_FRAGMENT, { tInfo: u(null), tDepth: u(null), uInvProj: invProj, uProj: proj, uRes: u(new Vector2()), uRadius: u(0.9) });
    this.aoBlurPass = new Pass(AO_BLUR, { tAO: u(null), tDepth: u(null), uInvProj: invProj, uRes: u(new Vector2()) });
    this.edgePass = new Pass(EDGE_FRAGMENT, { tInfo: u(null), tColor: u(null), tDepth: u(null), uInvProj: invProj, uRes: res, uPx: px, uStep: step, uEdge: u(new Vector4(1, 1, 1, 0)), uFogDensity: shared.uFogDensity, uFogStart: shared.uFogStart });
    this.downPass = new Pass(DOWN, { tMap: u(null), uTexel: u(new Vector2()) });
    this.upPass = new Pass(UP, { tMap: u(null), tFine: u(null), uTexel: u(new Vector2()), uMix: u(0.6) });
    this.tensorPass = new Pass(TENSOR, { tMap: u(null), uTexel: u(new Vector2()) });
    this.tensorBlurPass = new Pass(TENSOR_BLUR, { tMap: u(null), uTexel: u(new Vector2()) });
    this.kuwaharaPass = new Pass(KUWAHARA, { tMap: u(null), tTensor: u(null), uTexel: u(new Vector2()), uRadius: u(6) });
    this.finalPass = new Pass(FINAL, { tNow: u(null), tBefore: u(null), uProgress: u(1), uKind: u(0), uRes: res, uPx: px, uBlack: u(0), uTint: u(new Color(0.1, 0.09, 0.1)), uFlash: u(0), uFlashCol: u(new Color(1, 1, 1)) });
  }

  setSize(width: number, height: number): void {
    const w = Math.max(2, Math.round(width)), h = Math.max(2, Math.round(height));
    if (w === this.width && h === this.height && this.color) return;
    this.width = w;
    this.height = h;
    this.disposeTargets();
    this.color = new WebGLRenderTarget(w, h, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, samples: 4, depthBuffer: true });
    // Ids cannot be averaged, so this one has no antialiasing.
    this.info = new WebGLRenderTarget(w, h, { type: HalfFloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: true, depthTexture: new DepthTexture(w, h, UnsignedIntType) });
    this.aoRaw = target(w / 2, h / 2, { type: UnsignedByteType });
    this.ao = target(w / 2, h / 2, { type: UnsignedByteType });
    this.edge = target(w, h, { type: UnsignedByteType });
    this.smooth = target(w, h);
    this.tensorA = target(w / 2, h / 2);
    this.tensorB = target(w / 2, h / 2);
    this.down = [2, 4, 8, 16, 32].map(k => target(w / k, h / k));
    this.up = [2, 4, 8, 16].map(k => target(w / k, h / k));
    // A picture on its way out survives a change of size.
    if (this.now) this.now.setSize(w, h);
    else this.now = target(w, h, { type: UnsignedByteType });
    this.before ??= target(w, h, { type: UnsignedByteType });
  }

  /** Keeps the current picture to transition away from it. */
  hold(): void {
    [this.now, this.before] = [this.before, this.now];
    // The picture that is leaving keeps its own size.
    this.now.setSize(this.width, this.height);
  }

  /**
   * Asks the driver for the programs that some things on the set will need.
   * A program made for the screen is of no use for a picture in memory, so there has to be one already.
   */
  request(things: Object3D, camera: Camera, set: Scene | null = null): void {
    if (!this.color) this.setSize(16, 16);
    this.renderer.setRenderTarget(this.color);
    this.renderer.compile(things, camera, set);
    this.renderer.setRenderTarget(null);
  }

  /** Asks for every program that drawing a scene in some styles will need. */
  compile(scene: Scene, camera: Camera, styles: readonly ArtStyle[]): void {
    const { renderer } = this;
    this.request(scene, camera);
    renderer.setRenderTarget(this.color);
    const back = this.shapes(scene);
    renderer.compile(scene, camera);
    back();
    scene.traverse(o => { const mesh = o as Mesh; if (mesh.isMesh) mesh.material = this.shadowFor(mesh); });
    renderer.compile(scene, camera);
    for (const pass of [this.aoPass, this.aoBlurPass, this.edgePass, this.downPass, this.upPass, this.tensorPass, this.tensorBlurPass, this.kuwaharaPass, ...styles.map(s => this.passFor(s))]) pass.compile(renderer);
    renderer.setRenderTarget(null);
    this.finalPass.compile(renderer);
  }

  setTransition(kind: TransitionKind, progress: number, tint: Color): void {
    const uniforms = this.finalPass.material.uniforms;
    uniforms.uKind.value = KINDS.indexOf(kind);
    uniforms.uTint.value = tint;
    this.progress = progress;
  }

  setVeil(black: number, flash: number, color: Color): void {
    const uniforms = this.finalPass.material.uniforms;
    uniforms.uBlack.value = black;
    uniforms.uFlash.value = flash;
    uniforms.uFlashCol.value = color;
  }

  render(scene: Scene, camera: Camera, style: ArtStyle, options: { step: number; focus: number; output?: WebGLRenderTarget | null }): void {
    const { renderer, shared } = this;
    const uniforms = this.styleUniforms;
    camera.updateMatrixWorld();

    // 1. shadows
    const background = scene.background;
    scene.background = null;
    this.lightCamera.updateMatrixWorld();
    (shared.uShadowMatrix.value as Matrix4).multiplyMatrices(this.lightCamera.projectionMatrix, this.lightCamera.matrixWorldInverse);
    shared.uShadowOn.value = 0;
    const lit = this.swap(scene, mesh => (mesh.layers.isEnabled(CASTS) ? this.shadowFor(mesh) : null));
    renderer.setRenderTarget(this.shadowTarget);
    renderer.clear();
    renderer.render(scene, this.lightCamera);
    lit();
    shared.uShadowOn.value = 1;

    // 2. light
    renderer.setRenderTarget(this.color);
    renderer.clear();
    renderer.render(scene, camera);

    // 3. shapes
    const back = this.shapes(scene);
    renderer.setRenderTarget(this.info);
    renderer.clear();
    renderer.render(scene, camera);
    back();
    scene.background = background;

    const color = this.color.texture, info = this.info.texture, depth = this.info.depthTexture as Texture;
    uniforms.uRes.value.set(this.width, this.height);
    uniforms.uPx.value = this.height / 1080;
    uniforms.uStep.value = options.step;
    uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
    this.aoPass.material.uniforms.uProj.value.copy(camera.projectionMatrix);
    uniforms.tColor.value = color;
    uniforms.tInfo.value = info;
    uniforms.tDepth.value = depth;
    uniforms.uFocus.value = options.focus;
    uniforms.uPaper.value = this.look.paper;
    uniforms.uInk.value = this.look.ink;
    uniforms.uAccent.value = this.look.accent;
    uniforms.uPal.value = this.look.palette;
    uniforms.uExposure.value = this.look.exposure;
    uniforms.uSun.value = this.look.sun;
    uniforms.uGloom.value = this.look.gloom;

    // 4. what the style asks for
    if (style.ao) {
      const a = this.aoPass.material.uniforms;
      a.tInfo.value = info;
      a.tDepth.value = depth;
      a.uRes.value.set(this.aoRaw.width, this.aoRaw.height);
      a.uRadius.value = style.ao;
      this.aoPass.run(renderer, this.aoRaw);
      const b = this.aoBlurPass.material.uniforms;
      b.tAO.value = this.aoRaw.texture;
      b.tDepth.value = depth;
      b.uRes.value.set(this.ao.width, this.ao.height);
      this.aoBlurPass.run(renderer, this.ao);
      uniforms.tAO.value = this.ao.texture;
    }
    if (style.edges) {
      const e = this.edgePass.material.uniforms;
      e.tInfo.value = info;
      e.tColor.value = color;
      e.tDepth.value = depth;
      e.uEdge.value.set(...style.edges);
      this.edgePass.run(renderer, this.edge);
      uniforms.tEdge.value = this.edge.texture;
    }
    if (style.blur) this.blur(color);
    if (style.smooth) {
      const half = this.tensorA;
      this.tensorPass.material.uniforms.tMap.value = color;
      this.tensorPass.material.uniforms.uTexel.value.set(2 / this.width, 2 / this.height);
      this.tensorPass.run(renderer, this.tensorA);
      this.tensorBlurPass.material.uniforms.tMap.value = half.texture;
      this.tensorBlurPass.material.uniforms.uTexel.value.set(1 / half.width, 1 / half.height);
      this.tensorBlurPass.run(renderer, this.tensorB);
      const k = this.kuwaharaPass.material.uniforms;
      k.tMap.value = color;
      k.tTensor.value = this.tensorB.texture;
      k.uTexel.value.set(1 / this.width, 1 / this.height);
      k.uRadius.value = Math.max(2, style.smooth * (this.height / 1080));
      this.kuwaharaPass.run(renderer, this.smooth);
      uniforms.tSmooth.value = this.smooth.texture;
      uniforms.tTensor.value = this.tensorB.texture;
    }

    // 5. the style itself, then the transition
    this.passFor(style).run(renderer, this.now);
    const f = this.finalPass.material.uniforms;
    f.tNow.value = this.now.texture;
    f.tBefore.value = this.before.texture;
    f.uProgress.value = this.progress;
    this.finalPass.run(renderer, options.output ?? null);
  }

  /** Dresses every mesh in another material for one pass; null hides it. Returns how to undo it. */
  private swap(scene: Scene, pick: (mesh: Mesh) => ShaderMaterial | null): () => void {
    const list = this.swapped;
    list.length = 0;
    scene.traverseVisible(o => { const mesh = o as Mesh; if (mesh.isMesh) list.push({ mesh, material: mesh.material as ShaderMaterial }); });
    for (const { mesh } of list) {
      const material = pick(mesh);
      if (material) mesh.material = material;
      else mesh.visible = false;
    }
    return () => { for (const { mesh, material } of list) { mesh.material = material; mesh.visible = true; } };
  }

  private shapes(scene: Scene): () => void {
    return this.swap(scene, mesh => {
      const shape = (mesh.material as ShaderMaterial).userData.shape as Shape | undefined;
      if (!shape) return null;
      const key = `${kindOf(mesh)}${shape.foliage ? 'f' : ''}${shape.fine ? 'c' : ''}${shape.double ? 'd' : ''}${shape.id ?? ''}`;
      let material = this.shapeMats.get(key);
      if (!material) { material = shapeMaterial(this.shared, shape); this.shapeMats.set(key, material); }
      return material;
    });
  }

  private shadowFor(mesh: Mesh): ShaderMaterial {
    const key = kindOf(mesh);
    let material = this.shadowMats.get(key);
    if (!material) { material = shadowMaterial(this.shared); this.shadowMats.set(key, material); }
    return material;
  }

  private blur(source: Texture): void {
    const { renderer, down, up } = this;
    const d = this.downPass.material.uniforms, p = this.upPass.material.uniforms;
    let from = source, w = this.width, h = this.height;
    for (const level of down) {
      d.tMap.value = from;
      d.uTexel.value.set(1 / w, 1 / h);
      this.downPass.run(renderer, level);
      from = level.texture;
      w = level.width;
      h = level.height;
    }
    let coarse = down[down.length - 1];
    for (let i = up.length - 1; i >= 0; i--) {
      p.tMap.value = coarse.texture;
      p.tFine.value = down[i].texture;
      p.uTexel.value.set(1 / coarse.width, 1 / coarse.height);
      p.uMix.value = 0.62;
      this.upPass.run(renderer, up[i]);
      coarse = up[i];
    }
    up.forEach((level, i) => (this.styleUniforms[`tBlur${i + 1}`].value = level.texture));
  }

  private passFor(style: ArtStyle): Pass {
    let pass = this.stylePasses.get(style.id);
    if (!pass) {
      pass = new Pass(`${HASH_NOISE}${COLOR}${UNPACK_NORMAL}${VIEW_POS}${STYLE_PRELUDE}\n${style.fragment}\nvoid main(){ vec3 c = clamp(style(vUv), 0., 1.); ${style.pigment ? `c = clamp(pigment(c, vUv, ${style.pigment.toFixed(2)}), 0., 1.);` : ''} o = vec4(c, 1.); }`, this.styleUniforms);
      this.stylePasses.set(style.id, pass);
    }
    return pass;
  }

  private disposeTargets(): void {
    for (const t of [this.color, this.info, this.aoRaw, this.ao, this.edge, this.smooth, this.tensorA, this.tensorB, ...this.down, ...this.up]) {
      t?.depthTexture?.dispose();
      t?.dispose();
    }
  }

  dispose(): void {
    this.disposeTargets();
    this.now?.dispose();
    this.before?.dispose();
    this.shadowTarget.dispose();
    for (const m of [...this.shadowMats.values(), ...this.shapeMats.values()]) m.dispose();
    for (const pass of [this.aoPass, this.aoBlurPass, this.edgePass, this.downPass, this.upPass, this.tensorPass, this.tensorBlurPass, this.kuwaharaPass, this.finalPass, ...this.stylePasses.values()]) pass.dispose();
  }
}

/** What every style can use. */
const STYLE_PRELUDE = /* glsl */ `
uniform sampler2D tColor, tInfo, tEdge, tSmooth, tAO, tBlur1, tBlur2, tBlur3, tBlur4, tTensor;
uniform vec2 uRes; uniform float uPx, uTime, uStep, uExposure, uGloom, uNight, uFogDensity, uFogStart, uFocus, uSeed;
uniform vec3 uPaper, uInk, uAccent, uPal[5], uSun, uSkyLow, uSkyMid, uSkyTop;
/* Position in 1080p pixels: textures and strokes keep their size at any resolution. */
#define PX(uv) ((uv)*uRes/uPx)
float aspect(){ return uRes.x/uRes.y; }
/* A sombre mood closes in from the edges. */
float shroud(vec2 uv){ vec2 q = (uv-.5)*vec2(min(aspect(), 1.6)/1.3, 1.); return 1.-uGloom*.66*smoothstep(.2, .76, length(q)); }
vec3 beauty(vec2 uv){ return texture(tColor, uv).rgb*uExposure*shroud(uv); }
vec3 painted(vec2 uv){ return texture(tSmooth, uv).rgb*uExposure*shroud(uv); }
/* Eyes, mouths and other small dark things a broad brush would wipe out. */
float fine(vec2 uv){ return smoothstep(.05, .24, lum(display(painted(uv)))-lum(display(beauty(uv)))); }
float idAt(vec2 uv){ return texture(tInfo, uv).a; }
bool isSky(vec2 uv){ return idAt(uv) < .0005; }
bool isActor(vec2 uv){ return idAt(uv) > .7805; }
bool isSkin(vec2 uv){ return texture(tInfo, uv).b > .5; }
float occlusion(vec2 uv){ return texture(tAO, uv).r; }
float farness(vec2 uv){ return isSky(uv) ? 1. : 1.-exp(-max(0., linDepth(uv)-uFogStart)*uFogDensity); }
float vignette(vec2 uv, float amount){ vec2 q = (uv-.5)*vec2(min(aspect(), 1.6)/1.3, 1.); return 1.-smoothstep(.32, .95, length(q)*1.35)*amount; }
/* How much of this point is behind something that glows or floats. */
float covered(vec2 uv){ return 1.-clamp(texture(tColor, uv).a/16., 0., 1.); }
/* The outline of a ghost or a flame, which the second pass does not know about. */
float hem(vec2 uv){ vec2 t = vec2(1.5)*uPx/uRes; return length(vec2(covered(uv+vec2(t.x,0.))-covered(uv-vec2(t.x,0.)), covered(uv+vec2(0.,t.y))-covered(uv-vec2(0.,t.y)))); }
/* Paper cannot shine: there, light is painted with its own colour and a contour, and only its core stays white. */
vec3 pigment(vec3 c, vec2 uv, float amount){
  float k = covered(uv), g = hem(uv); if (k+g < .02) return c;
  vec3 b = texture(tColor, uv).rgb; float m = max(b.r, max(b.g, b.b)); vec3 hue = b/max(m, .001); hue = clamp(saturate3(hue, 1.9), 0., 1.); float vivid = max(hue.r, max(hue.g, hue.b))-min(hue.r, min(hue.g, hue.b)); float core = smoothstep(1.9, 4., m)*smoothstep(.5, .95, k);
  c = mix(c, mix(c, uPaper, .55)*mix(vec3(1.), hue, .8), smoothstep(.04, .55, k)*vivid*amount*(1.-core*.85));
  return mix(c, mix(uInk, hue*.55, clamp(vivid*1.3, 0., 1.)), smoothstep(.10, .42, g)*.85*amount);
}
/* Tooth of the paper, 0..1. */
float tooth(vec2 px){ return vnoise(px*.55)*.35+vnoise(px*1.1+7.)*.35+vnoise(px*.19+3.)*.3; }
float fibres(vec2 px){ float a = vnoise(px*vec2(.012,.35)), b = vnoise(px*vec2(.3,.014)+9.); return max(smoothstep(.8,.9,a), smoothstep(.82,.92,b)); }
`;
