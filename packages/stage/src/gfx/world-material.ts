/**
 * The one material used by everything solid, plus the sky, shadow and glow
 * materials around it. All of them share the same uniform objects, so a scene
 * is relit by changing a few values.
 */
import { AddEquation, BackSide, Color, CustomBlending, DoubleSide, FrontSide, GLSL3, Matrix4, NoBlending, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, SrcAlphaFactor, Vector2, Vector3, Vector4, ZeroFactor, type IUniform, type Texture } from 'three';
import { PATTERNS, type PatternId } from '@nv/core';
import { COLOR, COLOR_OUT, HASH_NOISE, PACK_NORMAL, patternLib, SKY } from './glsl.ts';
import { NOISE } from './noise-texture.ts';

export const LAMPS = 10;

export interface WorldUniforms {
  [name: string]: IUniform;
}

export function createWorldUniforms(): WorldUniforms {
  return {
    uNoiseTex: NOISE,
    uTime: { value: 0 },
    uWind: { value: 1 },
    uNight: { value: 0 },
    uBoil: { value: 0 },
    uBoilSeed: { value: 0 },
    /** How much of the height of the picture a pixel takes, from -1 to 1. */
    uFine: { value: 2 / 900 },
    /** Lowest point of whoever is filmed that has to be seen, and how wide a way the grass leaves up to there. */
    uSight: { value: new Vector4(0, 0, 0, 0) },
    // light
    uKeyDir: { value: new Vector3(0.4, 0.8, 0.5).normalize() },
    uKeyCol: { value: new Color(1, 1, 1) },
    uSkyCol: { value: new Color(0.4, 0.5, 0.6) },
    uGndCol: { value: new Color(0.3, 0.25, 0.2) },
    uRimCol: { value: new Color(0.3, 0.3, 0.3) },
    /** Light that follows the camera and only touches the cast, like the small lamp next to a film camera. */
    uFill: { value: new Color(0, 0, 0) },
    uLampPos: { value: Array.from({ length: LAMPS }, () => new Vector4(0, 0, 0, 1)) },
    uLampCol: { value: Array.from({ length: LAMPS }, () => new Color(0, 0, 0)) },
    uGlow: { value: 1 },
    // shadows
    uShadowMap: { value: null },
    uShadowMatrix: { value: new Matrix4() },
    uShadowTexel: { value: 1 / 2048 },
    uShadowOn: { value: 1 },
    // how the current art style wants to be shaded: bands, softness, flatness, specular
    uShade: { value: new Vector4(0, 0.1, 0, 0.5) },
    uWrap: { value: 0.1 },
    uDetail: { value: 1 },
    uFacet: { value: 0 },
    // sunlight cut by windows (wall x, spacing, half width, count / sill, top, moving, strength) or by leaves
    uGobo: { value: new Vector4(-5, 3, 0.5, 2) },
    uGobo2: { value: new Vector4(1, 2.4, 0, 0) },
    uDapple: { value: 0 },
    uSnow: { value: 0 },
    uWet: { value: 0 },
    // air
    uFogDensity: { value: 0.012 },
    uFogStart: { value: 14 },
    uMistTop: { value: 0 },
    uMistAmount: { value: 0 },
    // sky
    uSkyTop: { value: new Color('#3f78c0') },
    uSkyMid: { value: new Color('#8fc0e8') },
    uSkyLow: { value: new Color('#e8f0f0') },
    uSkyGround: { value: new Color('#8a8a80') },
    uSunDir: { value: new Vector3(0.4, 0.5, -0.6).normalize() },
    uSunCol: { value: new Color(1, 0.9, 0.7) },
    uSunGlow: { value: 1 },
  };
}

