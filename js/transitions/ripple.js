import { program, FS_VS, drawFullscreen, bindTarget, useTexture } from '../gl.js';
import { COMMON } from '../glsl.js';

export const DURATION = 2.4;
export const FADE = [0.0, 0.2, 0.72, 0.92];

const FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uA, uB;
uniform float uAspect, uP, uTime;
${COMMON}
const int NF = 3, NE = 9;

uniform vec4 uRing[NF * NE];
uniform vec4 uFish[NF];

vec4 koi(vec2 q, vec2 P, float h, float seed, float t, bool full) {
  vec2 d = q - P;
  float c = cos(h), s = sin(h);
  vec2 l = vec2(c * d.x + s * d.y, -s * d.x + c * d.y);
  float L = 0.34;
  float tt = l.x / L + 0.5;
  float amp = 0.20 * L * pow(clamp(1.0 - tt, 0.0, 1.0), 1.7);
  float yl = l.y - amp * sin(9.0 * tt - t * 8.0 + seed * 6.0);
  float prof = pow(max(sin(3.14159265 * pow(clamp(tt, 0.0, 1.0), 0.78)), 0.0), 0.85);
  float w = 0.105 * L * prof * (0.72 + 0.45 * rs(0.0, 0.7, tt));
  float body = (tt > 0.0 && tt < 1.0) ? w - abs(yl) : -1.0;
  float aa = 0.0016;
  float mBody = rs(-aa, aa, body);

  float fw = 0.20 * L * rs(0.14, -0.20, tt) * (0.4 + 0.6 * sin(t * 9.0 + seed * 3.0) * 0.4 + 0.6);
  float fin = (tt < 0.14 && tt > -0.22) ? fw - abs(yl) : -1.0;
  float mFin = rs(-aa, aa, fin) * 0.62;

  float flap = 0.35 * sin(t * 5.0 + seed * 4.0);
  float mPec = 0.0;
  for (int sg = -1; sg <= 1; sg += 2) {
    vec2 fp = vec2((tt - 0.64) * L, yl - float(sg) * (w * 1.05));
    vec2 rr = rot(float(sg) * (0.7 + flap)) * fp;
    mPec = max(mPec, rs(1.0, 0.82, length(rr / vec2(0.075 * L, 0.028 * L))) * 0.8);
  }
  float m = max(mBody, max(mFin, mPec));
  if (!full || m < 0.002) return vec4(0.0, 0.0, 0.0, m);

  float n = fbm(vec2(tt * 4.5 + seed * 11.0, yl / L * 6.5 + seed * 3.0));
  vec3 base = vec3(0.96, 0.93, 0.86);
  vec3 red = mix(vec3(0.95, 0.30, 0.10), vec3(0.98, 0.52, 0.15), hash12(vec2(seed, 1.0)));
  vec3 col = mix(base, red, rs(0.50, 0.57, n));
  if (seed > 1.5) col = mix(col, vec3(0.06, 0.05, 0.05), rs(0.66, 0.70, fbm(vec2(tt * 7.0, yl / L * 9.0) + 4.0)) * mBody);
  col *= 0.70 + 0.42 * (1.0 - clamp(abs(yl) / max(w, 1e-3), 0.0, 1.0));
  col = mix(col, vec3(0.97, 0.80, 0.62), max(mFin, mPec) * (1.0 - mBody) * 0.8);
  float eye = rs(0.0075 * L, 0.004 * L, length(vec2(tt - 0.89, (abs(yl) - 0.5 * w) / L)));
  col = mix(col, vec3(0.03), eye * mBody);
  return vec4(col, m);
}

