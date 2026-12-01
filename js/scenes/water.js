import { lazyProgram as program, FS_VS, drawFullscreen, useTexture, bindTarget } from '../gl.js';
import { SKY } from '../water/sky.js';
import { FIELD } from '../water/field.js';
import { createOcean, prepareOcean } from '../water/ocean.js';
import { createFigure, BOUNDS } from '../water/figure.js';
import { perspective, lookAt, mul, topDown, v3 } from '../water/math.js';
import { createGovernor, createFrameClock } from '../quality.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const QUAL = {
  1: { sim: 512, fftA: 128, fftB: 128, mesh: 144, cmap: 512, scale: 0.72 },
  2: { sim: 768, fftA: 256, fftB: 256, mesh: 224, cmap: 1024, scale: 1.0 },
  3: { sim: 1024, fftA: 512, fftB: 256, mesh: 288, cmap: 1024, scale: 1.0 },
};
const SIM_SIZE = 16;
const CAUS_HALF = 9, CAUS_MESH = 7;
const FLOOR_GLSL = `float floorY(vec2 xz) { float r2 = dot(xz, xz); return -(1.7 + 0.035 * r2); }`;

const SIM_FS = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D uS, uDT;
uniform float uC2, uDamp, uInject, uFirst, uVisc, uRelax;
uniform vec4 uDrops[4];
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), mx = textureSize(uS, 0) - 1;
  vec2 s = texelFetch(uS, p, 0).xy;
  float l = texelFetch(uS, ivec2(max(p.x - 1, 0), p.y), 0).x, r = texelFetch(uS, ivec2(min(p.x + 1, mx.x), p.y), 0).x;
  float d = texelFetch(uS, ivec2(p.x, max(p.y - 1, 0)), 0).x, u = texelFetch(uS, ivec2(p.x, min(p.y + 1, mx.y)), 0).x;
  vec2 uv = (vec2(p) + 0.5) / vec2(mx + 1);
  float edge = max(abs(uv.x - 0.5), abs(uv.y - 0.5)) * 2.0;
  float damp = uDamp + 0.30 * smoothstep(0.76, 1.0, edge);
  float hn = s.x + (s.x - s.y) * (1.0 - damp) + uC2 * (l + r + d + u - 4.0 * s.x);
  hn = mix(hn, 0.25 * (l + r + d + u), uVisc);
  hn -= uRelax * s.x;
  if (uFirst > 0.5) {
    hn += 0.012 * tanh(uInject * texture(uDT, uv).r / 0.012);
  }
  for (int i = 0; i < 4; i++) { vec4 dr = uDrops[i]; if (dr.w != 0.0) { vec2 q = (uv - dr.xy) / dr.z; hn += dr.w * exp(-dot(q, q)); } }
  o = vec4(clamp(hn, -0.7, 0.7), s.x, 0.0, 1.0);
}`;
const DT_FS = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D uN, uP;
out vec4 o;

float T(sampler2D s, ivec2 p, ivec2 mx) { vec4 v = texelFetch(s, clamp(p, ivec2(0), mx), 0); return v.g > 0.5 ? v.r + v.a : 0.0; }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), mx = textureSize(uN, 0) - 1;
  float sum = 0.0, ws = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = 0; i < 3; i++) {
    ivec2 q = p + ivec2(i - 1, j); float w = float((2 - abs(i - 1)) * (2 - abs(j)));
    sum += w * (T(uN, q, mx) - T(uP, q, mx)); ws += w;
  }
  o = vec4(sum / ws, 0.0, 0.0, 1.0);
}`;
const SIM_PACK_FS = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D uS; uniform float uInv2Dx;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), mx = textureSize(uS, 0) - 1;
  vec2 s = texelFetch(uS, p, 0).xy;
  float l = texelFetch(uS, ivec2(max(p.x - 1, 0), p.y), 0).x, r = texelFetch(uS, ivec2(min(p.x + 1, mx.x), p.y), 0).x;
  float d = texelFetch(uS, ivec2(p.x, max(p.y - 1, 0)), 0).x, u = texelFetch(uS, ivec2(p.x, min(p.y + 1, mx.y)), 0).x;
  o = vec4(s.x, (r - l) * uInv2Dx, (u - d) * uInv2Dx, abs(s.x - s.y));
}`;
const CAUS_VS = `#version 300 es
precision highp float;
#define SMP(s, uv) textureLod(s, uv, 0.0)
${SKY}
${FIELD}
${FLOOR_GLSL}
uniform vec3 uL; uniform float uRng, uMapHalf;
layout(location=0) in vec2 aP;
out vec3 vOld; out vec3 vNew; out float vE;
vec3 landing(vec3 S, vec3 N, out float cosI) {
  vec3 I = normalize(S - uL);
  cosI = clamp(dot(-I, N), 0.0, 1.0);
  vec3 R = refract(I, N, 1.0 / 1.333);
  float ry = min(R.y, -0.05);
  vec3 Q = S + R * ((floorY(S.xz) - S.y) / ry);
  return S + R * ((floorY(Q.xz) - S.y) / ry);
}
void main() {
  vec2 xz = aP * uRng, s; float h = waterField(xz, s);
  vec3 N = normalize(vec3(-s.x, 1.0, -s.y)), S = vec3(xz.x, h, xz.y);
  float c0, c1;
  vNew = landing(S, N, c0);
  vOld = landing(vec3(xz.x, 0.0, xz.y), vec3(0.0, 1.0, 0.0), c1);
  float d = length(S - uL), hl = max(uL.y - h, 0.05);
  float F = pow(1.0 - c0, 5.0) * 0.98 + 0.02;
  vE = pow(clamp(hl / d, 0.0, 1.0), 3.0) * (1.0 - F);
  gl_Position = vec4(vNew.xz / uMapHalf, 0.0, 1.0);
}`;
const CAUS_FS = `#version 300 es
precision highp float;
in vec3 vOld; in vec3 vNew; in float vE;
out vec4 o;
void main() {
  vec2 a = dFdx(vOld.xz), b = dFdy(vOld.xz), c = dFdx(vNew.xz), d = dFdy(vNew.xz);
  float oa = abs(a.x * b.y - a.y * b.x), na = abs(c.x * d.y - c.y * d.x);
  o = vec4(min(oa / max(na, 1e-7), 40.0) * vE, 0.0, 0.0, 1.0);
}`;
const SAND_FS = `#version 300 es
precision highp float;
${SKY}
in vec2 vUv; out vec4 o;
vec2 h2(vec2 c) { return hash22(mod(c, 10.0)); }
void main() {
  vec2 p = vUv * 10.0, ip = floor(p), fp = fract(p);
  float d1 = 9.0, d2 = 9.0; vec2 id = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)), r = g + h2(ip + g) * 0.8 + 0.1 - fp; float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = ip + g; } else if (d < d2) d2 = d;
  }
  float e = sqrt(d2) - sqrt(d1), hh = hash12(mod(id, 10.0));
  vec3 pc = mix(vec3(0.30, 0.27, 0.23), vec3(0.66, 0.58, 0.46), hh);
  vec3 c = mix(vec3(0.20, 0.17, 0.13), pc, smoothstep(0.02, 0.15, e));
  c *= (0.78 + 0.45 * smoothstep(0.0, 0.40, e)) * (0.86 + 0.28 * hash12(floor(vUv * 512.0)));
  o = vec4(c, 1.0);
}`;
const WATER_FS = `#version 300 es
precision highp float;
#define SMP(s, uv) texture(s, uv)
${SKY}
${FIELD}
${FLOOR_GLSL}
uniform vec3 uCam, uRight, uUp, uFwd, uLight, uLightCol; uniform vec2 uTan; uniform float uTime, uCausHalf;
uniform sampler2D uUw, uRefl, uCaus, uSand;
in vec2 vUv; out vec4 o;
float fresnel(float c) {
  float n = 1.333, st = sqrt(max(1.0 - c * c, 0.0)) / n, ct = sqrt(max(1.0 - st * st, 0.0));
  float a = (c - n * ct) / (c + n * ct), b = (n * c - ct) / (n * c + ct);
  return 0.5 * (a * a + b * b);
}
float ggx(float nh, float a) { float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (3.14159 * d * d); }
void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 rd = normalize(uFwd + uRight * (ndc.x * uTan.x) + uUp * (ndc.y * uTan.y));
  if (rd.y > -0.0006) { o = vec4(skyColor(rd, uTime, 1.0), 1.0); return; }
  float t = -uCam.y / rd.y; vec3 P = uCam + rd * t; vec2 sl;
  for (int i = 0; i < 3; i++) { float h = waterField(P.xz, sl); t = (h - uCam.y) / rd.y; P = uCam + rd * t; }
  waterField(P.xz, sl);
  float far = clamp(t / 260.0, 0.0, 1.0);
  sl *= 1.0 - 0.6 * far;
  vec3 N = normalize(vec3(-sl.x, 1.0, -sl.y)), V = -rd;
  float nv = dot(N, V);
  if (nv < 0.03) { N = normalize(N + (0.03 - nv) * V); nv = dot(N, V); }
  float F = fresnel(clamp(nv, 0.0, 1.0));

  vec2 qs = (P.xz - uSimR.xy) * uSimR.z + 0.5;
  float winL = 1.0 - rs(0.84, 1.0, max(abs(qs.x - 0.5), abs(qs.y - 0.5)) * 2.0);
  vec2 slL = textureLod(uOcA, P.xz * uOc.x, 2.0).yz * uOc.z + textureLod(uOcB, P.xz * uOc.y + vec2(0.37, 0.61), 3.0).yz * uOc.w + textureLod(uSim, qs, 2.5).yz * winL * uSimR.w;

  vec3 Rr = reflect(rd, N); Rr.y = abs(Rr.y) + 0.002;
  vec3 sky = skyColor(normalize(Rr), uTime, 0.0);
  vec4 rf = texture(uRefl, vUv - slL * (0.07 / (1.0 + t * 0.03)));
  vec3 refl = rf.rgb + sky * (1.0 - rf.a);
  vec3 moonSpec = vec3(1.0, 0.95, 0.85) * ggx(max(dot(N, normalize(MOON + V)), 0.0), 0.012 + 0.00006 * t) * F * max(dot(N, MOON), 0.0) * 0.55;

  vec3 Lv = uLight - P; float Ld = length(Lv); vec3 Ln = Lv / Ld;
  float figAtt = 1.0 / (1.0 + 0.35 * Ld * Ld);
  vec3 figSpec = uLightCol * ggx(max(dot(N, normalize(Ln + V)), 0.0), 0.05) * F * figAtt * 0.5;

  vec3 rr = refract(rd, N, 1.0 / 1.333); rr.y = min(rr.y, -0.08); rr = normalize(rr);
  float s1 = (floorY(P.xz) - P.y) / rr.y; vec3 Q = P + rr * s1;
  s1 = (floorY(Q.xz) - P.y) / rr.y; Q = P + rr * s1;
  vec2 cuv = Q.xz / (2.0 * uCausHalf) + 0.5;
  float cau = texture(uCaus, cuv).r * step(max(abs(cuv.x - 0.5), abs(cuv.y - 0.5)), 0.5);
  vec3 sand = texture(uSand, Q.xz * 0.95).rgb;
  float Lq = length(uLight - Q);
  vec3 lit = sand * (vec3(0.004, 0.011, 0.020) + uLightCol * (cau * 1.5 * exp(-Lq * Lq * 0.085) + 0.06 / (1.0 + 0.30 * Lq * Lq)));
  vec3 Tr = exp(-vec3(0.34, 0.085, 0.055) * s1);
  vec3 scat = vec3(0.012, 0.062, 0.080) * (1.0 - exp(-0.22 * s1)) * 1.6 + uLightCol * 0.16 * figAtt * (1.0 - Tr);
  vec3 refr = lit * Tr + scat;
  vec4 uw = texture(uUw, vUv + slL * (0.06 / (1.0 + t * 0.03)));
  refr = refr * (1.0 - uw.a) + uw.rgb;

  vec4 sm = SMP(uSim, (P.xz - uSimR.xy) * uSimR.z + 0.5);
  float foam = (rs(0.30, 0.80, length(sl)) * 0.7 + rs(0.003, 0.016, sm.w) * 0.9) * (0.35 + 0.65 * fbm(P.xz * 2.7 + uTime * 0.15));
  foam = clamp(foam, 0.0, 1.0) * (1.0 - far);
  vec3 foamCol = vec3(0.17, 0.21, 0.23) + uLightCol * 0.5 * figAtt;

  vec3 col = mix(refr, refl, F) + moonSpec + figSpec;
  col = mix(col, foamCol, foam * 0.75);
  col = mix(col, skyBase(vec3(rd.x, 0.02, rd.z)), 1.0 - exp(-t * 0.0032));
  o = vec4(col, 1.0);
}`;
const DOWN_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc; uniform vec2 uTexel; uniform float uThr;
in vec2 vUv; out vec4 o;
void main() {
  vec3 c = texture(uSrc, vUv + uTexel * vec2(-0.5, -0.5)).rgb + texture(uSrc, vUv + uTexel * vec2(0.5, -0.5)).rgb
         + texture(uSrc, vUv + uTexel * vec2(-0.5, 0.5)).rgb + texture(uSrc, vUv + uTexel * vec2(0.5, 0.5)).rgb;
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  o = vec4(c * max(l - uThr, 0.0) / max(l, 1e-4), 1.0);
}`;
const BLUR_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc; uniform vec2 uStep;
in vec2 vUv; out vec4 o;
void main() {
  vec4 s = texture(uSrc, vUv) * 0.2270;
  s += (texture(uSrc, vUv + uStep) + texture(uSrc, vUv - uStep)) * 0.1946;
  s += (texture(uSrc, vUv + 2.0 * uStep) + texture(uSrc, vUv - 2.0 * uStep)) * 0.1216;
  s += (texture(uSrc, vUv + 3.0 * uStep) + texture(uSrc, vUv - 3.0 * uStep)) * 0.0540;
  s += (texture(uSrc, vUv + 4.0 * uStep) + texture(uSrc, vUv - 4.0 * uStep)) * 0.0162;
  o = s;
}`;
const FINAL_FS = `#version 300 es
precision highp float;
uniform sampler2D uHdr, uB1, uB2; uniform float uTime;
in vec2 vUv; out vec4 o;
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec3 c = texture(uHdr, vUv).rgb + texture(uB1, vUv).rgb * 0.24 + texture(uB2, vUv).rgb * 0.34;
  c = aces(c * 0.98);
  vec2 q = vUv - 0.5; c *= 1.0 - 0.38 * dot(q, q) * 1.6;
  float l = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(l), c, 1.08);
  c = pow(c, vec3(1.0 / 2.2));
  c += (hash(gl_FragCoord.xy + fract(uTime) * 91.0) + hash(gl_FragCoord.yx * 1.7 + 13.0) - 1.0) / 255.0;
  o = vec4(c, 1.0);
}`;

function makeRT(gl, w, h, { internal, format, type, linear = true, wrap = gl.CLAMP_TO_EDGE, mips = false, aniso = null, depth = false }) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : (linear ? gl.LINEAR : gl.NEAREST));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  let rb = null;
  if (depth) {
    rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
  }
  return { tex, fbo, w, h, internal, format, type, rb };
}
function resizeRT(gl, r, w, h) {
  if (r.w === w && r.h === h) return;
  r.w = w; r.h = h;
  gl.bindTexture(gl.TEXTURE_2D, r.tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, r.internal, w, h, 0, r.format, r.type, null);
  if (r.rb) { gl.bindRenderbuffer(gl.RENDERBUFFER, r.rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); }
}
const HALF = (gl) => ({ internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT });
const FULL = (gl) => ({ internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT });

const cascadesOf = (Qc) => [{ N: Qc.fftA, L: 56, band: 'low' }, { N: Qc.fftB, L: 7, band: 'high' }];
export function prepareWater({ quality = 2, safe = false }, pause) {
  return prepareOcean({ cascades: cascadesOf(QUAL[safe ? 1 : clamp(quality, 1, 3)]), wind: 9 }, pause);
}

export function createWater(gl, assets, dom, opts) {
  const { index, deterministic, quality = 2, safe = false, govern = true } = opts;
  const Qc = QUAL[safe ? 1 : clamp(quality, 1, 3)];
  gl.getExtension('EXT_color_buffer_float');
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');

  const pSim = program(gl, FS_VS, SIM_FS), pPack = program(gl, FS_VS, SIM_PACK_FS), pCaus = program(gl, CAUS_VS, CAUS_FS);
  const pSand = program(gl, FS_VS, SAND_FS), pWater = program(gl, FS_VS, WATER_FS), pDT = program(gl, FS_VS, DT_FS);
  const pDown = program(gl, FS_VS, DOWN_FS), pBlur = program(gl, FS_VS, BLUR_FS), pFinal = program(gl, FS_VS, FINAL_FS);

  const ocean = createOcean(gl, { cascades: cascadesOf(Qc), sigma: 0.09, wind: 9 });
  const fig = createFigure(gl);

  const N = Qc.sim, dx = SIM_SIZE / N;
  const sim = [makeRT(gl, N, N, { ...FULL(gl), linear: false }), makeRT(gl, N, N, { ...FULL(gl), linear: false })];
  const NO = N >> 1;
  const obst = [makeRT(gl, NO, NO, HALF(gl)), makeRT(gl, NO, NO, HALF(gl))], dTex = makeRT(gl, NO, NO, HALF(gl));
  const simDisp = makeRT(gl, N, N, { ...HALF(gl), mips: true });
  const caus = makeRT(gl, Qc.cmap, Qc.cmap, HALF(gl));
  const sand = makeRT(gl, 1024, 1024, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, wrap: gl.REPEAT, mips: true, aniso });
  let simCur = 0, obstCur = 0, sandDone = false;
  for (const r of [...sim, dTex]) { gl.bindFramebuffer(gl.FRAMEBUFFER, r.fbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  for (const r of obst) { gl.bindFramebuffer(gl.FRAMEBUFFER, r.fbo); gl.clearColor(0, 0, 0, -1); gl.clear(gl.COLOR_BUFFER_BIT); }

  const M = Qc.mesh;
  const gridVAO = gl.createVertexArray(); gl.bindVertexArray(gridVAO);
  const gp = new Float32Array((M + 1) * (M + 1) * 2);
  for (let j = 0; j <= M; j++) for (let i = 0; i <= M; i++) { const o = (j * (M + 1) + i) * 2; gp[o] = (i / M) * 2 - 1; gp[o + 1] = (j / M) * 2 - 1; }
  const gi = new Uint32Array(M * M * 6);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const a = j * (M + 1) + i, o = (j * M + i) * 6;
    gi[o] = a; gi[o + 1] = a + 1; gi[o + 2] = a + M + 1; gi[o + 3] = a + 1; gi[o + 4] = a + M + 2; gi[o + 5] = a + M + 1;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, gp, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, gi, gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  let hdr = null, uw = null, refl = null, b1 = null, b1b = null, b2 = null, b2b = null, scale = Qc.scale, baseScale = Qc.scale;

  const gov = createGovernor({ clock: opts.clock || createFrameClock(), min: Math.min(0.56, baseScale), max: baseScale, value: scale, down: 0.88, up: 1.08, hiMs: 27, nDown: 60, nUp: 150, backoff: 20 });
  function ensureTargets(w, h) {
    const sw = Math.max(2, Math.round(w * scale)), sh = Math.max(2, Math.round(h * scale));
    const hw = Math.max(2, sw >> 1), hh = Math.max(2, sh >> 1), qw = Math.max(2, sw >> 2), qh = Math.max(2, sh >> 2), ew = Math.max(2, sw >> 3), eh = Math.max(2, sh >> 3);
    if (!hdr) {
      hdr = makeRT(gl, sw, sh, { ...HALF(gl), depth: true }); uw = makeRT(gl, sw, sh, { ...HALF(gl), depth: true }); refl = makeRT(gl, sw, sh, { ...HALF(gl), depth: true });
      b1 = makeRT(gl, qw, qh, HALF(gl)); b1b = makeRT(gl, qw, qh, HALF(gl)); b2 = makeRT(gl, ew, eh, HALF(gl)); b2b = makeRT(gl, ew, eh, HALF(gl));
    } else {
      resizeRT(gl, hdr, sw, sh); resizeRT(gl, uw, sw, sh); resizeRT(gl, refl, sw, sh);
      resizeRT(gl, b1, qw, qh); resizeRT(gl, b1b, qw, qh); resizeRT(gl, b2, ew, eh); resizeRT(gl, b2b, ew, eh);
    }
  }

  const S = { drops: [], grab: false, grabDist: 8, grabOff: [0, 0, 0], grabTarget: null, hover: false, stir: false, lastStir: [0, 0] };
  let curT = 0;
  const windAmp = () => 2.40 * (1 + 0.10 * Math.sin(curT * 0.13) + 0.06 * Math.sin(curT * 0.31 + 1.7));
  let visible = false, camState = null, lastT = -1, lastSimT = -1e9, lastOceanT = -1e9, warmed = false, simAcc = 0, wasVisible = false, graceUntil = 0;
  const TUNE = { inject: 1.3, c2: 0.34, damp: 0.0030, visc: 0.05, relax: 0.006 };
  const lightPos = [0, 0, 0];
  const dbg = (tag) => { if (window.__waterDebug) { const e = gl.getError(); if (e) (window.__waterErr = window.__waterErr || []).push(tag + ':' + e); } };

  function camera(c) {
    const aspect = c.aspect, D = 8.3 * (1 + 0.30 * Math.max(0, 1.55 - aspect));
    const yaw = -c.mouse[0] * 0.10, eyeH = 1.75 + c.mouse[1] * 0.28;
    const target = [0.9, 1.1, 0], eye = [0.9 + D * Math.sin(yaw), eyeH, D * Math.cos(yaw)];
    const fovy = 44 * Math.PI / 180, view = lookAt(eye, target), proj = perspective(fovy, aspect, 0.1, 400);
    return { eye, right: view.right, up: view.up, fwd: view.fwd, vp: mul(proj, view.m), tanY: Math.tan(fovy / 2), tanX: Math.tan(fovy / 2) * aspect };
  }
  const rayAt = (cam, cx, cy) => {
    const nx = (cx / innerWidth) * 2 - 1, ny = 1 - (cy / innerHeight) * 2;
    return v3.norm(v3.add(v3.add(cam.fwd, v3.mul(cam.right, nx * cam.tanX)), v3.mul(cam.up, ny * cam.tanY)));
  };
  const hitPlane = (o, d, y) => (Math.abs(d[1]) < 1e-5 ? null : (() => { const t = (y - o[1]) / d[1]; return t > 0 ? [o[0] + d[0] * t, o[2] + d[2] * t] : null; })());
  const hitSphere = (o, d, c, r) => {
    const oc = v3.sub(o, c), b = v3.dot(oc, d), cc = v3.dot(oc, oc) - r * r, disc = b * b - cc;
    return disc >= 0 && -b + Math.sqrt(disc) > 0;
  };

  function setField(p) {
    const A = windAmp();
    useTexture(gl, 5, ocean.cascades[0].packed); gl.uniform1i(p.u.uOcA, 5);
    useTexture(gl, 6, ocean.cascades[1].packed); gl.uniform1i(p.u.uOcB, 6);
    useTexture(gl, 7, simDisp.tex); gl.uniform1i(p.u.uSim, 7);
    gl.uniform4f(p.u.uOc, 1 / ocean.cascades[0].L, 1 / ocean.cascades[1].L, A, A);
    gl.uniform4f(p.u.uSimR, 0, 0, 1 / SIM_SIZE, 1);
  }

  function generateSand() {
    bindTarget(gl, sand); gl.disable(gl.BLEND);
    gl.useProgram(pSand.p); drawFullscreen(gl);
    gl.bindTexture(gl.TEXTURE_2D, sand.tex); gl.generateMipmap(gl.TEXTURE_2D);
    sandDone = true;
  }
  function drawObstacle(t) {
    const o = obst[obstCur];
    gl.bindFramebuffer(gl.FRAMEBUFFER, o.fbo); gl.viewport(0, 0, NO, NO);
    gl.clearColor(0, 0, 0, -1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendEquationSeparate(gl.MAX, gl.MAX);
    fig.draw(3, false, topDown(0, 0, SIM_SIZE / 2), [0, 5, 0], t, setField);
    gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
  }
  function computeDT() {
    gl.disable(gl.BLEND);
    gl.useProgram(pDT.p);
    useTexture(gl, 0, obst[obstCur].tex); gl.uniform1i(pDT.u.uN, 0);
    useTexture(gl, 1, obst[1 - obstCur].tex); gl.uniform1i(pDT.u.uP, 1);
    bindTarget(gl, dTex); drawFullscreen(gl);
  }
  function stepSim(steps, first) {
    if (first) computeDT();
    gl.disable(gl.BLEND);
    gl.useProgram(pSim.p);
    const u = pSim.u;
    gl.uniform1f(u.uC2, TUNE.c2); gl.uniform1f(u.uDamp, TUNE.damp); gl.uniform1f(u.uInject, TUNE.inject); gl.uniform1f(u.uVisc, TUNE.visc); gl.uniform1f(u.uRelax, TUNE.relax);
    const dr = new Float32Array(16);
    S.drops.splice(0, 4).forEach((d, i) => { dr.set([(d[0]) / SIM_SIZE + 0.5, (d[1]) / SIM_SIZE + 0.5, d[2] / SIM_SIZE, d[3]], i * 4); });
    gl.uniform4fv(u.uDrops, dr);
    useTexture(gl, 1, dTex.tex); gl.uniform1i(u.uDT, 1);
    gl.uniform1i(u.uS, 0);
    gl.viewport(0, 0, N, N);
    for (let s = 0; s < steps; s++) {
      gl.uniform1f(u.uFirst, first && s === 0 ? 1 : 0);
      if (s === 1) gl.uniform4fv(u.uDrops, new Float32Array(16));
      useTexture(gl, 0, sim[simCur].tex);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sim[1 - simCur].fbo);
      drawFullscreen(gl);
      simCur = 1 - simCur;
    }
    obstCur = 1 - obstCur;
  }
  function packSim() {
    gl.useProgram(pPack.p);
    useTexture(gl, 0, sim[simCur].tex); gl.uniform1i(pPack.u.uS, 0); gl.uniform1f(pPack.u.uInv2Dx, 1 / (2 * dx));
    bindTarget(gl, simDisp); drawFullscreen(gl);
    gl.bindTexture(gl.TEXTURE_2D, simDisp.tex); gl.generateMipmap(gl.TEXTURE_2D);
  }
  function drawCaustics(t) {
    dbg('c-pre'); bindTarget(gl, caus);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); dbg('c-clear');
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(pCaus.p); dbg('c-prog');
    setField(pCaus); dbg('c-field');
    gl.uniform3f(pCaus.u.uL, lightPos[0], lightPos[1], lightPos[2]);
    gl.uniform1f(pCaus.u.uRng, CAUS_MESH); gl.uniform1f(pCaus.u.uMapHalf, CAUS_HALF);
    dbg('c-unif');
    gl.bindVertexArray(gridVAO);
    gl.drawElements(gl.TRIANGLES, M * M * 6, gl.UNSIGNED_INT, 0); dbg('c-draw');
    gl.bindVertexArray(null); gl.disable(gl.BLEND);
  }
  function blur(src, tmp, sx, sy) {
    gl.useProgram(pBlur.p);
    useTexture(gl, 0, src.tex); gl.uniform1i(pBlur.u.uSrc, 0); gl.uniform2f(pBlur.u.uStep, sx / src.w, 0);
    bindTarget(gl, tmp); drawFullscreen(gl);
    useTexture(gl, 0, tmp.tex); gl.uniform2f(pBlur.u.uStep, 0, sy / src.h);
    bindTarget(gl, src); drawFullscreen(gl);
  }

  const LIGHT_COL = [0.55, 0.88, 1.0].map((x) => x * 1.35);
  function renderFrame(target, c, cam, t) {

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    for (const [rt, mode, mirror] of [[uw, 0, false], [refl, 2, true]]) {
      bindTarget(gl, rt); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      fig.draw(mode, mirror, cam.vp, cam.eye, t, setField); dbg('fig' + mode);
    }
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);

    bindTarget(gl, hdr);
    gl.useProgram(pWater.p);
    const u = pWater.u;
    useTexture(gl, 0, uw.tex); gl.uniform1i(u.uUw, 0);
    useTexture(gl, 1, refl.tex); gl.uniform1i(u.uRefl, 1);
    useTexture(gl, 2, caus.tex); gl.uniform1i(u.uCaus, 2);
    useTexture(gl, 3, sand.tex); gl.uniform1i(u.uSand, 3);
    setField(pWater);
    gl.uniform3fv(u.uCam, cam.eye); gl.uniform3fv(u.uRight, cam.right); gl.uniform3fv(u.uUp, cam.up); gl.uniform3fv(u.uFwd, cam.fwd);
    gl.uniform2f(u.uTan, cam.tanX, cam.tanY);
    gl.uniform3fv(u.uLight, lightPos); gl.uniform3fv(u.uLightCol, LIGHT_COL);
    gl.uniform1f(u.uTime, t); gl.uniform1f(u.uCausHalf, CAUS_HALF);
    drawFullscreen(gl); dbg('waterpass');

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
    fig.draw(1, false, cam.vp, cam.eye, t, setField);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    dbg('above');

    gl.useProgram(pDown.p);
    useTexture(gl, 0, hdr.tex); gl.uniform1i(pDown.u.uSrc, 0); gl.uniform2f(pDown.u.uTexel, 1 / hdr.w, 1 / hdr.h); gl.uniform1f(pDown.u.uThr, 1.25);
    bindTarget(gl, b1); drawFullscreen(gl);
    blur(b1, b1b, 1.4, 1.4);
    gl.useProgram(pDown.p);
    useTexture(gl, 0, b1.tex); gl.uniform1i(pDown.u.uSrc, 0); gl.uniform2f(pDown.u.uTexel, 1 / b1.w, 1 / b1.h); gl.uniform1f(pDown.u.uThr, 0.0);
    bindTarget(gl, b2); drawFullscreen(gl);
    blur(b2, b2b, 1.6, 1.6);
    dbg('bloom');

    gl.useProgram(pFinal.p);
    useTexture(gl, 0, hdr.tex); gl.uniform1i(pFinal.u.uHdr, 0);
    useTexture(gl, 1, b1.tex); gl.uniform1i(pFinal.u.uB1, 1);
    useTexture(gl, 2, b2.tex); gl.uniform1i(pFinal.u.uB2, 2);
    gl.uniform1f(pFinal.u.uTime, t);
    bindTarget(gl, target); drawFullscreen(gl);
  }

  const el = (id) => document.getElementById(id);
  function bindUI() {
    if (!dom.ui) return;
    el('wa-shapes').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      [...el('wa-shapes').children].forEach((x) => x.classList.toggle('on', x === b));
      fig.setShape(Number(b.dataset.shape));
      S.drops.push([fig.pos[0], fig.pos[2], 0.45, -0.06]);
    });
  }
  bindUI();
  const pointOnView = (cam, d) => v3.add(cam.eye, v3.mul(d, S.grabDist / Math.max(0.1, v3.dot(d, cam.fwd))));
  function setGrabTarget(cam, d) {
    const p = pointOnView(cam, d);
    S.grabTarget = [clamp(p[0] + S.grabOff[0], ...BOUNDS.x), clamp(p[1] + S.grabOff[1], ...BOUNDS.y), clamp(p[2] + S.grabOff[2], ...BOUNDS.z)];
  }
  const stirAt = (cam, d, speed) => {
    const h = hitPlane(cam.eye, d, 0);
    if (h && Math.abs(h[0]) < SIM_SIZE * 0.42 && Math.abs(h[1]) < SIM_SIZE * 0.42 && S.drops.length < 10) S.drops.push([h[0], h[1], 0.15, -clamp(0.025 + speed * 0.0001, 0.025, 0.07)]);
    return h;
  };
  addEventListener('pointerdown', (ev) => {
    if (!visible || !camState || ev.target.closest('button, input, label, a')) return;
    const d = rayAt(camState, ev.clientX, ev.clientY);
    if (hitSphere(camState.eye, d, fig.pos, fig.radius)) {
      ev.preventDefault();
      S.grab = true; window.__showcaseGrab = true;
      S.grabDist = clamp(v3.dot(v3.sub(fig.pos, camState.eye), camState.fwd), 3.0, 16);
      const p = pointOnView(camState, d); S.grabOff = v3.sub(fig.pos, p); S.grabTarget = fig.pos.slice();
    } else {
      const h = stirAt(camState, d, 0);
      if (h) { S.stir = true; S.lastStir = h; S.drops.push([h[0], h[1], 0.14, -0.035]); }
    }
  });
  const release = () => {
    if (S.grab) fig.anchor = [fig.pos[0], fig.pos[2]];
    S.grab = false; S.grabTarget = null; S.stir = false; S.hover = false; window.__showcaseGrab = false; document.body.style.cursor = '';
  };
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  addEventListener('blur', release);
  addEventListener('pointermove', (ev) => {
    if (!visible || !camState) return;
    const d = rayAt(camState, ev.clientX, ev.clientY);
    if (S.grab) {
      setGrabTarget(camState, d);
      fig.impulse[0] = clamp(fig.impulse[0] + ev.movementX * 0.004, -2.5, 2.5);
      fig.impulse[1] = clamp(fig.impulse[1] + ev.movementY * 0.004, -2.5, 2.5);
      fig.impulse[5] = clamp(fig.impulse[5] - ev.movementX * 0.0015, -2.5, 2.5);
      document.body.style.cursor = 'grabbing';
    } else if (S.stir) {
      const h = hitPlane(camState.eye, d, 0);
      if (h) { const L = Math.hypot(h[0] - S.lastStir[0], h[1] - S.lastStir[1]); if (L > 0.12) { stirAt(camState, d, Math.hypot(ev.movementX, ev.movementY)); S.lastStir = h; } }
    } else {
      const over = hitSphere(camState.eye, d, fig.pos, fig.radius);
      if (over !== S.hover) { S.hover = over; document.body.style.cursor = over ? 'grab' : ''; }
    }
  });
  addEventListener('wheel', (ev) => {
    if (!S.grab || !camState) return;
    ev.preventDefault();
    S.grabDist = clamp(S.grabDist + ev.deltaY * 0.006, 3.0, 16);
    setGrabTarget(camState, rayAt(camState, ev.clientX, ev.clientY));
  }, { passive: false });

  const allProgs = () => [...ocean.programs, ...fig.programs, pSim, pPack, pDT, pCaus, pSand, pWater, pDown, pBlur, pFinal];
  return {
    governed: true,

    kick() { for (const p of allProgs()) void p.p; },
    prewarm() {
      const names = ['ocean-evolve', 'ocean-fft', 'ocean-pack', 'figure', 'sim', 'sim-pack', 'dT', 'caustic', 'sand', 'water', 'bloom-down', 'bloom-blur', 'final'];
      const progs = allProgs();
      const steps = progs.map((p, i) => () => {
        const t0 = performance.now(); void p.u; gl.getError();
        (window.__linkMs = window.__linkMs || []).push([names[i], Math.round(performance.now() - t0)]);
      });
      return [...steps, ...fig.warmShapes()];
    },
    render(target, c) {
      visible = c.cur === index && !c.busy;
      if (!visible && document.body.style.cursor && S.hover) { S.hover = false; document.body.style.cursor = ''; }
      const t = c.t, dt = clamp(c.dt || 0.016, 0.001, 0.05); curT = t;
      ensureTargets(c.w, c.h);
      if (!sandDone) { generateSand(); dbg('sand'); }
      const cam = camera(c); camState = cam;

      fig.update(t, dt, { forced: c.forced, grabTarget: S.grabTarget });
      fig.prepare(cam.eye);
      lightPos[0] = fig.pos[0]; lightPos[1] = fig.pos[1] + 0.9; lightPos[2] = fig.pos[2];

      if (t !== lastOceanT) { dbg('pre'); ocean.update(t); lastOceanT = t; dbg('ocean'); }

      const needSim = !c.forced || t !== lastSimT;
      if (needSim) {
        if (c.forced && !warmed) {
          warmed = true;
          const T0 = t - 3.0, F = 150;
          fig.update(T0, 0.016, { forced: true }); fig.prepare(cam.eye);
          drawObstacle(T0); obstCur = 1 - obstCur;
          for (let i = 1; i <= F; i++) {
            const ti = T0 + (i / F) * 3.0;
            fig.update(ti, 0.016, { forced: true }); fig.prepare(cam.eye);
            drawObstacle(ti); stepSim(2, true);
          }
          fig.update(t, dt, { forced: true }); fig.prepare(cam.eye);
        } else if (c.forced) {
          drawObstacle(t); stepSim(2, true);
        } else {
          simAcc += dt;
          const steps = Math.min(4, Math.floor(simAcc * 120)); simAcc -= steps / 120;
          if (steps > 0) { drawObstacle(t); stepSim(steps, true); }
        }
        dbg('sim'); packSim(); lastSimT = t; dbg('pack');
      }

      drawCaustics(t); dbg('caustics');
      renderFrame(target, c, cam, t); dbg('frame');

      if (!c.forced) {
        if (visible && !wasVisible) graceUntil = c.t + 0.8;
        wasVisible = visible;
        if (govern && visible && c.t > graceUntil) { const nv = gov.update(c.rawDt, c.t); if (nv != null) scale = nv; }
      }
    },
    _api: {
      TUNE, BOUNDS,

      rewarm() {
        for (const r of [...sim, dTex]) { gl.bindFramebuffer(gl.FRAMEBUFFER, r.fbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
        for (const r of obst) { gl.bindFramebuffer(gl.FRAMEBUFFER, r.fbo); gl.clearColor(0, 0, 0, -1); gl.clear(gl.COLOR_BUFFER_BIT); }
        warmed = false; lastSimT = -1e9; simCur = 0; obstCur = 0;
      },
      S, fig, ocean, get scale() { return scale; }, get perfAvg() { return gov.avg; }, gov,

      simStats() {
        const px = new Float32Array(N * N * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, sim[simCur].fbo); gl.readPixels(0, 0, N, N, gl.RGBA, gl.FLOAT, px);
        let mx = 0, ss = 0, am = 0; for (let i = 0; i < N * N; i++) { const h = px[i * 4]; if (Math.abs(h) > mx) { mx = Math.abs(h); am = i; } ss += h * h; }
        return { max: mx, rms: Math.sqrt(ss / (N * N)), at: [((am % N) / N - 0.5) * SIM_SIZE, (Math.floor(am / N) / N - 0.5) * SIM_SIZE] };
      },

      obstStats() {
        const px = new Float32Array(NO * NO * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, obst[1 - obstCur].fbo); gl.readPixels(0, 0, NO, NO, gl.RGBA, gl.FLOAT, px);
        let mx = -1e9, mn = 1e9, am = 0, an = 0, bad = 0;
        for (let i = 0; i < NO * NO; i++) { const v = px[i * 4 + 1] > 0.5 ? px[i * 4] + px[i * 4 + 3] : 0; if (!isFinite(v)) bad++; if (v > mx) { mx = v; am = i; } if (v < mn) { mn = v; an = i; } }
        const pos = (i) => [((i % NO) / NO - 0.5) * SIM_SIZE, (Math.floor(i / NO) / NO - 0.5) * SIM_SIZE];
        return { max: mx, at: pos(am), min: mn, minAt: pos(an), bad };
      },

      figScreen() {
        if (!camState) return null;
        const d = v3.sub(fig.pos, camState.eye), z = v3.dot(d, camState.fwd);
        return [(0.5 + 0.5 * v3.dot(d, camState.right) / z / camState.tanX) * innerWidth, (0.5 - 0.5 * v3.dot(d, camState.up) / z / camState.tanY) * innerHeight];
      },
    },
  };
}
