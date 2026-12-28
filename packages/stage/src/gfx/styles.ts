/**
 * The sixteen art directions.
 *
 * Each one says how the world should be lit before it is drawn (`shade`), what
 * extra information it needs, and ends in a small shader that turns the scene
 * into ink, clay, stained glass… `style(uv)` returns the final display colour.
 *
 * Because scenes are data, any scene can be drawn in any style at any moment.
 */
import type { ArtId } from '@nv/core';
import type { TransitionKind } from './composer.ts';

export interface ArtStyle {
  id: ArtId;
  /** [light bands (0 = smooth), band softness, flatness 0..1, highlights] */
  shade: [number, number, number, number];
  wrap: number;
  /** Strength of the pen lines drawn by surface patterns. */
  detail: number;
  facet?: number;
  /** Lumpiness of clay, wobble of hand-cut paper. */
  boil?: number;
  /** Characters are animated at this rate, like stop motion. */
  fps?: number;
  /** Vertical resolution of the picture, for pixel art. */
  lines?: number;
  /** Contact shadow radius in metres. */
  ao?: number;
  /** [thickness, depth sensitivity, crease sensitivity, wobble] */
  edges?: [number, number, number, number];
  blur?: boolean;
  /** Radius of the painterly filter. */
  smooth?: number;
  /** Longer lenses flatten space, like prints and paper theatres. */
  lens?: number;
  /** Extra light for styles that read tone as ink. */
  exposure?: number;
  glow?: number;
  /** On paper, light is painted as pigment; how strongly. */
  pigment?: number;
  /** Strokes of rain, when they are not as thin as drops: how many times wider, and how many of them are drawn. */
  rain?: readonly [wide: number, share: number];
  transition: TransitionKind;
  paper: string;
  ink: string;
  accent?: string;
  fragment: string;
}

const PRINT = /* glsl */ `
/* Halftone dot: 1 inside the dot. */
float dots(vec2 px, float size, float angle, float value){ float s = sin(angle), c = cos(angle); vec2 q = mat2(c,-s,s,c)*px/size; vec2 f = fract(q)-.5; float r = sqrt(clamp(value,0.,1.))*.72; return 1.-smoothstep(r-.09, r+.09, length(f)); }
float hatch(vec2 px, float size, float angle, float value, float bend){ float s = sin(angle), c = cos(angle); float q = (px.x*s+px.y*c)/size+bend; float f = abs(fract(q)-.5)*2.; return 1.-smoothstep(value-.16, value+.16, f); }
`;

const define = (id: ArtId, style: Omit<ArtStyle, 'id'>): ArtStyle => ({ id, ...style });

