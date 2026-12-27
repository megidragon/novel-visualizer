import { PATTERNS, type PatternId } from '@nv/core';

/** Shared GLSL. */
export const HASH_NOISE = /* glsl */ `
uniform highp sampler2D uNoiseTex;
float hash11(float p){ p = fract(p*.1031); p *= p+33.33; p *= p+p; return fract(p); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3 += dot(p3, p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float hash13(vec3 p3){ p3 = fract(p3*.1031); p3 += dot(p3, p3.zyx+31.32); return fract((p3.x+p3.y)*p3.z); }
/* The noise lives in a texture (see noise-texture.ts): green is red one layer up, so one read serves three dimensions. */
float vnoise(vec2 p){ vec2 i = floor(p), f = p-i; f = f*f*(3.-2.*f); return textureLod(uNoiseTex, (i+f+.5)/256., 0.).r; }
float vnoise3(vec3 p){ vec3 i = floor(p), f = p-i; f = f*f*(3.-2.*f); vec2 r = textureLod(uNoiseTex, (i.xy+vec2(37.,17.)*i.z+f.xy+.5)/256., 0.).rg; return mix(r.r, r.g, f.z); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++){ s += vnoise(p)*a; p = p*2.03+vec2(17.1,9.7); a *= .5; } return s/.9375; }
float fbm3(vec3 p){ float s = 0., a = .5; for (int i = 0; i < 3; i++){ s += vnoise3(p)*a; p = p*2.03+vec3(17.1,9.7,4.3); a *= .5; } return s/.875; }
/* Nearest cell: x = distance to the border, y = cell hash, zw = cell centre offset. */
vec2 dice(vec2 n){ return texelFetch(uNoiseTex, ivec2(n)&255, 0).rb; }
vec4 cells(vec2 p, float jitter){ vec2 n = floor(p), f = fract(p); vec2 mg = vec2(0), mr = vec2(0); float md = 8.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){ vec2 g = vec2(i,j); vec2 o = .5+(dice(n+g)-.5)*jitter; vec2 r = g+o-f; float d = dot(r,r); if (d < md){ md = d; mr = r; mg = g; } }
  float b = 8.;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++){ vec2 g = mg+vec2(i,j); vec2 o = .5+(dice(n+g)-.5)*jitter; vec2 r = g+o-f; if (dot(mr-r,mr-r) > .00001) b = min(b, dot(.5*(mr+r), normalize(r-mr))); }
  return vec4(b, hash12(n+mg), mr); }
`;

export const COLOR = /* glsl */ `
float lum(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }
vec3 toSRGB(vec3 c){ return mix(c*12.92, 1.055*pow(max(c, vec3(0.)), vec3(1./2.4))-.055, step(.0031308, c)); }
vec3 toLinear(vec3 c){ return mix(c/12.92, pow((c+.055)/1.055, vec3(2.4)), step(.04045, c)); }
/* Leaves palette colours untouched and rolls highlights off gently. Skin and cloth in full sun keep their hue; only what shines goes white. */
vec3 softClip(vec3 c){ c = max(c, vec3(0.)); vec4 v = vec4(c, max(c.r, max(c.g, c.b))); vec4 hi = mix(v, .75+.25*(1.-exp(-(v-.75)/.32)), step(vec4(.75), v)); return mix(c*hi.w/max(v.w, .001), hi.rgb, mix(.3, 1., smoothstep(1.5, 3.5, v.w))); }
vec3 display(vec3 c){ return toSRGB(softClip(c)); }
vec3 rgb2hsv(vec3 c){ vec4 K = vec4(0.,-1./3.,2./3.,-1.); vec4 p = mix(vec4(c.bg,K.wz), vec4(c.gb,K.xy), step(c.b,c.g)); vec4 q = mix(vec4(p.xyw,c.r), vec4(c.r,p.yzx), step(p.x,c.r)); float d = q.x-min(q.w,q.y); return vec3(abs(q.z+(q.w-q.y)/(6.*d+1e-10)), d/(q.x+1e-10), q.x); }
vec3 hsv2rgb(vec3 c){ vec3 p = abs(fract(c.xxx+vec3(1.,2./3.,1./3.))*6.-3.); return c.z*mix(vec3(1.), clamp(p-1.,0.,1.), c.y); }
vec3 saturate3(vec3 c, float s){ float l = dot(c, vec3(.299,.587,.114)); return max(vec3(0.), mix(vec3(l), c, s)); }
vec3 overlay(vec3 a, vec3 b){ return mix(2.*a*b, 1.-2.*(1.-a)*(1.-b), step(.5, a)); }
`;

