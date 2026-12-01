import { rng } from './gl.js';

export const RAMP = ' .:-=+*#%@';
const cache = new WeakMap();

export function glyphAtlas(gl, chars = RAMP) {
  if (!cache.has(gl)) cache.set(gl, new Map());
  const byChars = cache.get(gl);
  if (byChars.has(chars)) return byChars.get(chars);
  const n = chars.length, cw = 40, ch = 64;
  const c = document.createElement('canvas');
  c.width = n * cw; c.height = ch;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff';
  g.font = `700 ${Math.round(ch * 0.8)}px "DejaVu Sans Mono", ui-monospace, Menlo, Consolas, monospace`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < n; i++) g.fillText(chars[i], i * cw + cw / 2, ch / 2 + 3);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const a = { tex, n, aspect: cw / ch };
  byChars.set(chars, a);
  return a;
}

export const GLYPH_GLSL = `
uniform sampler2D uAtlas; uniform float uGlyphN;
float glyphCov(int idx, vec2 lu) {
  return texture(uAtlas, vec2((float(idx) + clamp(lu.x, 0.05, 0.95)) / uGlyphN, 1.0 - clamp(lu.y, 0.05, 0.95))).r;
}

vec3 tierColor(vec3 c, float lv) {
  float lum = dot(c, vec3(.3, .55, .15));
  vec3 mono = vec3(1.0, 0.74, 0.34) * lum * 1.6;
  vec3 q = floor(c * lv + 0.5) / lv;
  return mix(mono, q * 1.25, rs(1.5, 3.0, lv));
}

vec3 glyphCell(vec3 c, vec2 lu, float lv) {
  float lum = dot(c, vec3(.3, .55, .15));
  int idx = int(floor(pow(clamp(lum * 1.7, 0.0, 1.0), 1.25) * (uGlyphN - 1.0) + 0.5));
  return c * 0.10 + tierColor(c * 1.35 + 0.05, lv) * glyphCov(idx, lu);
}
vec3 avgCell(sampler2D t, vec2 cuv, vec2 hs) {
  return 0.25 * (texture(t, cuv + vec2(-hs.x, -hs.y)).rgb + texture(t, cuv + vec2(hs.x, -hs.y)).rgb
               + texture(t, cuv + vec2(-hs.x, hs.y)).rgb + texture(t, cuv + vec2(hs.x, hs.y)).rgb);
}
`;