const DEFORM = /* glsl */ `
in vec3 tint; in vec4 info;
uniform float uTime, uWind, uBoil, uBoilSeed; uniform vec4 uSight;
void deform(inout vec4 w, vec3 n, mat4 m){
  float s = info.w;
  if (s != 0.){ float ph = w.x*.35+w.z*.28; w.xz += vec2(sin(uTime*1.3+ph)+.5*sin(uTime*2.9+ph*2.3+w.y), .7*cos(uTime*1.1+ph*1.3)+.3*sin(uTime*2.3+ph*3.1))*s*uWind*.09; }
  if (uBoil > 0.){ vec3 q = w.xyz*2.3+uBoilSeed; float k = min(uBoil, fract(info.z)); w.xyz += n*(vnoise3(q)-.5)*k+(vec3(vnoise3(q*.6+3.), vnoise3(q*.6+7.), vnoise3(q*.6+13.))-.5)*k*.7; }
#ifdef FINE
  /* Grass bows out of the way between the camera and a face. */
  if (uSight.w > 0.){
    vec3 root = m[3].xyz; vec2 a = cameraPosition.xz, d = uSight.xz-a; float t = dot(root.xz-a, d)/max(dot(d, d), .01), off = length(root.xz-a-d*clamp(t, 0., 1.))/uSight.w;
    float top = max(mix(cameraPosition.y, uSight.y, clamp(t, 0., 1.))-root.y, .02), h = max(w.y-root.y, 0.);
    w.y -= max(0., h-top*(1.-exp(-h/top)))*smoothstep(1.6, .8, off)*step(-.2, t)*smoothstep(1.04, .96, t);
  }
#endif
}
mat4 modelFull(){
#ifdef USE_INSTANCING
  return modelMatrix*instanceMatrix;
#else
  return modelMatrix;
#endif
}
#include <skinning_pars_vertex>
/* Moves a vertex with its bones. */
void pose(inout vec3 p, inout vec3 n){
#ifdef USE_SKINNING
  mat4 k = skinWeight.x*getBoneMatrix(skinIndex.x)+skinWeight.y*getBoneMatrix(skinIndex.y)+skinWeight.z*getBoneMatrix(skinIndex.z)+skinWeight.w*getBoneMatrix(skinIndex.w);
  k = bindMatrixInverse*k*bindMatrix; p = (k*vec4(p, 1.)).xyz; n = normalize(mat3(k)*n);
#endif
}
vec3 worldNormal(mat4 m, vec3 n){ return normalize(mat3(m)*(n/vec3(dot(m[0].xyz,m[0].xyz), dot(m[1].xyz,m[1].xyz), dot(m[2].xyz,m[2].xyz)))); }
`;

const WORLD_VERTEX = /* glsl */ `
${HASH_NOISE}
${DEFORM}
out vec3 vWorld; out vec3 vN; out vec2 vUv; out vec3 vTint; flat out float vPattern; out float vGlow; out vec3 vLocal;
void main(){
  mat4 m = modelFull(); vec3 p0 = position, n0 = normal;
#ifdef FACE
  n0 = normalize(n0*vec3(.75, .5, 1.)+vec3(0., .1, .55)); /* cheeks and nose cast no hard shapes on the painting */
#endif
  pose(p0, n0);
  vec4 w = m*vec4(p0, 1.);
  vec3 n = worldNormal(m, n0);
  deform(w, n, m);
  vWorld = w.xyz; vN = n; vUv = uv; vTint = tint; vLocal = position;
#ifdef USE_INSTANCING_COLOR
  vTint *= instanceColor;
#endif
  vPattern = info.x; vGlow = info.y;
  gl_Position = projectionMatrix*viewMatrix*w;
}
`;