/** Sky colour in a direction. Fog uses it too, so far objects melt into the sky behind them. */
export const SKY = /* glsl */ `
uniform vec3 uSkyTop, uSkyMid, uSkyLow, uSkyGround, uSunDir, uSunCol;
uniform float uSunGlow;
vec3 skyGradient(vec3 dir){
  float h = dir.y;
  vec3 c = mix(uSkyLow, uSkyMid, smoothstep(0., .28, h));
  c = mix(c, uSkyTop, smoothstep(.18, .85, h));
  c = mix(c, uSkyGround, smoothstep(0., -.35, h));
  float s = max(dot(dir, uSunDir), 0.);
  c += uSunCol*(pow(s, 6.)*.16+pow(s, 40.)*.25)*uSunGlow;
  return c;
}
`;

/** What materials draw: light, and in alpha 16 plus the pen line of the surface. Things blended on top multiply it, so less than 16 means covered. A single output, because drivers build programs with several twice. */
export const COLOR_OUT = /* glsl */ `
#define SOLID 16.
layout(location = 0) out vec4 oColor;
`;

/** The second pass draws the shape of things: normal, leafiness and which object it is. */
export const PACK_NORMAL = /* glsl */ `
vec2 packNormal(vec3 n){ n /= (abs(n.x)+abs(n.y)+abs(n.z)); vec2 e = n.z >= 0. ? n.xy : (1.-abs(n.yx))*vec2(n.x >= 0. ? 1. : -1., n.y >= 0. ? 1. : -1.); return e*.5+.5; }
`;

export const UNPACK_NORMAL = /* glsl */ `
vec3 unpackNormal(vec2 e){ e = e*2.-1.; vec3 n = vec3(e, 1.-abs(e.x)-abs(e.y)); if (n.z < 0.) n.xy = (1.-abs(n.yx))*vec2(n.x >= 0. ? 1. : -1., n.y >= 0. ? 1. : -1.); return normalize(n); }
`;

/**
 * Surface patterns. Each one may tint the albedo and returns how strongly a
 * pen would draw a line at this point. Order matches PATTERNS in @nv/core.
 */
