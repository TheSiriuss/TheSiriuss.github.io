import { program, FS_VS, drawFullscreen, bindTarget, useTexture, rng } from '../gl.js';
import { COMMON } from '../glsl.js';
import { createFireflies } from '../fireflies.js';

export const DURATION = 2.8;
const SWIRL = 6.5;

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function irisRadius(p) {
  const grow = Math.pow(sm(0.22, 0.46, p), 0.85);
  const shrink = Math.pow(1 - sm(0.60, 0.82, p), 0.85);
  return 1.35 * Math.min(grow, shrink);
}

export function closure(p) {
  if (p < 0.45 || p >= 0.60) return 0;
  if (p < 0.50) return (p - 0.45) / 0.05;
  if (p < 0.55) return 1;
  return 1 - (p - 0.55) / 0.05;
}
const catAlpha = (p) => sm(0.34, 0.44, p) * (1 - sm(0.62, 0.70, p));
const catScale = (p) => (0.80 + 0.20 * (1 - Math.pow(1 - sm(0.34, 0.50, p), 3))) * (1 + 0.07 * (1 - Math.pow(1 - sm(0.62, 0.72, p), 3)));

const COMPOSE_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uA, uB, uBg;
uniform vec2 uRes, uImg;
uniform float uAspect, uP, uTime, uIris, uSwA, uSwB, uCatA;
uniform vec2 uCat;
${COMMON}

vec3 swirlSample(sampler2D tex, vec2 q, float amt, float jitter) {
  float r = length(q);
  float fall = exp(-pow(r / 0.62, 2.0));
  vec3 acc = vec3(0.);
  const int N = 10;
  for (int i = 0; i < N; i++) {
    float k = (float(i) + jitter) / float(N);
    float th = amt * fall * (1.0 - 0.30 * k);
    float pull = 1.0 + 0.42 * abs(amt) / ${SWIRL.toFixed(1)} * fall * (1.0 - 0.2 * k);
    vec2 qq = rot(th) * q * pull;
    acc += texture(tex, mirror(qq / vec2(uAspect, 1.0) + 0.5)).rgb;
  }
  return acc / float(N);
}

void main() {
  vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
  float r = length(q);
  float ang = atan(q.y, q.x);
  float jit = hash12(gl_FragCoord.xy);

  vec3 scene = (uP < 0.52) ? swirlSample(uA, q, uSwA, jit) : swirlSample(uB, q, uSwB, jit);

  float edgeN = fbm(vec2(ang * 1.6 + uTime * 0.5, r * 3.0));
  float spiral = sin(ang * 3.0 - r * 9.0 + uP * 16.0);
  float rho = uIris * (1.0 + 0.085 * spiral + 0.11 * (edgeN - 0.5));
  float d = r - rho;
  float cover = 1.0 - rs(-0.012, 0.022, d);
  float open = rs(0.02, 0.16, uIris) * (1.0 - rs(1.05, 1.35, uIris));
  float rim = exp(-pow(d / 0.045, 2.0)) * open;
  float shade = exp(-pow(max(d, 0.0) / 0.32, 2.0)) * rs(0.02, 0.2, uIris);
  scene *= 1.0 - 0.6 * shade;

  vec2 uvi = coverUv(vUv, uRes, uImg);
  vec3 bg = texture(uBg, uvi).rgb;
  vec3 night = vec3(0.039, 0.086, 0.090);
  vec3 inner = mix(night, bg * vec3(0.9, 0.95, 0.9), 0.30);
  {
    float cs = 22.0;
    vec2 px = vUv * uRes, g = floor(px / cs);
    vec2 sp = (g + 0.15 + 0.7 * hash22(g)) * cs;
    float h = hash12(g + 7.7);
    float tw = 0.45 + 0.55 * sin(uTime * (1.2 + 3.0 * h) + h * 40.0);
    float star = step(0.90, h) * rs(1.9, 0.0, length(px - sp)) * clamp(tw, 0.0, 1.0);
    inner += vec3(0.94, 0.89, 0.77) * star * 0.75 * rs(0.30, 0.62, vUv.y);
  }
  vec2 gq = (q - uCat) * vec2(1.0, 1.08);
  float glow = exp(-dot(gq, gq) / (0.30 * 0.30));
  inner += vec3(1.0, 0.74, 0.32) * glow * 0.42 * uCatA;
  inner *= 0.65 + 0.35 * rs(1.3, 0.25, r);

  vec3 col = mix(scene, inner, cover);
  col += vec3(1.0, 0.66, 0.24) * rim * 0.62;
  col += (hash12(gl_FragCoord.xy + fract(uTime) * 61.7) - 0.5) * 0.028;
  o = vec4(col, 1.0);
}`;

const LEAF_VS = `#version 300 es
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 aA;
layout(location=2) in vec4 aB;
layout(location=3) in vec4 aC;
uniform float uP, uTime, uAspect, uLayer;
out vec2 vUv; out vec3 vCol; out float vFlip, vWarm, vSoft, vAlpha;