const LIGHTING = /* glsl */ `
uniform vec3 uKeyDir, uKeyCol, uSkyCol, uGndCol, uRimCol, uFill;
uniform vec4 uLampPos[${LAMPS}]; uniform vec3 uLampCol[${LAMPS}];
uniform highp sampler2DShadow uShadowMap; uniform mat4 uShadowMatrix; uniform float uShadowTexel, uShadowOn;
uniform vec4 uShade, uGobo, uGobo2; uniform float uWrap, uGlow, uDapple;
/* What windows and tree crowns leave of the sunlight. People keep enough of it to be seen. */
float gobo(vec3 P){
  float k = 1.;
#ifdef LOCAL_PATTERN
  k = mix(1., .6, uGobo2.w);
#else
  if (uGobo2.w > 0.){
    float t = max(0., (uGobo.x-P.x)/min(uKeyDir.x, -.05)); vec3 q = P+uKeyDir*t; float z = q.z/uGobo.y+uGobo.w*.5+uGobo2.z*uTime; float f = abs(fract(z)-.5)*uGobo.y; float s = .025+.02*t;
    float m = smoothstep(uGobo.z+s, uGobo.z-s, f)*smoothstep(uGobo2.x-s, uGobo2.x+s, q.y)*smoothstep(uGobo2.y+s, uGobo2.y-s, q.y)*step(0., z)*step(z, uGobo.w);
    m *= smoothstep(.01, .02+s, f)*smoothstep(.0, .015+s*.7, abs(q.y-mix(uGobo2.x, uGobo2.y, .58))); k = mix(1., m, uGobo2.w); }
#endif
  if (uDapple > 0.){ vec3 q = P-uKeyDir*(P.y/max(uKeyDir.y, .2)); float n = vnoise(q.xz*.62+uTime*.03)*.6+vnoise(q.xz*1.7-uTime*.05)*.4; k *= mix(1., smoothstep(.36, .6, n), uDapple); }
  return k;
}
float shadowAt(vec3 P, vec3 N){
  if (uShadowOn < .5) return 1.;
  vec4 s = uShadowMatrix*vec4(P+N*.035, 1.); vec3 c = s.xyz/s.w*.5+.5;
  if (c.x < 0. || c.x > 1. || c.y < 0. || c.y > 1. || c.z > 1.) return 1.;
  float r = hash12(gl_FragCoord.xy)*6.2831; mat2 R = mat2(cos(r), -sin(r), sin(r), cos(r)); float sum = 0.; float spread = uShadowTexel*mix(2.4, .9, step(.5, uShade.x));
  for (int i = 0; i < 9; i++){ float a = float(i)*2.4; float d = sqrt((float(i)+.5)/9.); sum += texture(uShadowMap, vec3(c.xy+R*vec2(cos(a), sin(a))*d*spread, c.z-.0009)); }
  vec2 e = smoothstep(vec2(0.), vec2(.06), min(c.xy, 1.-c.xy)); return mix(1., sum/9., e.x*e.y);
}
float ramp(float x){
  if (uShade.x < .5) return x;
  float b = uShade.x, y = x*b, f = floor(y), t = smoothstep(.5-uShade.y, .5+uShade.y, fract(y));
  return clamp((f+t)/b, 0., 1.);
}
vec3 lightUp(vec3 albedo, vec3 P, vec3 N, vec3 V, float gloss, float ao){
  float ndl = dot(N, uKeyDir); float sh = shadowAt(P, N)*gobo(P);
  float key = ramp(clamp((ndl+uWrap)/(1.+uWrap), 0., 1.)*sh);
  float flatten = uShade.z;
  key = mix(key, mix(.18, .82, sh*step(-.1, ndl)), flatten);
  vec3 amb = mix(uGndCol, uSkyCol, mix(N.y*.5+.5, .72, flatten));
  vec3 light = amb*ao+uKeyCol*key;
#ifdef LOCAL_PATTERN
  light += uFill*mix(ramp(clamp(dot(N, V)*.6+N.y*.2+.4, 0., 1.)), .8, flatten);
#endif
  for (int i = 0; i < ${LAMPS}; i++){
    vec3 d = uLampPos[i].xyz-P; float r = uLampPos[i].w; float q = dot(d, d)/(r*r); if (q > 1.) continue;
    float att = (1.-q)*(1.-q)/(1.+3.5*q); float nl = clamp((dot(N, normalize(d))+.35)/1.35, 0., 1.);
    light += uLampCol[i]*att*mix(ramp(nl), .8, flatten);
  }
  vec3 c = albedo*light;
  if (gloss > .01){
    vec3 H = normalize(uKeyDir+V); float pw = mix(12., 220., gloss*gloss); float s = pow(max(dot(N, H), 0.), pw)*gloss*sh;
    if (uShade.x > .5) s = smoothstep(.12, .2, s)*gloss;
    float fr = pow(1.-max(dot(N, V), 0.), 4.);
    vec3 sky = skyGradient(reflect(-V, N));
    c = mix(c, sky, clamp(fr*gloss*.7+gloss*gloss*.12, 0., .7)*(1.-flatten));
    c += uKeyCol*s*uShade.w*(1.-flatten*.5);
  }
  float rim = pow(1.-max(dot(N, V), 0.), 3.)*(.35+.65*clamp(ndl+.4, 0., 1.));
  if (uShade.x > .5) rim = smoothstep(.28, .4, rim)*.6;
  c += uRimCol*rim*(1.-flatten)*(.3+.7*lum(albedo));
  return c;
}
`;

