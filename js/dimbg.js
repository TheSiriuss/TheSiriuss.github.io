import { program, FS_VS, drawFullscreen, bindTarget, useTexture } from './gl.js';
import { COMMON } from './glsl.js';

const FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uBg;
uniform vec2 uRes, uImg, uMouse;
uniform float uTime;
${COMMON}
void main() {
  vec2 uvi = coverUv(vUv, uRes, uImg);
  uvi = (uvi - 0.5) / 1.08 + 0.5 + uMouse * 0.012;
  vec3 col = textureLod(uBg, uvi, 2.2).rgb * vec3(0.46, 0.52, 0.55);
  vec2 q = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  col *= mix(0.40, 1.0, rs(1.25, 0.2, length(q)));
  col += (hash12(gl_FragCoord.xy + fract(uTime) * 61.7) - 0.5) * 0.026;
  o = vec4(col, 1.0);
}`;

export function createDimBg(gl) {
  const prog = program(gl, FS_VS, FS);
  return {
    draw(bg, c) {
      gl.useProgram(prog.p);
      useTexture(gl, 0, bg.tex); gl.uniform1i(prog.u.uBg, 0);
      gl.uniform2f(prog.u.uRes, c.w, c.h);
      gl.uniform2f(prog.u.uImg, bg.w, bg.h);
      gl.uniform2f(prog.u.uMouse, c.mouse[0], c.mouse[1]);
      gl.uniform1f(prog.u.uTime, c.t);
      drawFullscreen(gl);
    },
  };
}