float sm(float a, float b, float x){ float t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
vec3 palette(float h) {
  if (h < 0.34) return vec3(0.06, 0.16, 0.10);
  if (h < 0.62) return vec3(0.15, 0.26, 0.11);
  if (h < 0.84) return vec3(0.52, 0.36, 0.09);
  return vec3(0.40, 0.12, 0.07);
}
void main() {
  if (abs(aC.w - uLayer) > 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float a = sm(0.02 + 0.18 * aB.x, 0.34 + 0.10 * aB.y, uP);
  float b = sm(0.56 + 0.10 * aB.z, 0.92 + 0.08 * aB.w, uP);
  float Rout2 = aA.y * 1.25 + 0.25;
  float R = mix(aA.y, aA.z, a * a * (3.0 - 2.0 * a));
  R = mix(R, Rout2, b * b);
  float wind = 2.0 * PI_ * (1.05 * uP + 1.5 * sm(0.08, 0.56, uP));
  float th = aA.x + aC.x * wind;
  float tumble = cos(aC.y + uTime * (1.3 + 2.2 * aB.x) + uP * 6.0);
  float fy = max(0.14, abs(tumble));

  float alpha = th + 1.5708 + 0.5 * sin(uTime * 1.7 + aC.y * 3.0) - 0.35 * (a - b);
  float s = aA.w;
  vec2 loc = vec2(aCorner.x * s, aCorner.y * s * 0.55 * fy);
  float ca = cos(alpha), sa = sin(alpha);
  vec2 rotd = vec2(loc.x * ca - loc.y * sa, loc.x * sa + loc.y * ca);
  vec2 pos = R * vec2(cos(th), sin(th)) + rotd;
  gl_Position = vec4(pos.x * 2.0 / uAspect, pos.y * 2.0, 0.0, 1.0);
  vUv = aCorner;
  vCol = palette(aC.z);
  vFlip = tumble;
  vWarm = exp(-R * R / 0.55);
  vSoft = (s > 0.14) ? 0.22 : 0.0;
  vAlpha = (s > 0.14) ? 0.88 : 1.0;
}`.replace(/PI_/g, '3.14159265');

const LEAF_FS = `#version 300 es
precision highp float;
in vec2 vUv; in vec3 vCol; in float vFlip, vWarm, vSoft, vAlpha;
out vec4 o;
${COMMON}
void main() {
  float x = vUv.x, y = vUv.y;
  float w = 0.5 * pow(max(1.0 - x * x, 0.0), 0.85) * (1.0 + 0.2 * x);
  float dd = abs(y) - w;
  float aa = fwidth(dd) + vSoft;
  float al = (1.0 - smoothstep(-aa, aa, dd)) * vAlpha;
  if (al < 0.01) discard;
  float mid = rs(0.04, 0.0, abs(y));
  float vv = abs(fract(x * 5.0 + abs(y) * 2.4) - 0.5);
  float vein = rs(0.09, 0.0, vv) * rs(0.0, 0.12, abs(y)) * rs(w, w * 0.4, abs(y)) ;
  float paint = vnoise(vUv * 16.0 + vCol.xy * 40.0);
  vec3 col = vCol * (0.85 + 0.30 * paint);
  col *= 1.0 - 0.32 * vein - 0.40 * mid;
  col *= 0.70 + 0.30 * rs(0.0, 0.3 * w + 0.001, -dd);
  bool under = vFlip < 0.0;
  if (under) col = col * vec3(0.8, 1.0, 0.8) * 1.08 + 0.05;
  col *= mix(0.55, 1.0, abs(vFlip));
  col = mix(col, col * vec3(1.7, 1.25, 0.75), vWarm * 0.6);
  col = mix(vec3(dot(col, vec3(0.3, 0.55, 0.15))), col, 0.82);
  if (vSoft > 0.0) col *= 0.55;
  o = vec4(col, al);
}`;

const SPR_VS = `#version 300 es
uniform vec4 uRect;
uniform vec2 uRes;
out vec2 vUv;
void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vec2 px = vec2(uRect.x + c.x * uRect.z, uRect.y + (1.0 - c.y) * uRect.w);
  gl_Position = vec4(px.x / uRes.x * 2.0 - 1.0, 1.0 - px.y / uRes.y * 2.0, 0.0, 1.0);
  vUv = vec2(c.x, 1.0 - c.y);
}`;
const SPR_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uTex; uniform float uAlpha;
void main() { o = texture(uTex, vUv) * uAlpha; }`;

const HEAD_W = 571, HEAD_H = 583, LID_X = 190, LID_Y = 261;

export function createVortex(gl, assets, quality = 2) {
  const compose = program(gl, FS_VS, COMPOSE_FS);
  const leaf = program(gl, LEAF_VS, LEAF_FS);
  const spr = program(gl, SPR_VS, SPR_FS);
  const flies = createFireflies(gl, 48, 7);

  const N = [1200, 2400, 4200][quality - 1] || 2400;
  const r = rng(1488);
  const data = new Float32Array(N * 12);
  for (let i = 0; i < N; i++) {
    const o = i * 12;

    const big = r() < 0.04, u = r();
    let orb, layer;
    if (big) { orb = 0.85 + r() * 0.5; layer = 1; }
    else if (u < 0.26) { orb = 0.20 + r() * 0.30; layer = 0; }
    else { orb = 0.58 + Math.pow(r(), 0.9) * 0.78; layer = r() < 0.2 ? 0 : 1; }
    data[o] = r() * Math.PI * 2;
    data[o + 1] = Math.max(1.2, orb + 0.3) + r() * 0.6;
    data[o + 2] = orb;
    data[o + 3] = big ? 0.15 + r() * 0.10 : 0.026 + Math.pow(r(), 1.6) * 0.062;
    data[o + 4] = r(); data[o + 5] = r(); data[o + 6] = r(); data[o + 7] = r();
    data[o + 8] = 0.75 + r() * 0.55;
    data[o + 9] = r() * 6.28;
    const h = r();
    data[o + 10] = h < 0.55 ? h * 0.62 / 0.55 : h;
    data[o + 11] = layer;
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const qb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, qb);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const ib = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, ib);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  for (let k = 0; k < 3; k++) {
    gl.enableVertexAttribArray(1 + k);
    gl.vertexAttribPointer(1 + k, 4, gl.FLOAT, false, 48, k * 16);
    gl.vertexAttribDivisor(1 + k, 1);
  }
  gl.bindVertexArray(null);

  function drawLeaves(layer, p, c) {
    gl.useProgram(leaf.p);
    gl.uniform1f(leaf.u.uP, p);
    gl.uniform1f(leaf.u.uTime, c.t);
    gl.uniform1f(leaf.u.uAspect, c.aspect);
    gl.uniform1f(leaf.u.uLayer, layer);
    gl.bindVertexArray(vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N);
    gl.bindVertexArray(null);
  }

  function drawSprite(tex, left, top, w, h, alpha, c) {
    gl.useProgram(spr.p);
    useTexture(gl, 0, tex);
    gl.uniform1i(spr.u.uTex, 0);
    gl.uniform4f(spr.u.uRect, left, top, w, h);
    gl.uniform2f(spr.u.uRes, c.w, c.h);
    gl.uniform1f(spr.u.uAlpha, alpha);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  return {
    duration: DURATION, fade: [0.02, 0.22, 0.80, 0.98],

    render(target, texA, texB, p, c) {
      bindTarget(gl, target);
      gl.disable(gl.BLEND);

      const fit = Math.min(c.w / HEAD_W, (c.h * 0.74) / HEAD_H);
      const sc = catScale(p);
      const catW = HEAD_W * fit * sc, catH = HEAD_H * fit * sc;
      const cx = c.w / 2, cy = c.h * 0.44;
      const left = cx - catW / 2, top = cy - catH / 2;
      const ca = catAlpha(p);

      const e = (x) => Math.pow(Math.min(1, Math.max(0, x)), 1.15);
      const swA = SWIRL * (p < 0.5 ? sm(0, 0.5, p) : 1);
      const swB = -SWIRL * (1 - sm(0.5, 1.0, p));

      gl.useProgram(compose.p);
      useTexture(gl, 0, texA); gl.uniform1i(compose.u.uA, 0);
      useTexture(gl, 1, texB); gl.uniform1i(compose.u.uB, 1);
      useTexture(gl, 2, assets.bg.tex); gl.uniform1i(compose.u.uBg, 2);
      gl.uniform2f(compose.u.uRes, c.w, c.h);
      gl.uniform2f(compose.u.uImg, assets.bg.w, assets.bg.h);
      gl.uniform1f(compose.u.uAspect, c.aspect);
      gl.uniform1f(compose.u.uP, p);
      gl.uniform1f(compose.u.uTime, c.t);
      gl.uniform1f(compose.u.uIris, irisRadius(p));
      gl.uniform1f(compose.u.uSwA, swA);
      gl.uniform1f(compose.u.uSwB, swB);
      gl.uniform1f(compose.u.uCatA, ca);
      gl.uniform2f(compose.u.uCat, 0, (0.5 - 0.44));
      drawFullscreen(gl);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      drawLeaves(0, p, c);

      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (ca > 0.001) {
        drawSprite(assets.cat.tex, left, top, catW, catH, ca, c);
        const cl = closure(p);
        const step = cl < 0.15 ? 0 : cl < 0.55 ? 1 : cl < 0.86 ? 2 : 3;
        if (step > 0) {
          const k = catW / HEAD_W, lid = assets.lids[step - 1];
          drawSprite(lid.tex, left + LID_X * k, top + LID_Y * k, lid.w * k, lid.h * k, ca, c);
        }
      }

      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      drawLeaves(1, p, c);

      flies.draw(c.t, c.aspect, Math.min(1, irisRadius(p) * 1.4), Math.max(1, c.h / 900));
      gl.disable(gl.BLEND);
    },
  };
}
