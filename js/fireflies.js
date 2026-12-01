import { program, rng } from './gl.js';

const VS = `#version 300 es
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 aA;
layout(location=2) in vec4 aB;
layout(location=3) in vec2 aC;
uniform float uTime, uAspect, uScale;
out vec2 vC; out float vPulse;
void main() {
  vec2 pos = vec2(aA.x + aB.x * sin(uTime * aB.z + aC.x), aA.y + aB.y * sin(uTime * aB.w + aC.y));
  vPulse = 0.55 + 0.45 * sin(uTime * 1.1 + aA.w * 3.0);
  float reach = aA.z * 4.2 * uScale;
  vec2 ndc = vec2(pos.x * 2.0 - 1.0, 1.0 - pos.y * 2.0);
  vec2 off = aCorner * reach * 2.0;
  gl_Position = vec4(ndc + vec2(off.x / uAspect, off.y), 0.0, 1.0);
  vC = aCorner;
}`;

const FS = `#version 300 es
precision highp float;
in vec2 vC; in float vPulse;
uniform float uAlpha;
out vec4 o;
void main() {
  float d2 = dot(vC, vC);
  if (d2 > 1.0) discard;
  float core = exp(-d2 * 26.0);
  float halo = exp(-d2 * 5.0) * 0.38;
  vec3 col = mix(vec3(1.0, 0.74, 0.32), vec3(1.0, 0.92, 0.62), core);
  o = vec4(col * (core + halo) * vPulse * uAlpha, 1.0);
}`;

export function createFireflies(gl, count = 64, seed = 2026) {
  const prog = program(gl, VS, FS);
  const r = rng(seed);
  const inst = new Float32Array(count * 10);
  for (let i = 0; i < count; i++) {
    const o = i * 10;
    inst[o] = 0.04 + r() * 0.92;
    inst[o + 1] = 0.52 + r() * 0.45;
    inst[o + 2] = (2.4 + r() * 2.6) / 900;
    inst[o + 3] = r() * 6.28;
    inst[o + 4] = 0.02 + r() * 0.05;
    inst[o + 5] = 0.008 + r() * 0.02;
    inst[o + 6] = 0.5 + r() * 1.2;
    inst[o + 7] = 0.4 + r() * 1.2;
    inst[o + 8] = r() * 6.28;
    inst[o + 9] = r() * 6.28;
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const ib = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, ib);
  gl.bufferData(gl.ARRAY_BUFFER, inst, gl.STATIC_DRAW);
  const stride = 40;
  [[1, 4, 0], [2, 4, 16], [3, 2, 32]].forEach(([loc, n, off]) => {
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride, off);
    gl.vertexAttribDivisor(loc, 1);
  });
  gl.bindVertexArray(null);

  return {

    draw(time, aspect, alpha = 1, scale = 1) {
      if (alpha <= 0.001) return;
      gl.useProgram(prog.p);
      gl.uniform1f(prog.u.uTime, time);
      gl.uniform1f(prog.u.uAspect, aspect);
      gl.uniform1f(prog.u.uScale, scale);
      gl.uniform1f(prog.u.uAlpha, alpha);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindVertexArray(vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
    },
  };
}
