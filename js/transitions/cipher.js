import { program, FS_VS, drawFullscreen, bindTarget, useTexture } from '../gl.js';
import { COMMON } from '../glsl.js';
import { glyphAtlas, GLYPH_GLSL } from '../glyphs.js';

export const DURATION = 2.4;
export const FADE = [0.0, 0.16, 0.82, 0.98];
const HEX = '0123456789ABCDEF';

const FS = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv; out vec4 o;
uniform sampler2D uA, uB;
uniform vec2 uRes;
uniform float uP, uTime, uCell;
${COMMON}
${GLYPH_GLSL}
const uint KEY = 0x9e3779b1u;
uint hashu(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }

ivec2 source(ivec2 d, int k, ivec2 g) {
  ivec2 p = d;
  for (int r = 3; r >= 0; r--) {
    if (r >= k) continue;
    int span = (r == 0) ? 3 : (r == 1) ? 9 : (r == 2) ? 45 : 100000;
    int hy = int(hashu(uint(p.x) * 2654435761u + uint(r * 2 + 1) + KEY) % uint(min(span, g.y)));
    p.y = (p.y - hy + g.y) % g.y;
    int hx = int(hashu(uint(p.y) * 40503u + uint(r * 2) + KEY) % uint(min(span, g.x)));
    p.x = (p.x - hx + g.x) % g.x;
  }
  return p;
}

void main() {
  vec2 cell = vec2(uCell * 0.62, uCell);
  ivec2 g = ivec2(ceil(uRes / cell));
  vec2 px = vUv * uRes;
  ivec2 d = ivec2(floor(px / cell));
  vec2 lu = fract(px / cell);
  float r1 = hash12(vec2(d)), r2 = hash12(vec2(d) + 17.3);
  bool second = uP >= 0.5;
  float tA = 0.03 + 0.12 * r1, tB = 0.54 + 0.12 * r2;
  int kA = min(4, int(floor(4.0 * rs(tA, tA + 0.30, uP))));
  int kB = 4 - min(4, int(floor(4.0 * rs(tB, tB + 0.30, uP))));
  int k = second ? kB : kA;

  vec3 col;
  if (k == 0) {
    col = second ? texture(uB, vUv).rgb : texture(uA, vUv).rgb;
  } else {
    ivec2 sc = source(d, k, g);
    vec2 suv = (vec2(sc) + 0.5) * cell / uRes;
    vec2 hs = 0.25 * cell / uRes;
    vec3 c = second ? avgCell(uB, suv, hs) : avgCell(uA, suv, hs);
    float lum = dot(c, vec3(0.3, 0.55, 0.15));
    int byte_ = int(clamp(lum * 1.6, 0.0, 1.0) * 255.0);
    int nib = (((d.x + d.y) & 1) == 0) ? (byte_ >> 4) : (byte_ & 15);
    float cov = glyphCov(nib, lu);
    vec3 ink = mix(vec3(0.30, 0.86, 0.92), vec3(1.0, 0.72, 0.30), hash12(vec2(sc) * 0.37 + float(k)));
    float inten = 0.30 + 0.70 * clamp(lum * 1.8, 0.0, 1.0);
    col = vec3(0.012, 0.035, 0.045) + c * 0.07 + ink * cov * inten;
    col += vec3(0.4, 0.9, 1.0) * cov * 0.4 * (1.0 - rs(0.0, 0.5, abs(uP - 0.5)));
  }

  float band = rs(0.28, 0.40, uP) * (1.0 - rs(0.60, 0.72, uP));
  if (d.y == g.y / 2 && band > 0.0) {
    int idx = int(floor(hash12(vec2(float(d.x) + floor(uTime * 9.0), 5.0)) * 16.0));
    float cov = glyphCov(idx, lu);
    col = mix(col, vec3(0.02, 0.04, 0.05) + vec3(1.0, 0.78, 0.40) * cov * 1.3, band);
  }
  col += (hash12(gl_FragCoord.xy + fract(uTime) * 61.7) - 0.5) * 0.02;
  o = vec4(col, 1.0);
}`;

export function createCipher(gl) {
  const prog = program(gl, FS_VS, FS);
  const atlas = glyphAtlas(gl, HEX);
  return {
    duration: DURATION, fade: FADE,
    render(target, texA, texB, p, c) {
      bindTarget(gl, target);
      gl.disable(gl.BLEND);
      gl.useProgram(prog.p);
      useTexture(gl, 0, texA); gl.uniform1i(prog.u.uA, 0);
      useTexture(gl, 1, texB); gl.uniform1i(prog.u.uB, 1);
      useTexture(gl, 2, atlas.tex); gl.uniform1i(prog.u.uAtlas, 2);
      gl.uniform1f(prog.u.uGlyphN, atlas.n);
      gl.uniform2f(prog.u.uRes, c.w, c.h);
      gl.uniform1f(prog.u.uP, p);
      gl.uniform1f(prog.u.uTime, c.t);
      gl.uniform1f(prog.u.uCell, Math.max(12, c.h / 52));
      drawFullscreen(gl);
    },
  };
}
