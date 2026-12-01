import { program, FS_VS, drawFullscreen, bindTarget, useTexture } from '../gl.js';
import { COMMON } from '../glsl.js';

export const DURATION = 1.9;
export const FADE = [0.0, 0.30, 0.62, 0.94];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

const FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uA, uB;
uniform float uAspect, uP, uTime;
uniform vec2 uC;
${COMMON}
void main() {
  vec2 asp = vec2(uAspect, 1.0);
  vec2 q = (vUv - uC) * asp;
  float r = length(q);
  vec2 dir = q / max(r, 1e-4);
  float far = length(max(uC, 1.0 - uC) * asp) * 1.06;
  float e = ease(uP);
  float d = r - e * far;
  float life = sin(3.14159265 * uP);
  float w = 0.05 + 0.04 * life;
  float band = exp(-pow(d / w, 2.0));
  vec3 col;
  for (int c = 0; c < 3; c++) {
    float k = 1.0 + 0.32 * float(c - 1);
    vec2 off = dir / asp * band * 0.038 * life * k;
    vec2 uvA = vUv - off;
    vec2 uvB = (vUv - uC) / (1.0 + 0.06 * (1.0 - e)) + uC + off;
    float a = texture(uA, clamp(uvA, 0.0, 1.0))[c] * mix(1.0, 0.70, e);
    float b = texture(uB, clamp(uvB, 0.0, 1.0))[c];
    col[c] = mix(a, b, rs(0.0045, -0.0045, d));
  }
  float rim = exp(-pow(d / 0.0034, 2.0));
  col += vec3(1.0, 0.84, 0.58) * rim * 0.42 * life;
  col += vec3(0.95, 0.72, 0.40) * exp(-max(-d, 0.0) / 0.10) * step(d, 0.0) * 0.06 * life;
  for (int i = 1; i <= 2; i++) {
    float fi = float(i);
    col += vec3(0.70, 0.86, 0.95) * exp(-pow((d + 0.11 * fi) / 0.0042, 2.0)) * 0.11 / fi * life;
  }
  col += (hash12(gl_FragCoord.xy + fract(uTime) * 61.7) - 0.5) * 0.012;
  o = vec4(col, 1.0);
}`;

function eyesCentre(c, bg) {
  const sc = Math.max(c.w / bg.w, c.h / bg.h), sw = bg.w * sc, sh = bg.h * sc;
  const ix = (0.681 - 0.5) * 1.06 + 0.5, iy = (0.838 - 0.5) * 1.06 + 0.5;
  return [clamp((ix * sw + 0.5 * (c.w - sw)) / c.w, 0.05, 0.95), clamp(1 - (iy * sh + 0.5 * (c.h - sh)) / c.h, 0.04, 0.96)];
}

export function createIris(gl, assets) {
  const prog = program(gl, FS_VS, FS);
  return {
    duration: DURATION, fade: FADE,
    render(target, texA, texB, p, c) {
      bindTarget(gl, target);
      gl.disable(gl.BLEND);
      gl.useProgram(prog.p);
      useTexture(gl, 0, texA); gl.uniform1i(prog.u.uA, 0);
      useTexture(gl, 1, texB); gl.uniform1i(prog.u.uB, 1);
      const e = assets && assets.bg ? eyesCentre(c, assets.bg) : [0.68, 0.1];
      gl.uniform2f(prog.u.uC, e[0], e[1]);
      gl.uniform1f(prog.u.uAspect, c.aspect);
      gl.uniform1f(prog.u.uP, p);
      gl.uniform1f(prog.u.uTime, c.t);
      drawFullscreen(gl);
    },
  };
}