const FOG = /* glsl */ `
uniform float uFogDensity, uFogStart, uMistTop, uMistAmount;
vec3 airAt(vec3 c, vec3 P, out float amount){
  vec3 d = P-cameraPosition; float l = length(d); vec3 dir = d/l;
  float f = 1.-exp(-max(0., l-uFogStart)*uFogDensity);
  if (uMistAmount > 0.){ float n = fbm(P.xz*.07+uTime*.02); float m = smoothstep(uMistTop+n*3., uMistTop-4.+n*3., P.y)*uMistAmount*smoothstep(6., 34., l); f = max(f, m); }
  amount = f; dir.y = max(dir.y*.55, -.02);
  return mix(c, skyGradient(normalize(dir)), f);
}
`;

const worldFragment = (patterns?: readonly PatternId[]): string => /* glsl */ `
precision highp float; precision highp int;
in vec3 vWorld; in vec3 vN; in vec2 vUv; in vec3 vTint; flat in float vPattern; in float vGlow; in vec3 vLocal;
uniform float uTime, uNight, uDetail, uFacet, uSnow, uWet;
#ifdef FACE
uniform sampler2D uFace;
#endif
uniform float uFade, uBody; uniform vec2 uVeil; uniform vec3 uFlashCol; uniform float uFlashAmt;
${COLOR_OUT}
${HASH_NOISE}
${COLOR}
${SKY}
${LIGHTING}
${FOG}
${patternLib(patterns)}
void main(){
#if defined(LOCAL_PATTERN) && !defined(TRANSLUCENT)
  if (uFade < 1. && hash12(floor(gl_FragCoord.xy*.5)) >= uFade) discard;
#endif
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition-vWorld);
#ifndef FOLIAGE
  if (!gl_FrontFacing) N = -N;
#endif
  if (uFacet > .5) N = normalize(mix(N, normalize(cross(dFdx(vWorld), dFdy(vWorld))), uFacet));
  int k = int(vPattern); float gloss = fract(vPattern);
  vec3 albedo = vTint; float glow = vGlow; vec3 bump = vec3(0.);
  vec3 P = vWorld;
#ifdef LOCAL_PATTERN
  P = vLocal;
#endif
  float line = surface(k, vUv, P, N, albedo, glow, bump);
#ifdef FACE
  vec4 face = texture(uFace, vUv); albedo = face.rgb; glow += (1.-face.a)*4.; /* what is cut out of the face glows */
#endif
#ifndef LOCAL_PATTERN
  if (uSnow > 0.){ float up = smoothstep(.42, .7, N.y+(vnoise(P.xz*1.7)-.5)*.5)*uSnow*step(glow, .2); albedo = mix(albedo, vec3(.86,.91,.97), up); gloss *= 1.-up; if (line > 0.) line *= 1.-up*.85; }
  if (uWet > 0.){ float up = smoothstep(.55, .95, N.y); albedo *= 1.-(.12+.22*up)*uWet; gloss = max(gloss, uWet*(.2+.5*up*smoothstep(.35, .6, vnoise(P.xz*.7)))); }
#endif
  N = normalize(N+bump*(1.-uShade.z));
  if (line > 0.) albedo *= 1.-line*.5*uDetail;
  vec3 c = lightUp(albedo, vWorld, N, V, gloss, 1.);
  c += albedo*glow*uGlow;
  c = mix(c, uFlashCol, uFlashAmt);
  float fog; c = airAt(c, vWorld, fog);
  oColor = vec4(c, SOLID+max(0., line)*uDetail*(1.-fog));
#ifdef TRANSLUCENT
  float a = uFade*(uBody+(1.-uBody)*pow(1.-max(dot(N, V), 0.), 1.5))*smoothstep(uVeil.x, uVeil.y, vLocal.y); if (a < .03) discard; oColor = vec4(c, a);
#endif
}
`;

/** What each kind of thing can be made of. Anything else would be painted plain. */
const PLANT: PatternId[] = ['plain', 'bark', 'rock', 'thatch', 'cloth', 'leaf', 'grass', 'fur', 'scales', 'crystal', 'plaster'];
const COVER: PatternId[] = ['plain', 'leaf', 'grass'];
const BODY: PatternId[] = ['plain', 'planks', 'grain', 'bark', 'rock', 'thatch', 'cloth', 'metal', 'panel', 'glass', 'leaf', 'fur', 'scales', 'crystal', 'hair', 'flame', 'dirt'];
const VEIL: PatternId[] = ['plain', 'cloth', 'hair'];