/** Surface patterns. Each one changes the colour `a`, the `glow` and the `bump` of a point and may draw a pen `line`. */
const PATTERN_BODIES: Record<PatternId, string> = {
  plain: `a *= .97+.06*vnoise(uv*3.);`,
  planks: `float x = uv.x/.21; float id = floor(x); float h = hash11(id+3.); float y = uv.y/2.3+h*7.; float row = floor(y); float t = hash12(vec2(id,row)); a *= .84+.3*t; a *= 1.-.12*near*vnoise(vec2(uv.x*46., uv.y*3.+t*20.)); line = max(gridLine(x, .035, aa/.21), gridLine(y, .006, aa/2.3));`,
  grain: `float g = vnoise(vec2(uv.x*34.+vnoise(uv*4.)*2., uv.y*2.6)); a *= .86+.26*g; line = near*.55*smoothstep(.74,.8,g);`,
  bark: `float g = abs(vnoise(vec2(uv.x*15.+vnoise(uv*vec2(5.,2.))*3., uv.y*2.2))-.5)*2.; a *= .7+.5*g; line = near*(1.-smoothstep(.05,.16,g))*.9;`,
  brick: `vec2 q = uv/vec2(.27,.095); q.x += .5*mod(floor(q.y), 2.); vec2 id = floor(q); a *= .8+.36*hash12(id); line = max(gridLine(q.x, .03, aa/.27), gridLine(q.y, .075, aa/.095))*.85; a = mix(a, a*1.35+.03, line*.35);`,
  blocks: `float ry = uv.y/.42; float row = floor(ry); float w = .62+.42*hash11(row+1.7); float x = uv.x/w+hash11(row*3.1)*5.; vec2 id = vec2(floor(x), row); a *= .84+.28*hash12(id)+.1*(fbm(uv*3.)-.5); line = max(gridLine(x, .016, aa/w), gridLine(ry, .026, aa/.42));`,
  rock: `float f = fbm3(P*.9); float c = abs(fbm3(P*1.7+7.)-.5)*2.; a *= .72+.56*f; line = near*(1.-smoothstep(.0,.055,c))*.8; bump += (vec3(vnoise3(P*3.), vnoise3(P*3.+9.), vnoise3(P*3.+21.))-.5)*.5;`,
  cobble: `a *= .72+.46*c.y; line = penLine(c.x, .06, aa/.19); a *= .8+.3*smoothstep(0.,.3,c.x);`,
  flagstone: `a *= .85+.24*c.y+.08*(fbm(uv*5.)-.5); line = penLine(c.x, .022, aa/.72);`,
  rooftile: `float x = uv.x/.2; float f = fract(x); float rib = sin(f*3.14159); a *= .62+.52*rib; float y = uv.y/.3; a *= .92+.16*hash12(vec2(floor(x),floor(y))); line = max(gridLine(x, .05, aa/.2), gridLine(y, .05, aa/.3)*.65);`,
  shingle: `vec2 q = uv/vec2(.2,.17); q.x += .5*mod(floor(q.y), 2.); vec2 id = floor(q), f = fract(q); a *= .74+.46*hash12(id); a *= .86+.2*f.y; line = max(penLine(f.y, .06, aa/.17), gridLine(q.x, .03, aa/.2));`,
  thatch: `float g = vnoise(vec2(uv.x*42., uv.y*3.5)); float g2 = vnoise(vec2(uv.x*13., uv.y*1.3)+9.); a *= .66+.42*g+.22*g2; line = near*smoothstep(.7,.78,g)*.7;`,
  cloth: `float f = vnoise(vec2(uv.x*5., uv.y*1.1)); a *= .9+.18*f; line = near*.5*(1.-smoothstep(.0,.03,abs(vnoise(vec2(uv.x*3.4, uv.y*.7)+4.)-.5)));`,
  metal: `a *= .88+.2*vnoise(vec2(uv.x*3., uv.y*42.));`,
  panel: `vec2 q = uv/.9; vec2 id = floor(q), f = fract(q); float s = hash12(id); if (s > .45){ f = fract(f*vec2(2.,1.)); id += floor(fract(q)*vec2(2.,1.))*.37; } if (s > .75) f = fract(f*vec2(1.,2.)); a *= .86+.24*hash12(id+3.); vec2 e = min(f, 1.-f); line = penLine(min(e.x,e.y), .02, aa/.45)*.9; if (hash12(id*1.7+9.) > .93 && e.x > .4){ glow += 1.6; a = mix(a, vec3(.4,.9,1.), .8); }`,
  glass: `a *= .9+.35*smoothstep(.45,.5,fract((uv.x+uv.y*.6)*.8))*smoothstep(.62,.55,fract((uv.x+uv.y*.6)*.8));`,
  leaf: `float f = vnoise3(P*2.1); a *= .74+.5*f; a = mix(a, a*vec3(1.16,1.06,.7), smoothstep(.55,.9,vnoise3(P*.7+5.))); line = -1.;`,
  grass: `float f = fbm(P.xz*.45); float s = vnoise(P.xz*vec2(16.,7.)); a *= .8+.36*f; a *= .92+.16*s*near; line = near*smoothstep(.86,.9,vnoise(vec2(P.x*21., P.z*6.)))*.45;`,
  sand: `float r = sin((P.x*.5+P.z*1.4+fbm(P.xz*.35)*3.4)*8.); a *= .95+.07*r*near+.08*(fbm(P.xz*.6)-.5); line = near*smoothstep(.93,.99,r)*.4;`,
  snow: `a *= .94+.1*fbm(P.xz*.5); a = mix(a, a*vec3(.86,.93,1.08), smoothstep(.35,.75,fbm(P.xz*.25+3.))); glow += .5*near*step(.9985, hash12(floor(P.xz*34.)));`,
  water: `float t = uTime; vec2 q = P.xz; float w1 = fbm(q*.55+vec2(t*.10,t*.06)), w2 = vnoise(q*vec2(1.1,2.6)+vec2(-t*.25,t*.16)); float w = w1*.6+w2*.5; bump += vec3(w1-.5, 0., w2-.5)*.5; float crest = abs(fract(w*4.2-t*.07)-.5)*2.; line = near*(1.-smoothstep(.03,.1,crest))*.55; a *= .88+.24*w; a = mix(a, vec3(.93,.97,1.), smoothstep(.9,1.,crest)*.12*near);`,
  marble: `float v = abs(fbm(uv*1.4+fbm(uv*2.6)*1.6)-.5)*2.; a *= .84+.2*smoothstep(.0,.4,v); line = near*(1.-smoothstep(.0,.03,v))*.35;`,
  checker: `vec2 q = P.xz/.8; vec2 id = floor(q); float c = mod(id.x+id.y, 2.); a = mix(a*.28, a*1.12, c)*(.94+.1*hash12(id)); line = max(gridLine(q.x, .012, aa/.8), gridLine(q.y, .012, aa/.8))*.8;`,
  tatami: `vec2 q = P.xz/vec2(1.8,.9); q.x += .5*mod(floor(q.y), 2.); vec2 f = fract(q); a *= .92+.12*vnoise(vec2(P.x*2., P.z*70.))*near; float e = min(min(f.y,1.-f.y)*.9, 1.); float b = penLine(e, .045, aa); a = mix(a, vec3(.09,.13,.09), b*.9); line = max(gridLine(q.x, .004, aa/1.8), b*.4);`,
  carpet: `vec2 q = uv/.44; vec2 f = abs(fract(q)-.5); float d = f.x+f.y; vec3 c2 = vec3(1.1,.82,.5)*(.35+lum(a)); a = mix(a, c2, (1.-smoothstep(.02,.05,abs(d-.33)))*.75); a = mix(a, a*.55, 1.-smoothstep(.1,.13,d)); a *= .93+.12*vnoise(uv*70.)*near;`,
  books: `float shelf = uv.y/.36; float row = floor(shelf), fy = fract(shelf); float x = uv.x*17.+hash11(row+5.)*40.; float id = floor(x), fx = fract(x); float h = hash12(vec2(id,row)); float tall = .58+.3*hash12(vec2(id,row+9.)); vec3 dye = hsv2rgb(vec3(fract(.02+h*.17+step(.7,h)*.42), .55+.25*hash11(id), .28+.4*hash11(id*1.3))); a = mix(a*.55, dye*dye*1.5, .82); float band = penLine(abs(fy-.2), .012, aa/.36)+penLine(abs(fy-tall*.8), .01, aa/.36); a = mix(a, vec3(.7,.5,.2), clamp(band,0.,1.)*.7*step(.35,h)); float gap = step(tall, fy)+step(.93,h); a = mix(a, vec3(.02,.014,.01), clamp(gap,0.,1.)); line = max(gridLine(x, .06, aa*17.), penLine(min(fy,1.-fy), .03, aa/.36));`,
  fur: `float s = vnoise(vec2(uv.x*30., uv.y*9.)); a *= .9+.17*s; vec2 q = uv/vec2(.06,.085); q.x += .5*mod(floor(q.y), 2.); vec2 id = floor(q), f = fract(q); float h = hash12(id); f.x -= .5+(h-.5)*.3; line = near*step(.66, h)*penLine(abs(abs(f.x)-(f.y-.2)*.42), .05, aa/.06)*step(.2, f.y)*step(f.y, .72)*.55;`,
  scales: `vec2 q = uv/vec2(.12,.09); q.x += .5*mod(floor(q.y), 2.); vec2 f = fract(q)-vec2(.5,0.); float d = length(f*vec2(1.,.9)); a *= .74+.4*smoothstep(1.,.1,d); line = penLine(abs(d-.55), .05, aa/.1)*near;`,
  crystal: `a *= .7+.75*c.y; line = penLine(c.x, .02, aa/.35)*.6; glow += .35*c.y;`,
  lava: `float e = 1.-smoothstep(.03,.2,c.x); float pulse = .75+.25*sin(uTime*1.3+c.y*20.); vec3 crust = vec3(.035,.022,.02)*(.7+c.y); a = mix(crust, a, e); glow = glow*e*pulse; line = penLine(abs(c.x-.2), .02, aa)*.4;`,
  ice: `a *= .9+.14*c.y; line = -0.; a = mix(a, vec3(.96,.99,1.), penLine(c.x, .014, aa/1.3)*.7+.25*smoothstep(.62,.8,fbm(uv*2.)));`,
  lattice: `vec2 q = uv/vec2(.24,.3); float l = max(gridLine(q.x, .055, aa/.24), gridLine(q.y, .045, aa/.3)); a = mix(a, vec3(.07,.045,.03), l); glow *= 1.-l; line = l*.7;`,
  hair: `float s = vnoise(vec2(uv.x*48., uv.y*2.)); a *= .74+.46*s; line = near*smoothstep(.78,.86,s)*.65;`,
  skin: `a *= 1.;`,
  windows: `vec2 q = uv/vec2(1.15,1.5); vec2 id = floor(q), f = fract(q); float in0 = step(.14,f.x)*step(f.x,.86)*step(.2,f.y)*step(f.y,.86); float lit = step(.52, hash12(id+floor(P.xz*.02)*7.)); float warm = hash12(id*1.31+4.); vec3 pane = mix(vec3(.05,.075,.1), mix(vec3(1.,.72,.36), vec3(.7,.88,1.), step(.7,warm)), lit*uNight); a = mix(a, pane, in0); glow = in0*lit*uNight*1.1; line = penLine(abs(max(abs(f.x-.5)/.36, abs(f.y-.53)/.33)-1.), .04, aa)*.5;`,
  corrugated: `float s = sin(uv.x*52.); a *= .8+.18*s*near+.3*(fbm(uv*1.8)-.4); a = mix(a, vec3(.19,.075,.03), smoothstep(.56,.78,fbm(uv*1.1+7.))*.6); line = near*smoothstep(.9,1.,-s)*.5;`,
  flame: `float f = vnoise(vec2(uv.x*7., uv.y*5.-uTime*4.)); a = mix(vec3(1.,.27,.04), vec3(1.,.86,.42), clamp(f*1.3-.1,0.,1.));`,
  dirt: `float f = fbm(P.xz*.8+P.y); a *= .78+.42*f; line = near*step(.8,c.y)*penLine(abs(length(c.zw)-.12), .025, aa/.42)*.6;`,
  asphalt: `a *= .9+.18*vnoise(uv*60.)*near+.12*(fbm(uv*.7)-.5); line = near*(1.-smoothstep(.0,.012,abs(fbm(uv*.8+3.)-.5)))*.5;`,
  parquet: `vec2 q = P.xz/.62; vec2 id = floor(q), f = fract(q); if (mod(id.x+id.y,2.) > .5) f = f.yx; float b = f.x*4.; a *= .82+.32*hash12(id*3.1+floor(b)); a *= 1.-.1*near*vnoise(vec2(b*9., f.y*3.)+id); line = max(gridLine(b, .04, aa/.155), max(gridLine(q.x, .009, aa/.62), gridLine(q.y, .009, aa/.62)));`,
  plaster: `float f = fbm(uv*1.3); a *= .88+.2*f; line = near*(1.-smoothstep(.0,.012,abs(fbm(uv*1.1+11.)-.62)))*.45;`,
  runes: `vec2 q = uv/.3; vec2 id = floor(q), f = fract(q)-.5; float h = hash12(id); float d = min(abs(f.x*cos(h*6.)+f.y*sin(h*6.)), abs(length(f)-.2-.1*h)); if (h > .5) d = min(d, abs(f.y-f.x*(h*3.-2.))); float l = penLine(d, .035, aa/.3)*step(length(f),.42); a = mix(a*.22, a, l); glow *= l*(.7+.3*sin(uTime*2.+h*30.)); line = l*.5;`,
};

