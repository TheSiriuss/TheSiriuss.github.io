import { program, FS_VS, drawFullscreen, bindTarget, useTexture } from '../gl.js';
import { COMMON } from '../glsl.js';
import { createFireflies } from '../fireflies.js';

const FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uBg;
uniform vec2 uRes, uImg, uMouse;
uniform float uTime, uEyes, uBlink;
${COMMON}

vec3 eyes(vec2 uvi) {
  vec3 acc = vec3(0.);
  for (int i = 0; i < 2; i++) {
    vec2 ec = vec2(0.668 + 0.026 * float(i), 0.838);
    vec2 d = (uvi - ec) * vec2(uImg.x / uImg.y, 1.0);
    float rx = 0.0125, ry = 0.0082 * (1.0 - uBlink * 0.93) + 0.0004;
    float e = length(vec2(d.x / rx, d.y / ry));
    float body = rs(1.0, 0.7, e);
    float slit = rs(0.26, 0.12, abs(d.x / rx)) * step(abs(d.y / ry), 0.96);
    vec3 amber = vec3(1.0, 0.74, 0.28);
    acc += amber * body * (1.0 - 0.88 * slit) * 1.15;
    acc += amber * exp(-dot(d, d) / (0.028 * 0.028)) * 0.20 * (1.0 - 0.6 * uBlink);
  }
  return acc * uEyes;
}

void main() {
  vec2 uvi = coverUv(vUv, uRes, uImg);
  float depth = rs(0.55, 1.0, uvi.y);
  uvi = (uvi - 0.5) / 1.06 + 0.5 + uMouse * vec2(0.014, 0.009) * (0.35 + 1.5 * depth);

  float sky = rs(0.70, 0.25, uvi.y);
  vec2 n = vec2(fbm(vec2(uvi.x * 2.5 + uTime * 0.015, uvi.y * 5.0)),
                fbm(vec2(uvi.x * 2.5 + 3.1, uvi.y * 5.0 + uTime * 0.012)));
  uvi += (n - 0.5) * 0.014 * sky;
  float grass = rs(0.68, 0.92, uvi.y);
  uvi.x += 0.0018 * sin(uvi.x * 55.0 + uTime * 1.4 + uvi.y * 30.0) * grass;

  vec3 col = texture(uBg, uvi).rgb;
  col *= 1.0 + 0.05 * sin(uTime * 0.3) * sky;
  col = mix(col, col * vec3(1.06, 1.0, 0.9), 0.5);
  col += eyes(uvi);

  vec2 q = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  col *= mix(0.5, 1.0, rs(1.2, 0.30, length(q)));
  col *= mix(0.6, 1.0, rs(0.0, 0.24, vUv.y));
  col += (hash12(gl_FragCoord.xy + fract(uTime) * 61.7) - 0.5) * 0.028;
  o = vec4(col, 1.0);
}`;

function blinkAt(t) {
  const P = 6.3, k = t % P;
  const one = (a) => { const x = (k - a) / 0.22; return x > 0 && x < 1 ? Math.sin(x * Math.PI) : 0; };
  return Math.max(one(2.4), one(2.95));
}

export function createPrologue(gl, assets) {
  const prog = program(gl, FS_VS, FS);
  const flies = createFireflies(gl, 64);
  return {
    render(target, c) {
      bindTarget(gl, target);
      gl.useProgram(prog.p);
      useTexture(gl, 0, assets.bg.tex);
      gl.uniform1i(prog.u.uBg, 0);
      gl.uniform2f(prog.u.uRes, c.w, c.h);
      gl.uniform2f(prog.u.uImg, assets.bg.w, assets.bg.h);
      gl.uniform2f(prog.u.uMouse, c.mouse[0], c.mouse[1]);
      gl.uniform1f(prog.u.uTime, c.t);
      gl.uniform1f(prog.u.uEyes, Math.min(1, Math.max(0, (c.t - 1.2) / 1.5)));
      gl.uniform1f(prog.u.uBlink, blinkAt(c.t));
      drawFullscreen(gl);
      flies.draw(c.t, c.aspect, 1, Math.max(1, c.h / 900));
    },
  };
}
