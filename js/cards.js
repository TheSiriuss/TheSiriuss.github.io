import { program, useTexture } from './gl.js';
import { COMMON } from './glsl.js';

const PAD = 46;

const VS = `#version 300 es
uniform vec4 uRect;
uniform vec2 uRes, uTilt;
uniform float uLift;
out vec2 vPos;
void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vec2 half_ = uRect.zw * 0.5 * uLift + vec2(${PAD}.0);
  vec2 local = (c - 0.5) * 2.0 * half_;
  vPos = local / uLift;
  float ca = cos(uTilt.x), sa = sin(uTilt.x), cb = cos(uTilt.y), sb = sin(uTilt.y);
  vec3 p = vec3(local, 0.0);
  p = vec3(p.x * ca + p.z * sa, p.y, -p.x * sa + p.z * ca);
  p = vec3(p.x, p.y * cb - p.z * sb, p.y * sb + p.z * cb);
  float persp = 1500.0 / (1500.0 - p.z);
  vec2 px = vec2(uRect.x + p.x * persp, uRect.y - p.y * persp);
  gl_Position = vec4(px.x / uRes.x * 2.0 - 1.0, 1.0 - px.y / uRes.y * 2.0, 0.0, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
in vec2 vPos; out vec4 o;
uniform sampler2D uA, uB;
uniform vec2 uSize;
uniform float uMix, uRadius, uGlow, uTime, uCells, uSheen, uRim;
${COMMON}
float sdRound(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
  float d = sdRound(vPos, uSize * 0.5, uRadius);
  float shadow = exp(-max(d, 0.0) / ${(PAD * 0.33).toFixed(1)}) * 0.55;
  vec2 uv = vec2(vPos.x / uSize.x + 0.5, 0.5 - vPos.y / uSize.y);
  vec2 cell = floor(uv * uCells * vec2(uSize.x / uSize.y, 1.0));
  float pick = step(hash12(cell + 3.1), uMix);
  vec3 col = mix(texture(uA, uv).rgb, texture(uB, uv).rgb, pick);

  float band = fract(uv.x * 0.9 - uv.y * 0.4 - uTime * 0.06);
  col += vec3(1.0, 0.82, 0.55) * rs(0.04, 0.0, abs(band - 0.5) - 0.46) * 0.05 * uSheen;
  float inside = 1.0 - rs(-1.0, 1.0, d);
  float rim = rs(-3.0, -0.5, d) * (1.0 - rs(-0.5, 1.0, d)) * uRim;
  vec3 rimCol = mix(vec3(0.94, 0.70, 0.36) * 0.55, vec3(1.0, 0.8, 0.5), uGlow);
  vec3 glow = vec3(1.0, 0.72, 0.34) * exp(-max(d, 0.0) / 14.0) * 0.22 * uGlow * (1.0 - inside);
  vec3 rgb = col * inside + rimCol * rim * (0.5 + 0.7 * uGlow) + glow;
  float a = clamp(inside + rim * 0.9 + shadow * (1.0 - inside) + length(glow) * 0.6, 0.0, 1.0);
  o = vec4(rgb, a);
}`;

export function createCards(gl) {
  const prog = program(gl, VS, FS);
  return {

    draw(card, W, H, t) {
      gl.useProgram(prog.p);
      useTexture(gl, 0, card.texA); gl.uniform1i(prog.u.uA, 0);
      useTexture(gl, 1, card.texB || card.texA); gl.uniform1i(prog.u.uB, 1);
      gl.uniform4f(prog.u.uRect, card.x, card.y, card.w, card.h);
      gl.uniform2f(prog.u.uRes, W, H);
      gl.uniform2f(prog.u.uTilt, card.tilt[0], card.tilt[1]);
      gl.uniform1f(prog.u.uLift, card.lift);
      gl.uniform2f(prog.u.uSize, card.w, card.h);
      gl.uniform1f(prog.u.uMix, card.mix || 0);
      gl.uniform1f(prog.u.uRadius, card.radius || 14);
      gl.uniform1f(prog.u.uGlow, card.glow || 0);
      gl.uniform1f(prog.u.uTime, t);
      gl.uniform1f(prog.u.uCells, card.cells || 40);
      gl.uniform1f(prog.u.uSheen, card.sheen === undefined ? 1 : card.sheen);
      gl.uniform1f(prog.u.uRim, card.rim === undefined ? 1 : card.rim);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND);
    },
  };
}