/** Patterns made of irregular cells: where to look and how irregular. The search is shared, because it is the longest piece of the shader. */
const CELLS: Partial<Record<PatternId, [at: string, jitter: string]>> = {
  cobble: ['uv/.19', '.8'],
  flagstone: ['uv/.72', '.62'],
  crystal: ['uv/.35+N.xy*.6', '.9'],
  lava: ['P.xz/.75+fbm(P.xz)*.5', '.9'],
  ice: ['uv/1.3', '.95'],
  dirt: ['uv/.42', '.9'],
};

/**
 * The function that paints surfaces, with only the patterns a material can
 * need: compiling all of them for every kind of mesh takes drivers a long time.
 */
export function patternLib(only: readonly PatternId[] = PATTERNS): string {
  const list = PATTERNS.map((id, k) => ({ id, k })).filter(p => only.includes(p.id)), celled = list.filter(p => CELLS[p.id]);
  return /* glsl */ `
float gAA;
float penLine(float d, float w, float aa){ return (1.-smoothstep(w, w+aa*1.5, d))*clamp(1.4-aa/(w*6.+.0001), 0., 1.); }
float gridLine(float x, float w, float aa){ float f = abs(fract(x-.5)-.5); return penLine(f, w, aa); }
float surface(int k, vec2 uv, vec3 P, vec3 N, inout vec3 a, inout float glow, inout vec3 bump){
  vec2 fw = fwidth(uv)+1e-5; float aa = max(fw.x, fw.y); gAA = aa;
  float near = clamp(1.6-aa*14., 0., 1.);
  float line = 0.;
${celled.length ? `  vec4 c = vec4(0.); vec3 cq = vec3(0.);
${celled.map(p => `  if (k == ${p.k}) cq = vec3(${CELLS[p.id]![0]}, ${CELLS[p.id]![1]});`).join('\n')}
  if (cq.z > 0.) c = cells(cq.xy, cq.z);` : ''}
${list.map(p => `  if (k == ${p.k}){ ${PATTERN_BODIES[p.id]} }`).join('\n')}
  return line;
}
`;
}