export interface WorldMaterialOptions {
  face?: Texture;
  /** Patterns stick to the object instead of the world: needed by anything that moves. */
  local?: boolean;
  translucent?: boolean;
  double?: boolean;
  /** Leaves keep the soft normal of their crown on both sides. */
  foliage?: boolean;
  /** Too small to be outlined: grass, petals on the ground. */
  fine?: boolean;
}

export function worldMaterial(shared: WorldUniforms, options: WorldMaterialOptions = {}): ShaderMaterial {
  const defines: Record<string, string> = {};
  if (options.face) defines.FACE = '1';
  if (options.local) defines.LOCAL_PATTERN = '1';
  if (options.translucent) defines.TRANSLUCENT = '1';
  if (options.foliage) defines.FOLIAGE = '1';
  if (options.fine) defines.FINE = '1';
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    defines,
    uniforms: { ...shared, uFace: { value: options.face ?? null }, uFade: { value: 1 }, uVeil: { value: new Vector2(-2, -1) }, uBody: { value: 0.35 }, uFlashCol: { value: new Color(1, 1, 1) }, uFlashAmt: { value: 0 } },
    vertexShader: WORLD_VERTEX,
    fragmentShader: worldFragment(options.face ? ['skin'] : options.translucent ? VEIL : options.fine ? COVER : options.foliage ? PLANT : options.local ? BODY : undefined),
    side: options.double || options.foliage ? DoubleSide : FrontSide,
    transparent: Boolean(options.translucent),
    depthWrite: !options.translucent,
    ...(options.translucent ? COVERING : { blending: NoBlending }),
  });
  if (!options.translucent) material.userData.shape = { foliage: Boolean(options.foliage), fine: Boolean(options.fine), double: Boolean(options.double || options.foliage) } satisfies Shape;
  return material;
}

/** Blends over the picture and, in alpha, covers the lines of what is behind. */
const COVERING = { blending: CustomBlending, blendEquation: AddEquation, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneMinusSrcAlphaFactor } as const;

/** How the second pass draws a material. Materials without one leave no outline. */
export interface Shape { foliage: boolean; fine: boolean; double: boolean; id?: number }