export const STYLES: Record<ArtId, ArtStyle> = {
  /* ---------------------------------------------------------------- */
  ink: define('ink', {
    pigment: 0.9, rain: [1.5, 0.7], shade: [0, 0, 0.1, 0.15], wrap: 0.25, detail: 0.9, smooth: 7, edges: [1.7, 1, 1, 3.5], ao: 0.8, exposure: 1.2, lens: 1.25, transition: 'bleed', paper: '#f2e9d6', ink: '#17171c', accent: '#b02a22',
    fragment: /* glsl */ `
vec3 style(vec2 uv){
  vec2 px = PX(uv); float n1 = fbm(px*.0045), n2 = fbm(px*.021+9.), n3 = fbm(px*.09+3.);
  vec2 wob = (vec2(fbm(px*.018), fbm(px*.018+31.))-.5)*9.*uPx/uRes;
  bool act = isActor(uv); vec3 s = display(act ? mix(painted(uv+wob), beauty(uv+wob*.3), .65) : painted(uv+wob)); float l = pow(smoothstep(.015, .93, lum(s)), .82); float far = farness(uv+wob); bool sky = isSky(uv);
  float d = clamp(1.-l*1.04, 0., 1.); d *= mix(1., .55, far*far); if (sky) d *= .5; d *= mix(.72, 1., occlusion(uv+wob)*-1.+1.65);
  float w = 0.;
  w += smoothstep(.16, .30, d+(n1-.5)*.24)*.17; w += smoothstep(.34, .43, d+(n2-.5)*.17)*.19; w += smoothstep(.52, .60, d+(n1-.5)*.14)*.22; w += smoothstep(.70, .77, d+(n2-.5)*.1)*.26; w += smoothstep(.86, .92, d)*.22;
  float a = smoothstep(.30,.385,d+(n2-.5)*.17), rimw = a*(1.-a)*4.; w += rimw*.10*(1.-far);
  w *= .80+.34*n3; w *= mix(1., .82+.3*tooth(px), .8);
  vec4 e = texture(tEdge, uv+wob*.35); float press = smoothstep(.22, .72, fbm(px*.011+20.)); float dry = smoothstep(.36+.2*(1.-press), .6, vnoise(px*vec2(.42,.06)+press*9.));
  float stroke = max(e.r*(.55+.45*press), max(e.g*.6, e.b*.42))*mix(.6, 1., dry); stroke *= e.a*(sky ? .55 : 1.); if (act || sky) stroke = max(stroke, fine(uv)*.92);
  vec3 paper = uPaper*(.965+.05*tooth(px))-fibres(px)*.018; paper *= vignette(uv, .13);
  vec3 hsv = rgb2hsv(s); float warm = smoothstep(.062, .022, min(hsv.x, 1.-hsv.x))*smoothstep(.42, .66, hsv.y)*(1.-far);
  vec3 wash = mix(uInk, saturate3(s, .8)*.72, .20+.55*warm); vec3 c = mix(paper, paper*wash*1.05, clamp(w*(1.+warm*.25), 0., .96)); c = mix(c, paper*uAccent*1.12, warm*.6*(1.-w*.4));
  // Azurite, malachite and ochre, laid thin: by them people know each other from afar.
  float mineral = smoothstep(.14, .5, hsv.y)*(1.-warm)*(act ? 1. : .62)*(1.-.6*far); c *= mix(vec3(1.), s/max(.06, max(s.r, max(s.g, s.b)))*1.06, mineral*(.42+.34*w));
  c = mix(c, uInk*1.05, clamp(stroke*.92, 0., .95));
  float mist = smoothstep(.55, .8, fbm(vec2(uv.x*2.1+uTime*.006, uv.y*7.)+4.))*smoothstep(.15, .85, far)*(sky ? .15 : .65); c = mix(c, paper*1.01, mist);
  vec4 sp = cells(px/150.+.5, .95); float drop = 1.-smoothstep(.0, .012+.02*fract(sp.y*7.), length(sp.zw)-.006); c = mix(c, uInk*1.4, drop*step(.93, sp.y)*.75);
  return c;
}` }),

  /* ---------------------------------------------------------------- */
  watercolor: define('watercolor', {
    pigment: 0.8, rain: [2.8, 0.4], shade: [0, 0, 0.12, 0.2], wrap: 0.45, detail: 0.55, smooth: 8, edges: [1.05, 1, 0.9, 4], ao: 0.8, exposure: 1.18, transition: 'bleed', paper: '#fbf7ee', ink: '#4a4550',
    fragment: /* glsl */ `
vec3 style(vec2 uv){
  vec2 px = PX(uv); float n1 = fbm(px*.006), n2 = fbm(px*.03+5.), g = tooth(px*1.3);
  vec2 wob = (vec2(fbm(px*.012), fbm(px*.012+17.))-.5)*16.*uPx/uRes+(vec2(vnoise(px*.09), vnoise(px*.09+8.))-.5)*3.*uPx/uRes;
  vec3 s = display(painted(uv+wob)); vec2 t = vec2(3.2)*uPx/uRes; vec3 a = display(painted(uv+wob+vec2(t.x,0.))), b = display(painted(uv+wob-vec2(t.x,0.))), c1 = display(painted(uv+wob+vec2(0.,t.y))), d1 = display(painted(uv+wob-vec2(0.,t.y)));
  float grad = clamp((length(a-b)+length(c1-d1))*1.5, 0., 1.);
  s = saturate3(s, 1.32); s = mix(s, vec3(1.), .07);
  float dens = .86+.62*(n1-.5)+.34*(n2-.5)+.24*(g-.5); dens += grad*.42; dens *= mix(1., 1.16, 1.-occlusion(uv+wob));
  float gap = texture(tEdge, uv+wob*.6).r; dens *= 1.-gap*.5*smoothstep(.45,.7,fbm(px*.02+30.));
  vec3 pig = pow(max(s, vec3(.015)), vec3(max(.05, dens*1.08))); vec3 paper = uPaper*(.975+.035*g);
  float bloom = smoothstep(.60,.64,fbm(px*.0052+44.))*(isActor(uv) ? .3 : 1.); float ring = bloom*(1.-bloom)*4.; pig = mix(pig, mix(pig, vec3(1.), .13), bloom*.7); pig *= 1.-ring*.07;
  vec3 c = paper*pig;
  vec4 e = texture(tEdge, uv+wob*.25); float pencil = max(e.r*.8, max(e.g*.5, e.b*.4))*e.a*smoothstep(.25,.6,vnoise(px*vec2(.8,.7))+.25*fbm(px*.02)); if (isActor(uv)) pencil = max(pencil, fine(uv)*.9); c = mix(c, c*uInk*1.1, pencil*.58);
  vec2 q = abs(uv-.5)*2.; float edge = max(pow(q.x, 5.), pow(q.y, 4.)); float torn = edge+(fbm(px*.007+3.)-.5)*.52+(fbm(px*.035)-.5)*.16; float m = smoothstep(.80, .69, torn); float wet = m*(1.-m)*4.; c = mix(paper, c*(1.-wet*.16), m);
  vec4 sp = cells(px/210., .95); c = mix(c, c*mix(uPal[int(sp.y*4.99)], vec3(1.), .35), (1.-smoothstep(.0,.02,length(sp.zw)-.016*fract(sp.y*9.)))*step(.8, sp.y)*.5);
  return c;
}` }),

  /* ---------------------------------------------------------------- */
  engraving: define('engraving', {
    pigment: 0.8, shade: [0, 0, 0, 0.45], wrap: 0.05, detail: 0.9, ao: 1.1, edges: [1.35, 1, 1, 1.4], exposure: 1.25, transition: 'burn', paper: '#ece0c6', ink: '#1a1512',
    fragment: PRINT + /* glsl */ `
vec3 style(vec2 uv){
  vec2 px = PX(uv); vec3 b = display(beauty(uv)); float l = lum(b)*mix(.55, 1., occlusion(uv)); vec4 info = texture(tInfo, uv); vec3 n = unpackNormal(info.rg); bool sky = isSky(uv); float far = farness(uv);
  l = clamp((l-.06)*1.12, 0., 1.); l = mix(l, l*.55+.45, far*.7); float id = hash11(floor(info.a*1024.+.5)*1.7);
  float wave = (vnoise(px*.013)-.5)*1.6; float bend = sky ? wave*1.3+fbm(px*.004)*5. : wave*.5+(n.x*1.7-n.y*2.4)*1.6; float ang = sky ? 0. : .35+floor(id*4.)*.62; float d = 1.-l;
  float ink = 0.;
  ink = max(ink, hatch(px, 4.6, ang, smoothstep(.10, .92, d)*.92, bend));
  ink = max(ink, hatch(px, 4.6, ang+1.15, smoothstep(.42, 1., d)*.86, bend*.8)*step(.42, d));
  ink = max(ink, hatch(px, 4.0, ang+2.2, smoothstep(.66, 1., d)*.95, bend*.6)*step(.66, d));
  ink = max(ink, smoothstep(.86, .97, d));
  if (sky) ink *= .82; ink *= smoothstep(.03, .13, d);
  vec4 e = texture(tEdge, uv); float line = max(e.r, max(e.g*.8, e.b*.85))*mix(.25, 1., e.a); ink = max(ink, line); ink *= .86+.2*vnoise(px*.9);
  vec3 paper = uPaper*(.95+.07*tooth(px)); paper = mix(paper, paper*vec3(.86,.74,.55), smoothstep(.55,.8,fbm(px*.0026+7.))*.35+.3*smoothstep(.5,1.,length((uv-.5)*1.5)));
  vec3 tint = mix(vec3(1.), saturate3(b, .9)*1.05+.18, .30); vec3 c = mix(paper*tint, uInk, clamp(ink, 0., 1.)*.95);
  return c;
}` }),

  /* ---------------------------------------------------------------- */
  anime: define('anime', {
    shade: [2, 0.035, 0, 1], wrap: 0.12, detail: 0.6, ao: 0.7, edges: [1.15, 1, 0.85, 0], blur: true, glow: 1.2, transition: 'dissolve', paper: '#ffffff', ink: '#2a2038',
    fragment: /* glsl */ `
vec3 style(vec2 uv){
  vec3 c = beauty(uv); float ao = occlusion(uv); c *= mix(vec3(.60,.62,.86), vec3(1.), smoothstep(.35,.8,ao));
  vec4 e = texture(tEdge, uv); vec3 dark = c*vec3(.22,.16,.27)+vec3(.006,.003,.012); float line = max(e.r*.95, max(e.g*.62, e.b*.5))*mix(.12,1.,e.a); c = mix(c, dark, line);
  vec3 b1 = texture(tBlur2, uv).rgb, b2 = texture(tBlur4, uv).rgb; vec3 hot = max(vec3(0.), b1-.72)*.55+max(vec3(0.), b2-.5)*.5; c += hot;
  c = mix(c, c*.55+b2*.62, .20);
  vec2 q = (uv-uSun.xy)*vec2(aspect(),1.); float on = uSun.z; float ray = 0.; for (int i = 0; i < 10; i++){ vec2 s = mix(uv, uSun.xy, float(i)/10.*.62); ray += isSky(clamp(s, 0., 1.)) ? 1. : 0.; } c += uSkyLow*(ray/10.)*exp(-length(q)*1.25)*.38*on;
  vec3 d = display(c); d = saturate3(d, 1.22); d = mix(d, smoothstep(vec3(0.), vec3(1.), d), .38);
  d = mix(d, overlay(d, mix(vec3(.42,.44,.62), vec3(.62,.56,.52), uv.y)), .35); d *= mix(vec3(1.), vec3(.86,.84,.95), 1.-vignette(uv, .42));
  return d;
}` }),

  /* ---------------------------------------------------------------- */
  papercut: define('papercut', {
    pigment: 0.6, shade: [1, 0.25, 0.86, 0], wrap: 0.3, detail: 0.32, facet: 0.7, ao: 1.5, edges: [1.4, 1, 0.4, 0], blur: true, fps: 12, lens: 1.7, exposure: 1.05, transition: 'page', paper: '#f6efe0', ink: '#3c3432',
    fragment: /* glsl */ `
vec3 style(vec2 uv){
  vec2 px = PX(uv); float d0 = linDepth(uv); vec4 i0 = texture(tInfo, uv); bool sky = isSky(uv);
  /* sheets above this one cast a soft shadow down and to the right */
  float sh = 0.; for (int i = 1; i <= 9; i++){ float k = float(i); vec2 off = vec2(-1.25, 1.55)*k*2.1*uPx/uRes; float d = linDepth(uv+off); float over = smoothstep(.12, .7, d0-d)*(1.-smoothstep(14., 40., d0-d)*.55); sh += over*(1.-k/10.5); } sh = clamp(sh/3.7, 0., 1.);
  float far = farness(uv); vec3 c = display(beauty(uv)); if (sky){ float bands = 7.; float y = uv.y+.035*sin(uv.x*7.+2.)+.02*sin(uv.x*15.); float b = floor(y*bands)/bands; float f = fract(y*bands); c = display(texture(tColor, vec2(.5, clamp(b+.05, .02, .98))).rgb); sh = max(sh, (1.-smoothstep(.0,.16,1.-f))*.5); }
  c = saturate3(c, 1.18); c = mix(c, vec3(1.), .05);
  float idh = hash11(floor(i0.a*1024.+.5)*3.1); float grain = tooth(px*.8+idh*300.); float fib = fibres(px*1.2+idh*90.); c *= .93+.11*grain+idh*.05; c += fib*.05;
  vec2 t = vec2(1.5)*uPx/uRes; float hi = smoothstep(.0006,.001, abs(idAt(uv+vec2(t.x,-t.y))-i0.a))*step(d0, linDepth(uv+vec2(t.x,-t.y))+.02); float lo = smoothstep(.0006,.001, abs(idAt(uv+vec2(-t.x,t.y))-i0.a))*step(d0, linDepth(uv+vec2(-t.x,t.y))+.02);
  if (!sky){ c = mix(c, c*.5+.55, lo*.62); c = mix(c, c*.62, hi*.5); }
  c *= mix(vec3(1.), vec3(.50,.46,.60), sh*.86); c *= mix(vec3(.62,.58,.70), vec3(1.), smoothstep(.25,.95,occlusion(uv)));
  c *= mix(vec3(1.), vec3(.80,.76,.84), 1.-vignette(uv, .5));
  return c;
}` }),

  /* ---------------------------------------------------------------- */
  clay: define('clay', {
    shade: [0, 0, 0, 0.55], wrap: 0.5, detail: 0.18, boil: 0.055, fps: 12, ao: 1.3, blur: true, lens: 1.35, transition: 'iris', paper: '#efe6da', ink: '#3a2f2a',
    fragment: /* glsl */ `
vec3 style(vec2 uv){
  vec2 px = PX(uv); float d = linDepth(uv); vec4 info = texture(tInfo, uv); vec3 n = unpackNormal(info.rg); bool sky = isSky(uv);
  float coc = clamp(abs(d-uFocus)/(uFocus*1.6+7.)-.12, 0., .9); if (sky) coc = .9; coc *= 1.-smoothstep(.1, .45, covered(uv));
  vec3 c = beauty(uv); vec3 b1 = texture(tBlur1, uv).rgb*uExposure, b2 = texture(tBlur2, uv).rgb*uExposure, b3 = texture(tBlur3, uv).rgb*uExposure;
  if (!sky){ vec3 P = viewPos(uv); vec2 s = px*.06/max(1., d*.12); float k = vnoise(s*2.3+hash11(info.a*99.)*50.)+.5*vnoise(s*7.); float kx = vnoise((s+vec2(.12,0.))*2.3+hash11(info.a*99.)*50.)+.5*vnoise((s+vec2(.12,0.))*7.); float ky = vnoise((s+vec2(0.,.12))*2.3+hash11(info.a*99.)*50.)+.5*vnoise((s+vec2(0.,.12))*7.);
    vec2 g = vec2(kx-k, ky-k); float whorl = sin((length(fract(s*.35)-.5)*52.)+k*3.)*.5+.5; c *= 1.+dot(g, normalize(vec2(-.5,.85)))*1.05*(1.-coc); c *= .985+.03*whorl*(1.-coc);
    c += pow(max(0., dot(normalize(n+vec3(g*1.4,0.)), normalize(vec3(-.4,.75,.6)))), 22.)*.12*(1.-coc)*mix(.16, 1., smoothstep(.01,.2,dot(c, vec3(.3,.59,.11)))); }
  float ao = occlusion(uv); c *= mix(vec3(.42,.32,.34), vec3(1.), smoothstep(.1,.95,ao));
  c = mix(c, b1, smoothstep(0.,.35,coc)); c = mix(c, b2, smoothstep(.3,.7,coc)); c = mix(c, b3, smoothstep(.65,1.,coc)*.7);
  vec3 o1 = display(c*1.05); o1 = saturate3(o1, 1.14); o1 = mix(o1, smoothstep(vec3(0.),vec3(1.),o1), .25); o1 *= mix(vec3(1.), vec3(.74,.68,.72), 1.-vignette(uv, .75)); o1 += (hash12(px+uStep*7.)-.5)*.018;
  return o1;
}` }),

  /* ---------------------------------------------------------------- */
  pixel: define('pixel', {
    shade: [3, 0.02, 0, 0.8], wrap: 0.1, detail: 0.7, lines: 236, fps: 10, ao: 0.8, edges: [1, 1, 0.55, 0], transition: 'blocks', paper: '#1b1a2b', ink: '#16142a',
    fragment: /* glsl */ `
float bayer(vec2 p){ ivec2 i = ivec2(mod(p, 4.)); int m[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return (float(m[i.x+i.y*4])+.5)/16.-.5; }
vec3 style(vec2 uv){
  vec2 cell = floor(uv*uRes); vec2 c0 = (cell+.5)/uRes; vec3 c = beauty(c0); c *= mix(vec3(.55,.5,.75), vec3(1.), smoothstep(.3,.85,occlusion(c0)));
  float i0 = idAt(c0); float d0 = linDepth(c0); float line = 0.; vec2 t = 1./uRes;
  vec2 dirs[4] = vec2[4](vec2(t.x,0.), vec2(-t.x,0.), vec2(0.,t.y), vec2(0.,-t.y)); for (int i = 0; i < 4; i++){ float q = idAt(c0+dirs[i]); float d = linDepth(c0+dirs[i]); if (abs(q-i0) > .0006 && d0 < d-.12) line = 1.; }
  vec3 s = display(c); s = saturate3(s, 1.32); float far = farness(c0);
  if (line > .5 && i0 > .0005) s = mix(s, s*vec3(.34,.27,.48), 1.-far*.85);
  float b = bayer(cell); vec3 h = rgb2hsv(clamp(s+b*.075, 0., 1.)); h.x = floor(h.x*22.+.5)/22.; h.y = floor(h.y*5.+.5)/5.; h.z = floor(h.z*9.+.5)/9.; s = hsv2rgb(h);
  s = mix(s, s*mix(vec3(.80,.86,1.25), vec3(1.12,1.04,.88), smoothstep(.15,.75,h.z)), .5);
  return s;
}` }),

  /* ---------------------------------------------------------------- */
  noir: define('noir', {
    shade: [0, 0, 0, 1], wrap: 0, detail: 0.8, ao: 1.4, blur: true, exposure: 1.05, transition: 'dissolve', paper: '#e9e7e2', ink: '#0b0b0d', accent: '#c21f28',
    fragment: /* glsl */ `
vec3 style(vec2 uv){
  vec2 px = PX(uv); vec3 c = beauty(uv); c *= mix(.22, 1., smoothstep(.1,.95,occlusion(uv))); vec3 halo = texture(tBlur3, uv).rgb*uExposure;
  float l = dot(c, vec3(.42,.42,.16)); float h = dot(halo, vec3(.4,.4,.2));
  // At night there would be nothing left but the windows: what little light there is counts for more.
  l *= 1.+1.9*(1.-smoothstep(.02,.3,h)); l = l*1.05+max(0., h-.32)*.55; l = l/(l*.72+.42); l = pow(clamp(l,0.,1.), 1.18); l = mix(l, smoothstep(.02,.93,l), .85);
  float far = farness(uv); l = mix(l, l*.72+.10, far*.55);
  float v = vignette(uv, 1.); l *= mix(.18, 1., v);
  float grain = hash12(px+fract(uTime*7.31)*311.)+hash12(px*.5+fract(uTime*3.7)*171.); l += (grain-1.)*.055*(1.-abs(l-.45));
  vec3 g = vec3(l)*mix(vec3(.93,.97,1.06), vec3(1.05,1.01,.94), l);
  vec3 s = display(c); vec3 hsv = rgb2hsv(s); float red = smoothstep(.055,.02,min(hsv.x,1.-hsv.x))*smoothstep(.6,.78,hsv.y)*smoothstep(.08,.25,hsv.z); g = mix(g, uAccent*(.35+l*1.3), red*.85);
  float scratch = step(.9985, hash12(vec2(floor(px.x*.5), floor(uTime*9.))))*vnoise(vec2(px.y*.01, uTime)); g += scratch*.12;
  return g;
}` }),

  /* ---------------------------------------------------------------- */
  pop: define('pop', {
    pigment: 0.75, shade: [2, 0.02, 0.1, 1], wrap: 0.08, detail: 0.95, ao: 0.8, edges: [2.6, 1, 1, 0.6], transition: 'page', paper: '#f8f0dc', ink: '#15131a',
    fragment: PRINT + /* glsl */ `
vec3 style(vec2 uv){
  vec2 px = PX(uv); vec2 mis = vec2(1.6,-1.2)*uPx/uRes; vec3 s = display(beauty(uv)); vec3 s2 = display(beauty(uv+mis)); vec3 s3 = display(beauty(uv-mis)); s = vec3(s2.r, s.g, s3.b);
  s = saturate3(s, 1.5); s = mix(s, smoothstep(vec3(0.), vec3(1.), s), .5); vec3 cmy = 1.-s; float k = min(cmy.r, min(cmy.g, cmy.b))*.55; cmy = clamp((cmy-k)/(1.-k*.8), 0., 1.);
  vec3 q = floor(cmy*3.+.5)/3.; vec3 fr = cmy; float size = 6.4;
  float cy = mix(dots(px, size, .26, fr.r), smoothstep(.3,.75,fr.r), .5), mg = mix(dots(px, size, 1.31, fr.g), smoothstep(.3,.75,fr.g), .5), ye = mix(dots(px, size, .0, fr.b), smoothstep(.25,.7,fr.b), .6);
  vec3 paper = uPaper*(.97+.04*tooth(px)); vec3 c = paper; c *= mix(vec3(1.), vec3(.04,.62,.86), cy*.94); c *= mix(vec3(1.), vec3(.93,.16,.42), mg*.94); c *= mix(vec3(1.), vec3(1.,.86,.10), ye*.94);
  float d = 1.-lum(display(beauty(uv)))*mix(.7,1.,occlusion(uv)); c *= 1.-dots(px, size*.9, .785, smoothstep(.55,1.,d)*.9)*.82;
  vec4 e = texture(tEdge, uv); float line = max(smoothstep(.2,.6,e.r), max(smoothstep(.35,.7,e.g)*.9, smoothstep(.3,.8,e.b)*.8))*mix(.35,1.,e.a); c = mix(c, uInk, line);
  c *= .97+.05*vnoise(px*.35);
  return c;
}` }),

  /* ---------------------------------------------------------------- */
  stained: define('stained', {
    shade: [2, 0.1, 0.45, 0.4], wrap: 0.3, detail: 0.2, edges: [2.9, 1, 0.55, 0], blur: true, ao: 0.8, exposure: 1.15, lens: 1.4, transition: 'dissolve', paper: '#f6e7c0', ink: '#0c0b10',
    fragment: /* glsl */ `
vec3 style(vec2 uv){
  vec2 px = PX(uv); float id0 = idAt(uv); bool act = isActor(uv), skin = isSkin(uv); float d0 = linDepth(uv);
  /* A face or a hand is a single pane with its features painted on, as in churches. */
  float size = id0 < .0005 ? 96. : act ? 44. : mix(62., 40., smoothstep(6., 30., d0)); vec2 q = px/size+hash11(floor(id0*1024.+.5))*37.; vec4 c = cells(q, .92); vec2 at = uv+(c.zw*size)*uPx/uRes; if (skin) c.xy = vec2(1., .5);
  vec2 use = !skin && abs(idAt(at)-id0) < .0006 ? at : uv; float veil = smoothstep(.12, .45, covered(uv)); vec3 s = mix(beauty(use), beauty(uv), veil); vec3 col = display(s); vec3 h = rgb2hsv(col); h.y = skin ? min(1., h.y*1.12+.03) : pow(clamp(h.y*1.55+.10,0.,1.), .8); h.z = clamp(h.z*1.12+.13+(c.y-.5)*.24, 0., 1.); h.x = fract(h.x+(c.y-.5)*.035); col = hsv2rgb(h);
  float seed = vnoise(px*.03+c.y*90.)*.6+vnoise(px*.09)*.3+vnoise(px*.32)*.1; col *= .68+.68*seed; float bub = smoothstep(.93,.97,vnoise(px*.24+c.y*40.)); col += bub*.10;
  vec2 g = (uv-vec2(uSun.x, max(uSun.y,.55)))*vec2(aspect(),1.); float light = mix(.72, 1.35, exp(-dot(g,g)*1.5)); col *= light; col = pow(max(col, 0.), vec3(1.12));
  float lead = 1.-smoothstep(.035, .062, c.x*size/44.*.8); vec4 e = texture(tEdge, uv); float thick = smoothstep(.15,.55, e.r)*mix(.7,1.,e.a); float l = max(lead*.93*(1.-veil*.75), max(max(thick, e.g*.7), smoothstep(.08,.3,hem(uv))*.8)); vec3 metal = uInk+.10*vnoise(px*.6)*vec3(.9,.95,1.1); 
  float glow = lum(texture(tBlur3, uv).rgb); vec3 o1 = mix(col, metal, l); o1 += col*max(0., glow-.35)*.24*(1.-l);
  /* pointed arch */
  vec2 a = (uv-.5)*vec2(aspect(),1.); float half0 = min(aspect()*.5-.018, .86); float y = a.y; float spring = .12; float R = half0*1.28; float w0 = y < spring ? half0 : sqrt(max(0., R*R-(y-spring)*(y-spring)))-(R-half0); float inA = min(w0-abs(a.x), y+.482); float stone = 1.-smoothstep(-.001, .002, inA); float bar = (1.-smoothstep(.006, .008, abs(inA-.006)));
  vec3 wall = vec3(.055,.052,.062)*(.7+.6*fbm(px*.02))*(.8+.35*smoothstep(.0,-.12,inA)); wall += col*.10*exp(inA*26.); o1 = mix(o1, metal*.8, bar); o1 = mix(o1, wall, stone);
  return o1;
}` }),

  /* ---------------------------------------------------------------- */
  neon: define('neon', {
    shade: [0, 0, 0.1, 1], wrap: 0, detail: 1, edges: [1.25, 1, 0.8, 0], blur: true, ao: 0.8, glow: 1.7, transition: 'glitch', paper: '#0a0716', ink: '#05030d',
    fragment: /* glsl */ `
vec3 hueOf(float id){ float h = hash11(floor(id*1024.+.5)*1.31); return h < .36 ? vec3(1.,.13,.62) : h < .70 ? vec3(.08,.86,1.) : h < .88 ? vec3(.52,.26,1.) : vec3(1.,.62,.14); }
vec3 style(vec2 uv){
  vec2 px = PX(uv); vec2 ca = (uv-.5)*.0042; vec3 b = vec3(beauty(uv+ca).r, beauty(uv).g, beauty(uv-ca).b); b *= mix(.45,1.,occlusion(uv)); float l = lum(b); float id = idAt(uv); bool sky = isSky(uv); float far = farness(uv);
  vec3 duo = mix(vec3(.012,.006,.045), vec3(.10,.05,.26), smoothstep(0.,.30,l)); duo = mix(duo, vec3(.42,.10,.44), smoothstep(.22,.75,l)); duo = mix(duo, vec3(.55,.85,1.), smoothstep(.8,1.6,l)); vec3 c = mix(duo, b*.55, .42); if (sky) c = mix(vec3(.02,.008,.06), vec3(.34,.05,.36), pow(1.-clamp(uv.y*1.1-.12,0.,1.), 2.2))+b*.12;
  vec4 e = texture(tEdge, uv); vec3 hue = isActor(uv) ? mix(vec3(.45,.95,1.), hueOf(id), .35) : hueOf(id); float ed = max(e.r, max(e.g*.65, e.b*.55)); c += hue*ed*(1.25-.75*far)*mix(.25,1.,e.a);
  float k = covered(uv); if (k > .01){ vec3 own = saturate3(b/max(max(b.r, max(b.g, b.b)), .001), 1.6); c += max(own, 0.)*(smoothstep(.05,.3,hem(uv))*1.1+k*.22); }
  vec3 halo = vec3(0.); for (int i = 0; i < 12; i++){ float a = float(i)*.5236; for (int r = 1; r <= 2; r++){ vec2 q = uv+vec2(cos(a), sin(a))*float(r)*5.5*uPx/uRes; float k = texture(tEdge, q).r*texture(tEdge, q).a; halo += (isActor(q) ? vec3(.4,.9,1.) : hueOf(idAt(q)))*k/float(r); } } c += halo*.034*(1.-far*.5);
  vec3 b2 = texture(tBlur2, uv).rgb, b3 = texture(tBlur4, uv).rgb; c += max(vec3(0.), b2-.55)*.6+max(vec3(0.), b3-.35)*.45;
  float scan = .90+.10*sin(uv.y*uRes.y/uPx*1.55); vec3 d = 1.-exp(-c*1.55); d = pow(d, vec3(.86)); d *= scan; d *= mix(.42,1.,vignette(uv,1.)); d += (hash12(px+fract(uTime)*91.)-.5)*.03;
  return d;
}` }),

  /* ---------------------------------------------------------------- */
  oil: define('oil', {
    pigment: 0.35, rain: [2.6, 0.26], shade: [0, 0, 0, 0.6], wrap: 0.12, detail: 0.5, smooth: 9, ao: 1.2, blur: true, transition: 'dissolve', paper: '#d8c49a', ink: '#1d130c',
    fragment: /* glsl */ `
/* Hairs of the brush: noise smeared along the stroke. */
float bristle(vec2 px, vec2 dir){ float s = 0.; for (int i = -4; i <= 4; i++) s += vnoise((px+dir*float(i)*3.4)*.36); return clamp((s/9.-.5)*2.3+.5, 0., 1.); }
vec3 style(vec2 uv){
  vec2 px = PX(uv); vec3 g = texture(tTensor, uv).rgb; float ds = sqrt(max(0.,(g.x-g.y)*(g.x-g.y)+4.*g.z*g.z)); float l1 = .5*(g.x+g.y+ds); vec2 dir = vec2(l1-g.x, -g.z); float turn = fbm(px*.0035)*6.283; vec2 free = vec2(cos(turn), sin(turn)*.5); float str = smoothstep(.00002,.0009,l1); dir = normalize(mix(normalize(free), dot(dir,dir) > 1e-10 ? normalize(dir) : free, str)+1e-5);
  float h0 = bristle(px, dir), hx = bristle(px+vec2(1.4,0.), dir), hy = bristle(px+vec2(0.,1.4), dir);
  vec2 push1 = dir*(h0-.5)*11.*uPx/uRes+(vec2(vnoise(px*.05), vnoise(px*.05+5.))-.5)*5.*uPx/uRes; vec3 c = painted(uv+push1); c *= mix(vec3(.38,.28,.26), vec3(1.), smoothstep(.0,.95,occlusion(uv)));
  vec3 halo = texture(tBlur4, uv).rgb*uExposure; c = mix(c, c*.72+halo*.36, .4);
  vec3 s = display(c); s = saturate3(s, 1.16); s = mix(s, smoothstep(vec3(0.), vec3(1.), s), .45); s = pow(s, vec3(1.06,1.10,1.20)); s = s*mix(vec3(1.06,.98,.84), vec3(1.), .4)+vec3(.022,.012,.002);
  float relief = (h0-hx)*.9+(hy-h0)*1.1; s *= 1.+relief*.62; s += max(0., relief-.10)*.24; float weave = sin(px.x*1.25)*sin(px.y*1.25); s *= 1.+weave*.022*(1.-h0);
  float crack = penless(px); s *= 1.-crack*.16; s *= mix(vec3(1.), vec3(.40,.31,.25), 1.-vignette(uv, .98));
  return s;
}`.replace('vec3 style(', 'float penless(vec2 px){ vec4 c = cells(px/34.+fbm(px*.02)*1.3, .95); return (1.-smoothstep(.0,.022,c.x))*smoothstep(.52,.7,fbm(px*.004+60.)); }\nvec3 style(') }),

  /* ---------------------------------------------------------------- */
  ukiyoe: define('ukiyoe', {
    pigment: 1, shade: [1, 0.06, 0.72, 0], wrap: 0.2, detail: 0.85, edges: [1.75, 1, 0.75, 1.6], ao: 0.7, lens: 1.9, exposure: 1.1, transition: 'page', paper: '#eadcbc', ink: '#1b2233',
    fragment: /* glsl */ `
vec3 nearestInk(vec3 c){ vec3 p[11] = vec3[11](vec3(.918,.863,.737), vec3(.965,.930,.840), vec3(.114,.220,.369), vec3(.290,.447,.557), vec3(.580,.690,.690), vec3(.737,.255,.180), vec3(.878,.561,.400), vec3(.431,.510,.361), vec3(.231,.318,.251), vec3(.804,.647,.337), vec3(.212,.196,.220)); vec3 best = p[0], second = p[0]; float bd = 9., sd = 9.; float cl = lum(c);
  for (int i = 0; i < 11; i++){ vec3 v = p[i]-c; float dl = lum(p[i])-cl; float d = dot(v,v)+dl*dl*1.4; if (d < bd){ sd = bd; second = best; bd = d; best = p[i]; } else if (d < sd){ sd = d; second = p[i]; } } return mix(best, second, .22*smoothstep(.55,1.,sqrt(bd/max(sd,1e-4)))); }
vec3 style(vec2 uv){
  vec2 px = PX(uv); bool sky = isSky(uv); vec3 b = display(beauty(uv)); b = saturate3(b, 1.12); float far = farness(uv); vec3 c;
  if (sky){ float y = uv.y; vec3 top = uNight > .5 ? vec3(.075,.12,.24) : vec3(.16,.32,.50); vec3 low = uNight > .5 ? vec3(.29,.40,.52) : mix(vec3(.93,.80,.62), nearestInk(display(uSkyLow)), .35); c = mix(low, vec3(.92,.865,.745), uNight > .5 ? .0 : .55); c = mix(c, top, smoothstep(.70,1.02,y)*.95); c = mix(c, low, (1.-smoothstep(.28,.62,y))*.8); float cl = lum(b)-lum(display(mix(uSkyLow,uSkyTop,smoothstep(.2,.9,y)))); c = mix(c, vec3(.955,.925,.85), smoothstep(.02,.10,cl)*.75); if (lum(b) > .93 && uNight > .5) c = vec3(.96,.93,.82); }
  else { c = nearestInk(b); vec3 soft = mix(c, b, .22); c = mix(soft, nearestInk(display(uSkyLow)), smoothstep(.25,1.,far)*.72); }
  float grain = vnoise(vec2(px.x*.018+fbm(px*vec2(.004,.02))*3., px.y*.55)); float ring = vnoise(vec2(px.x*.006, px.y*.16)+fbm(px*.003)*4.); c *= .945+.075*grain+.04*ring; c = mix(c, uPaper, smoothstep(.80,.93,tooth(px*1.4))*.35);
  c *= mix(vec3(.80,.80,.86), vec3(1.), smoothstep(.3,.8,occlusion(uv)));
  vec4 e = texture(tEdge, uv); float press = .72+.28*fbm(px*.02); float line = max(smoothstep(.2,.65,e.r), max(smoothstep(.4,.8,e.g)*.75, smoothstep(.35,.9,e.b)*.7))*press*mix(.18,1.,e.a); c = mix(c, uInk, line*.93);
  c *= mix(vec3(1.), vec3(.90,.85,.76), 1.-vignette(uv, .55));
  return c;
}` }),

  /* ---------------------------------------------------------------- */
  shadow: define('shadow', {
    shade: [0, 0, 1, 0], wrap: 0, detail: 1, edges: [1.0, 1, 0.8, 0], blur: true, fps: 14, lens: 1.6, transition: 'iris', paper: '#ffd58a', ink: '#120a0a',
    fragment: /* glsl */ `
vec3 style(vec2 uv){
  vec2 px = PX(uv); float d = linDepth(uv); bool sky = isSky(uv); bool act = isActor(uv); float fl = .94+.06*vnoise(vec2(uTime*3.1, 1.));
  vec3 warm = display(uSkyLow), mid = display(uSkyMid), top = display(uSkyTop); warm = saturate3(mix(warm, uPaper, .45), 1.35); mid = saturate3(mix(mid, uPaper*vec3(.98,.66,.42), .5), 1.4); top = saturate3(top, 1.3)*.62;
  vec2 q = (uv-vec2(.5,.44))*vec2(aspect(),1.); float r = length(q); vec3 screen = mix(warm*1.12, mid, smoothstep(.05,.60,r)); screen = mix(screen, top, smoothstep(.42,1.12,r)); screen *= fl;
  screen *= .93+.09*tooth(px*.9)+.05*(vnoise(vec2(px.x*.9, px.y*.02))+vnoise(vec2(px.x*.02, px.y*.9))-1.);
  float disc = lum(texture(tColor, uv).rgb); if (sky) screen += max(0., disc-1.05)*vec3(.55,.42,.25);
  float depth01 = act ? 0. : clamp((d-7.)/62., 0., 1.); float layer = floor(depth01*6.+.35)/6.; bool ground = !sky && !act && (abs(idAt(uv)*1024.-1.) < .6 || unpackNormal(texture(tInfo, uv).rg).y > .86); if (!ground && !act && !sky) layer = clamp((d-5.)/40., 0., 1.), layer = floor(layer*6.+.35)/6.; vec3 dark = mix(uInk, mix(top*.55, mid*.72, .5), pow(layer, .8)*.9);
  vec3 c = sky ? screen : ground ? mix(dark, screen, clamp(.34+.4*smoothstep(4., 26., d), 0., .8)) : mix(dark, screen, layer*layer*.72);
  if (!sky){ vec4 e = texture(tEdge, uv); float cut = max(e.b*1.0, e.g*.75); float inner = max(cut, smoothstep(.3,.7,e.r)*.55); vec3 b = beauty(uv); vec3 gel = saturate3(display(b*1.5), 1.7); float bright = smoothstep(.55,1.2,lum(b)); c = mix(c, ground ? dark*1.5 : screen*mix(vec3(1.), gel, .65)*1.08, inner*(act ? .92 : ground ? .5 : .55)*(1.-layer)); c = mix(c, gel*1.1, bright*(ground ? 0. : .9)*(1.-layer)); if (act){ c = mix(c, gel*.62, .42); } }
  c = mix(c, max(c, saturate3(display(beauty(uv)*1.7), 1.2)), smoothstep(.08,.6,covered(uv))*(act ? .3 : .8));
  float soft = 0.; for (int i = 0; i < 8; i++){ float a = float(i)*.785; vec2 o1 = vec2(cos(a),sin(a))*7.*uPx/uRes; soft += isSky(uv+o1) ? 0. : 1.; } if (sky) c *= 1.-soft/8.*.24;
  c *= mix(vec3(1.), vec3(.20,.10,.10), 1.-vignette(uv, 1.));
  return c;
}` }),

  /* ---------------------------------------------------------------- */
  pencil: define('pencil', {
    pigment: 0.95, rain: [2.4, 0.5], shade: [0, 0, 0.1, 0.3], wrap: 0.25, detail: 0.8, ao: 0.9, edges: [1.05, 1, 1, 2.4], fps: 8, exposure: 1.12, transition: 'dissolve', paper: '#f7f3ea', ink: '#39343a',
    fragment: PRINT + /* glsl */ `
float stroke(vec2 px, float ang, float amount, float seed){ float s = sin(ang), c = cos(ang); vec2 q = mat2(c,-s,s,c)*px; float lane = q.x/3.1+(vnoise(q*vec2(.05,.012)+seed)-.5)*2.4; float id = floor(lane); float f = abs(fract(lane)-.5)*2.; float broken = vnoise(vec2(id*7.3+seed, q.y*.021)); float grain = vnoise(px*.95+seed)*.55+vnoise(px*.43)*.45; float w = amount*(.65+.7*broken); return smoothstep(1.-w-.22, 1.-w+.22, 1.-f*.72)*smoothstep(.95-amount*.95, 1.12-amount*.7, grain+.18); }
vec3 style(vec2 uv){
  vec2 px = PX(uv); float boil = floor(uStep*4.); vec2 wob = (vec2(vnoise(px*.02+boil*5.), vnoise(px*.02+9.+boil*3.))-.5)*3.6*uPx/uRes; vec4 info = texture(tInfo, uv+wob); float idh = hash11(floor(info.a*1024.+.5)*2.3); bool sky = isSky(uv+wob);
  vec3 s = display(beauty(uv+wob)); float l = lum(s)*mix(.62,1.,occlusion(uv+wob)); float d = 1.-l; float far = farness(uv+wob); vec3 hue = saturate3(s, 1.75); hue = hue/max(.25, max(hue.r, max(hue.g, hue.b)))*.86; hue = mix(hue, uInk*1.6, .10);
  float sat = clamp(rgb2hsv(s).y*1.2, 0., 1.); float amt = clamp(d*.92+sat*.34, 0., 1.); if (sky) amt *= .62; float ang = .72+(sky ? 0. : (floor(idh*3.)-1.)*.34);
  float a1 = stroke(px, ang, amt*.88, idh*40.), a2 = stroke(px, ang+.9, smoothstep(.42,1.,d)*.8, idh*40.+9.), a3 = stroke(px, ang-.55, smoothstep(.66,1.,d)*.85, 77.);
  vec3 paper = uPaper*(.975+.035*tooth(px)); vec3 c = paper; c *= mix(vec3(1.), mix(hue, vec3(1.), .10), a1*.86); c *= mix(vec3(1.), hue*.80, a2*.74); c *= mix(vec3(1.), mix(uInk*1.5, hue, .4), a3*.72); c = mix(c, paper*mix(vec3(1.), hue, .5), .20*amt);
  vec4 e = texture(tEdge, uv+wob), e2 = texture(tEdge, uv-wob*1.7+vec2(1.6,-1.)*uPx/uRes); float gr = smoothstep(.22,.62, vnoise(px*.9)+.28); float line = max(max(e.r, e2.r*.5), max(e.g*.7, e.b*.62))*gr*mix(.2,1.,e.a); c = mix(c, uInk, line*.80);
  vec2 q = abs(uv-.5)*2.; float edge = max(q.x, q.y*.985); float fade = smoothstep(.985, .86, edge+(fbm(px*.012)-.5)*.17); c = mix(paper, c, fade);
  return c;
}` }),

  /* ---------------------------------------------------------------- */
  mosaic: define('mosaic', {
    pigment: 0.5, shade: [3, 0.1, 0.35, 0.5], wrap: 0.3, detail: 0.3, edges: [1.6, 1, 0.6, 0], ao: 1, exposure: 1.4, lens: 1.5, transition: 'blocks', paper: '#d9b25a', ink: '#1d1612',
    fragment: /* glsl */ `
vec3 style(vec2 uv){
  vec2 px = PX(uv); bool act = isActor(uv), sky0 = isSky(uv); float size = act ? 6.4 : sky0 ? 12.5 : mix(10.5, 8., smoothstep(6.,30.,linDepth(uv)));
  vec2 id, f, centre;
  if (sky0){ /* rings around the sun */
    vec2 o = uSun.xy*uRes/uPx, r = px-o; float R = length(r)/size; float row = floor(R), n = max(6., floor(6.2832*(row+.5))); float a = (atan(r.y, r.x)/6.2832+.5)*n+.5*mod(row, 2.); id = vec2(mod(floor(a), n), row); f = vec2(fract(a), fract(R))-.5;
    float t = ((floor(a)+.5-.5*mod(row, 2.))/n-.5)*6.2832; centre = (o+vec2(cos(t), sin(t))*(row+.5)*size)*uPx/uRes;
  } else { /* rows that flow */
    vec2 bend = (vec2(vnoise(px*.0042+3.), vnoise(px*.0042+9.))-.5)*(act ? 60. : 95.); vec2 q = (px+bend)/size; q.x += .5*mod(floor(q.y), 2.); id = floor(q); vec2 j = (hash22(id)-.5)*.14; f = fract(q)-.5+j; centre = uv-f*size*uPx/uRes; if (isSky(centre) || isActor(centre) != act) centre = uv;
  }
  float e = max(abs(f.x), abs(f.y)); bool sky = isSky(centre); vec2 h2 = vec2(size*.28)*uPx/uRes; vec3 b = beauty(centre)*.4+(beauty(centre+h2)+beauty(centre-h2)+beauty(centre+h2*vec2(1.,-1.))+beauty(centre-h2*vec2(1.,-1.)))*.15;
  vec3 s = display(b); s *= mix(.6, 1., occlusion(centre)); s = saturate3(s, 1.3); float h = hash12(id), vary = act ? .45 : 1.; s *= 1.+(h-.5)*.36*vary; s += (hash22(id+7.).xyx-.5)*.055*vary;
  float gold = sky ? smoothstep(.0,.6,1.-uNight*.55)*.72 : smoothstep(.55,.95,farness(centre))*.35; vec3 au = mix(vec3(.60,.40,.12), vec3(1.,.84,.44), pow(h, 1.4)); au *= .72+.5*pow(max(0., sin(h*40.+uv.x*7.+uv.y*4.+uTime*.12)), 3.); s = mix(s, au*(.62+.6*lum(s)), gold);
  vec4 ed = texture(tEdge, centre); float line = smoothstep(.25,.7,ed.r)*mix(.2,1.,ed.a); s = mix(s, uInk*1.5+s*.12, line*.8); if (act) s = mix(s, uInk*1.3, fine(centre)*.85);
  float tilt = dot(hash22(id+3.)-.5, vec2(.7,.7)); s *= 1.+tilt*.34*vary; s += pow(max(0., .5+tilt), 9.)*.2*vary; float bevel = smoothstep(.48,.38,e); vec3 grout = vec3(.19,.165,.14)*(.8+.4*vnoise(px*.4)); s = mix(grout, s*(.9+.16*smoothstep(-.4,.4,f.y-f.x)), bevel);
  s *= mix(vec3(1.), vec3(.52,.44,.38), 1.-vignette(uv, .7));
  return s;
}` }),
};