void main() {
  vec2 asp = vec2(uAspect, 1.0);
  vec2 q = (vUv - 0.5) * asp;
  float mask = 0.0;
  vec2 disp = vec2(0.0);
  float spec = 0.0, band = 0.0;
  for (int k = 0; k < NF * NE; k++) {
    vec4 rg = uRing[k];
    if (rg.z < 0.0) continue;
    vec2 dq = q - rg.xy;
    float r = length(dq), R = rg.z, age = rg.w;
    float x = r - R;
    mask = max(mask, 1.0 - rs(R * 0.78, R * 0.98, r));
    if (x > 0.62) continue;
    band += exp(-x * x / 0.0484) * exp(-age * 1.2) * 0.25;
    if (abs(x) < 0.20) {
      float env = exp(-x * x / 0.002025) * exp(-age * 1.4);
      float ph = x * 62.0;
      disp += dq / max(r, 1e-3) * env * sin(ph);
      spec += env * max(cos(ph), 0.0);
    }
  }
  mask = max(mask, rs(0.90, 1.0, uP));
  float calm = 1.0 - rs(0.55, 1.0, uP);
  vec2 off = disp * 0.020 * calm / asp;
  vec3 a = texture(uA, mirror(vUv + off)).rgb;
  vec3 b = texture(uB, mirror(vUv + off * 0.7)).rgb;
  vec3 col = mix(a, b, mask);
  col = mix(col, col * vec3(0.80, 0.97, 1.06), clamp(band, 0.0, 0.7) * (1.0 - rs(0.30, 0.92, uP)));
  col += vec3(0.80, 0.94, 1.0) * clamp(spec, 0.0, 1.5) * 0.10 * (1.0 - rs(0.6, 0.95, uP));

  float sh = 0.0;
  vec4 fk[NF];
  for (int i = 0; i < NF; i++) {
    vec4 F = uFish[i];
    vec2 d = q - F.xy;
    fk[i] = vec4(0.0);
    if (dot(d, d) > 0.1156) continue;
    fk[i] = koi(q, F.xy, F.z, F.w, uTime, true);
    sh = max(sh, koi(q - vec2(0.018, -0.032), F.xy, F.z, F.w, uTime, false).a);
  }
  col *= 1.0 - 0.38 * sh;
  for (int i = 0; i < NF; i++) col = mix(col, fk[i].rgb, fk[i].a);
  col += (hash12(gl_FragCoord.xy + fract(uTime) * 61.7) - 0.5) * 0.02;
  o = vec4(col, 1.0);
}`;

const NF = 3, NE = 9;

function fishPos(i, s, a) {
  let p0, p1, amp, fr, ph;
  if (i === 0) { p0 = [-0.66 * a, -0.30]; p1 = [0.66 * a, 0.18]; amp = 0.10; fr = 1.5; ph = 0.3; }
  else if (i === 1) { p0 = [0.66 * a, 0.28]; p1 = [-0.66 * a, -0.10]; amp = 0.12; fr = 1.2; ph = 2.1; }
  else { p0 = [-0.20 * a, -0.74]; p1 = [0.22 * a, 0.74]; amp = 0.14; fr = 1.1; ph = 4.0; }
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1], len = Math.hypot(dx, dy);
  const k = amp * Math.sin(6.2831853 * fr * s + ph) * Math.sin(3.14159 * Math.min(1, Math.max(0, s)));
  return [p0[0] + dx * s - dy / len * k, p0[1] + dy * s + dx / len * k];
}
const sOf = (i, p) => Math.min(1.08, Math.max(-0.08, p * 1.25 - 0.06 - 0.07 * i));

export function createRipple(gl) {
  const prog = program(gl, FS_VS, FS);
  const ring = new Float32Array(NF * NE * 4), fish = new Float32Array(NF * 4);
  return {
    duration: DURATION, fade: FADE,
    render(target, texA, texB, p, c) {
      const a = c.aspect;
      for (let i = 0; i < NF; i++) {
        for (let j = 0; j < NE; j++) {
          const te = j / NE * 0.80 + 0.03 * i, o = (i * NE + j) * 4;
          if (p <= te) { ring[o + 2] = -1; continue; }
          const pos = fishPos(i, sOf(i, te), a), age = p - te;
          ring[o] = pos[0]; ring[o + 1] = pos[1]; ring[o + 2] = age * 1.55 + 0.02; ring[o + 3] = age;
        }
        const s = sOf(i, p), P = fishPos(i, s, a), Q = fishPos(i, s + 0.01, a);
        fish[i * 4] = P[0]; fish[i * 4 + 1] = P[1]; fish[i * 4 + 2] = Math.atan2(Q[1] - P[1], Q[0] - P[0]); fish[i * 4 + 3] = i * 1.7 + 0.5;
      }
      bindTarget(gl, target);
      gl.disable(gl.BLEND);
      gl.useProgram(prog.p);
      useTexture(gl, 0, texA); gl.uniform1i(prog.u.uA, 0);
      useTexture(gl, 1, texB); gl.uniform1i(prog.u.uB, 1);
      gl.uniform1f(prog.u.uAspect, a);
      gl.uniform1f(prog.u.uP, p);
      gl.uniform1f(prog.u.uTime, c.t);
      gl.uniform4fv(prog.u.uRing, ring);
      gl.uniform4fv(prog.u.uFish, fish);
      drawFullscreen(gl);
    },
  };
}