/** Normals and object ids, for outlines and contact shadows. */
export function shapeMaterial(shared: WorldUniforms, shape: Shape): ShaderMaterial {
  const defines: Record<string, string> = {};
  if (shape.foliage) defines.FOLIAGE = '1';
  if (shape.fine) defines.FINE = '1';
  if (shape.id !== undefined) defines.FIXED_ID = shape.id.toFixed(1);
  return new ShaderMaterial({
    glslVersion: GLSL3, defines, uniforms: shared, blending: NoBlending, side: shape.double ? DoubleSide : FrontSide,
    vertexShader: /* glsl */ `${HASH_NOISE}${DEFORM}
      out vec3 vWorld; out vec3 vN; flat out float vPattern; flat out float vId;
      void main(){
        mat4 m = modelFull(); vec3 p0 = position, n0 = normal; pose(p0, n0); vec4 w = m*vec4(p0, 1.); vec3 n = worldNormal(m, n0); deform(w, n, m);
        vWorld = w.xyz; vN = n; vPattern = info.x; vId = floor(info.z);
#ifdef USE_INSTANCING
        vId = mod(vId+float(gl_InstanceID)*7., 797.)+1.; /* neighbours of the same kind still get an outline between them */
#endif
#ifdef FINE
        vId = 1.; /* the id of the ground: no outline around each blade */
#endif
#ifdef FIXED_ID
        vId = FIXED_ID;
#endif
        gl_Position = projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: /* glsl */ `precision highp float; precision highp int;
      in vec3 vWorld; in vec3 vN; flat in float vPattern; flat in float vId; uniform float uFacet; layout(location = 0) out vec4 o;
      ${PACK_NORMAL}
      void main(){
        vec3 N = normalize(vN); int k = int(vPattern);
#ifndef FOLIAGE
        if (!gl_FrontFacing) N = -N;
#endif
        if (uFacet > .5) N = normalize(mix(N, normalize(cross(dFdx(vWorld), dFdy(vWorld))), uFacet));
        if (k == ${PATTERNS.indexOf('skin')}) N = normalize(N+normalize(cameraPosition-vWorld)*1.2); /* no creases on faces */
#ifdef FINE
        const float LEAF = -2.;
#else
        const float LEAF = -1.;
#endif
        o = vec4(packNormal(normalize((viewMatrix*vec4(N, 0.)).xyz)), k == ${PATTERNS.indexOf('leaf')} ? LEAF : k == ${PATTERNS.indexOf('skin')} ? 1. : 0., vId/1024.);
      }`,
  });
}

export function shadowMaterial(shared: WorldUniforms): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    uniforms: shared,
    vertexShader: /* glsl */ `${HASH_NOISE}${DEFORM}
      void main(){ mat4 m = modelFull(); vec3 p0 = position, n0 = normal; pose(p0, n0); vec4 w = m*vec4(p0, 1.); deform(w, worldNormal(m, n0), m); gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `precision highp float; out vec4 o; void main(){ o = vec4(1.); }`,
    side: DoubleSide,
  });
}

/* ------------------------------------------------------------------ */
/* Sky dome                                                            */
/* ------------------------------------------------------------------ */

export function skyMaterial(shared: WorldUniforms): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    side: BackSide,
    depthWrite: false,
    depthTest: false,
    blending: NoBlending,
    uniforms: {
      ...shared,
      uClouds: { value: new Vector4(0.45, 1, 0.5, 0) }, // cover, scale, softness, kind (0 puffs, 1 streaks, 2 swirls)
      uCloudLit: { value: new Color(1, 1, 1) },
      uCloudDark: { value: new Color(0.7, 0.75, 0.85) },
      uStars: { value: 0 },
      uAurora: { value: 0 },
      uNebula: { value: 0 },
      uNebulaA: { value: new Color('#6a3fa0') },
      uNebulaB: { value: new Color('#1f8fa8') },
      uDisc: { value: new Vector4(0.035, 1, 0, 0) }, // size, brightness, moon phase shading, eclipse
      uDiscCol: { value: new Color(1, 0.95, 0.85) },
    },
    vertexShader: /* glsl */ `out vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*100., 1.); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      precision highp float; in vec3 vDir; uniform float uTime;
      uniform vec4 uClouds, uDisc; uniform vec3 uCloudLit, uCloudDark, uDiscCol, uNebulaA, uNebulaB; uniform float uStars, uAurora, uNebula;
      ${COLOR_OUT}${HASH_NOISE}${COLOR}${SKY}
      float cloudField(vec2 q, float kind){
        if (kind > 1.5){ vec2 w = q; for (int i = 0; i < 3; i++){ float a = fbm(w*.8)*5.5; w += vec2(cos(a), sin(a))*.33; } return fbm(w*1.25); }
        if (kind > .5) return fbm(q*vec2(.45, 2.6));
        return fbm(q)*.72+vnoise(q*3.1)*.2+vnoise(q*7.)*.08;
      }
      void main(){
        vec3 d = normalize(vDir); vec3 c = skyGradient(d); float line = 0.;
        if (uNebula > 0.){ vec3 q = d*2.2; float n = fbm3(q+fbm3(q*1.7)*1.4), m = fbm3(q*1.6+9.); c += (uNebulaA*pow(n, 3.)*2.6+uNebulaB*pow(m, 4.)*3.2)*uNebula; }
        if (uStars > 0.){ vec3 a = abs(d); vec2 q = a.y > a.x && a.y > a.z ? d.xz/a.y : a.x > a.z ? d.yz/a.x : d.xy/a.z; q *= 46.; vec2 id = floor(q); vec2 r = hash22(id+(a.y > a.x && a.y > a.z ? 0. : a.x > a.z ? 37. : 71.)); float s = hash12(id+3.7);
          float dd = length(fract(q)-.2-.6*r); float tw = .65+.35*sin(uTime*(1.+s*3.)+s*40.); float sz = .03+.07*pow(s, 9.); c += vec3(.9+.1*r.x,.95,1.)*(1.-smoothstep(sz, sz+.035, dd))*step(.52, s)*tw*uStars*smoothstep(-.05,.25,d.y)*1.3; }
        if (uAurora > 0. && d.y > .02){ float x = atan(d.x, -d.z)*2.2; float w = fbm(vec2(x*1.6+uTime*.05, 1.))*.32+.13; float band = 0.; for (int i = 0; i < 3; i++){ float fi = float(i); float y0 = w+fi*.11+.05*sin(x*2.+fi*2.+uTime*.2); float t = d.y-y0; float ray = .55+.45*vnoise(vec2(x*16.+fi*9., uTime*.35)); band = t > 0. ? exp(-t*(7.-fi))*ray : exp(t*60.)*ray; c += mix(vec3(.16,1.,.55), vec3(.62,.25,.95), clamp(t*3.+fi*.2,0.,1.))*band*uAurora*(.5-fi*.1); } }
        float cd = dot(d, uSunDir); float ang = acos(clamp(cd, -1., 1.)); float sz = uDisc.x;
        if (sz > 0.){ float disc = 1.-smoothstep(sz, sz*1.03+.0012, ang); vec3 body = uDiscCol*uDisc.y;
          if (uDisc.z > 0.){ vec3 sx = normalize(cross(uSunDir, vec3(0,1,0))), sy = cross(sx, uSunDir); vec2 q = vec2(dot(d, sx), dot(d, sy))/sz; body *= .82+.24*fbm(q*2.4+3.)-.14*smoothstep(.5,.62,fbm(q*1.7+8.)); }
          if (uDisc.w > 0.){ float hole = 1.-smoothstep(sz*.93, sz*.95, ang); body = mix(uDiscCol*3., vec3(0.006), hole); c += uDiscCol*exp(-max(0., ang-sz)*16.)*1.2*(.75+.25*vnoise(vec2(atan(d.y-uSunDir.y, d.x-uSunDir.x)*7., 1.))); }
          c = mix(c, body, disc); line = max(line, (1.-smoothstep(.0, .0035, abs(ang-sz)))*.8); }
        if (uClouds.x > 0. && d.y > -.03){ float k = uClouds.w; vec2 q = k > .5 && k < 1.5 ? vec2(atan(d.x, -d.z)*2.6, d.y*3.) : d.xz/(d.y+.22); q = q*uClouds.y+vec2(uTime*.012, uTime*.004);
          float n = cloudField(q, k); float th = 1.-uClouds.x; float cov = smoothstep(th, th+uClouds.z*.35+.012, n); vec3 l = normalize(vec3(uSunDir.x, .55, uSunDir.z)); float n2 = cloudField(q+l.xz*.16, k); float shade = clamp(.55+(n-n2)*3.4, 0., 1.);
          float horizon = smoothstep(-.02, .14, d.y); vec3 cc = mix(uCloudDark, uCloudLit, shade); cc = mix(mix(uSkyLow, cc, .55), cc, horizon); c = mix(c, cc, cov*mix(.5, 1., horizon)*.96);
          float e = abs(n-th-.015); line = max(line, (1.-smoothstep(.0, .012, e))*horizon*.9); }
        oColor = vec4(c, SOLID+line);
      }`,
  });
}

