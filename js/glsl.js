export const COMMON = `
const float PI = 3.14159265359;
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.7); a *= .5; } return s; }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float rs(float a, float b, float x){ float t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
float ease(float x){ x = clamp(x, 0., 1.); return x * x * (3. - 2. * x); }

vec2 coverUv(vec2 s, vec2 res, vec2 img){
  float sc = max(res.x / img.x, res.y / img.y);
  vec2 size = img * sc;
  vec2 px = vec2(s.x * res.x, (1. - s.y) * res.y);
  return (px - .5 * (res - size)) / size;
}
vec2 mirror(vec2 uv){ return 1. - abs(1. - mod(uv, 2.)); }
`;
