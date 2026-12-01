import { program, FS_VS, drawFullscreen, bindTarget, useTexture } from '../gl.js';
import { COMMON } from '../glsl.js';

export const DURATION = 1.8;
export const FADE = [0.0, 0.24, 0.74, 0.96];

const FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uA, uB;
uniform float uAspect, uP, uTime;
${COMMON}
void main() {
  vec2 asp = vec2(uAspect, 1.0);
  vec2 q = (vUv - 0.5) * asp;
  float e = ease(uP);
  float th = mix(0.62, -0.30, e);
  vec2 n = vec2(cos(th), sin(th));
  float R = 0.5 * (abs(n.x) * uAspect + abs(n.y)) + 0.24;
  float pos = mix(-R, R, e);
  float s = dot(q, n) - pos;
  float w = 0.006 + 0.12 * sin(3.14159265 * uP);

  vec3 col;
  for (int c = 0; c < 3; c++) {
    float k = 1.0 + 0.55 * float(c);
    float u = clamp(s / w, -1.0, 1.0);
    float inBand = 1.0 - rs(w, w * 1.2, abs(s));
    vec2 dq = n * (-u * (1.0 - abs(u)) * 0.9 * w * k) * inBand;
    vec2 uv = (q + dq) / asp + 0.5;
    float sc = dot(q + dq, n) - pos;
    float m = rs(-0.005, 0.005, sc);
    col[c] = mix(texture(uB, mirror(uv))[c], texture(uA, mirror(uv))[c], m);
  }
  float band = 1.0 - rs(w * 0.9, w * 1.1, abs(s));
  col = mix(col, col * vec3(0.78, 0.95, 1.05) + vec3(0.02, 0.07, 0.09), band * 0.7);

  float edge = exp(-pow((abs(s) - w) / 0.0045, 2.0));
  col += vec3(0.80, 0.95, 1.0) * edge * 0.55 * smoothstep(0.0, 0.08, uP) * (1.0 - smoothstep(0.92, 1.0, uP));
  for (int i = 1; i <= 3; i++) {
    float fi = float(i);
    float tr = exp(-pow((s + w + 0.11 * fi) / 0.0028, 2.0));
    col += vec3(0.55, 0.85, 0.95) * tr * 0.32 / fi * rs(0.04, 0.2, uP) * (1.0 - rs(0.85, 1.0, uP));
  }
  col += vec3(1.0, 0.80, 0.50) * exp(-pow(s / 0.004, 2.0)) * 0.30 * sin(3.14159265 * uP);
  col += (hash12(gl_FragCoord.xy + fract(uTime) * 61.7) - 0.5) * 0.02;
  o = vec4(col, 1.0);
}`;

export function createSlice(gl) {
  const prog = program(gl, FS_VS, FS);
  return {
    duration: DURATION, fade: FADE,
    render(target, texA, texB, p, c) {
      bindTarget(gl, target);
      gl.disable(gl.BLEND);
      gl.useProgram(prog.p);
      useTexture(gl, 0, texA); gl.uniform1i(prog.u.uA, 0);
      useTexture(gl, 1, texB); gl.uniform1i(prog.u.uB, 1);
      gl.uniform1f(prog.u.uAspect, c.aspect);
      gl.uniform1f(prog.u.uP, p);
      gl.uniform1f(prog.u.uTime, c.t);
      drawFullscreen(gl);
    },
  };
}