/* ------------------------------------------------------------------ */
/* Light made visible: particles and effects                           */
/* ------------------------------------------------------------------ */

/**
 * Sprites and planes that add or blend light. `body` sets vec4 c from vUv, vTint, vData.
 * Styles on paper draw a contour around them, except around the `faint` ones.
 */
export function glowMaterial(shared: WorldUniforms, body: string, options: { additive?: boolean; uniforms?: Record<string, IUniform>; vertex?: string; depthTest?: boolean; faint?: boolean } = {}): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    uniforms: { ...shared, uAmount: { value: 1 }, uLife: { value: 0 }, uColA: { value: new Color(1, 1, 1) }, uColB: { value: new Color(1, 1, 1) }, uPixel: { value: new Vector2(1, 1) }, ...options.uniforms },
    transparent: true,
    depthWrite: false,
    depthTest: options.depthTest ?? true,
    side: DoubleSide,
    ...COVERING,
    blendDst: options.additive === false ? OneMinusSrcAlphaFactor : OneFactor,
    ...(options.faint ? { blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor } : {}),
    vertexShader: options.vertex ?? /* glsl */ `out vec2 vUv; out vec3 vWorld; void main(){ vUv = uv; vec4 w = modelMatrix*vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `precision highp float; ${options.vertex ? '' : 'in vec2 vUv; in vec3 vWorld;'} uniform float uTime, uAmount, uLife; uniform vec3 uColA, uColB;
      ${COLOR_OUT}${HASH_NOISE}${COLOR}
      /* Antialiasing reads a little outside the shape, where powers of negative numbers wait. */
      float soft(float x, float p){ return pow(clamp(x, 0., 1.), p); }
      ${body}`,
  });
}
