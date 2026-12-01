import { COMMON } from '../glsl.js';

export const MOON_DIR = [0.36, 0.225, -0.91];
export const SKY = `${COMMON}
float hash13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
const vec3 MOON = normalize(vec3(${MOON_DIR.join(',')}));
const vec3 SUNAZ = normalize(vec3(-0.30, 0.0, -1.0));

vec3 skyBase(vec3 d) {
  float eh = clamp(d.y, 0.0, 1.0);
  vec3 c = mix(vec3(0.030, 0.066, 0.092), vec3(0.008, 0.026, 0.062), rs(0.0, 0.20, eh));
  c = mix(c, vec3(0.0015, 0.005, 0.020), rs(0.18, 0.90, eh));
  float az = max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-5), SUNAZ), 0.0);
  float hg = exp(-max(d.y, 0.0) * 8.5);
  vec3 glow = mix(vec3(0.92, 0.30, 0.09), vec3(1.0, 0.64, 0.30), pow(az, 8.0));
  c += glow * hg * (0.06 + 0.95 * pow(az, 3.0)) * 0.34;
  c += vec3(0.04, 0.10, 0.12) * exp(-abs(d.y) * 16.0) * 0.18;
  return c;
}
float stars(vec3 d, float t) {
  vec3 q = d * 72.0, id = floor(q), f = fract(q) - 0.5;
  float h = hash13(id);
  vec3 jit = vec3(hash13(id + 7.1), hash13(id + 13.7), hash13(id + 3.3)) - 0.5;
  float r = length(f - jit * 0.55);
  float tw = 0.72 + 0.28 * sin(t * (1.6 + h * 5.0) + h * 40.0);
  return step(0.972, h) * exp(-r * r * 300.0) * tw * (1.0 + 5.0 * step(0.994, h));
}
vec3 skyColor(vec3 d, float t, float moonOn) {
  vec3 c = skyBase(d);
  if (d.y > 0.0) {
    float m = dot(d, MOON);

    vec2 p = d.xz / (d.y + 0.10) * 1.05 + vec2(t * 0.010, t * 0.003);
    float cl = rs(0.50, 0.84, fbm(p)) * rs(0.0, 0.16, d.y);
    float az = max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-5), SUNAZ), 0.0);
    vec3 lit = mix(vec3(0.010, 0.022, 0.045), vec3(0.62, 0.27, 0.11), pow(az, 3.0) * exp(-d.y * 5.0))
             + vec3(0.40, 0.50, 0.70) * pow(max(m, 0.0), 22.0) * 0.50;
    float st = stars(d, t) * rs(0.02, 0.25, d.y) * (1.0 - cl);
    c += vec3(0.80, 0.88, 1.0) * st * 2.2;
    c = mix(c, lit + c * 0.30, cl * 0.70);
    if (moonOn > 0.5) {
      float disc = rs(0.99985, 0.99992, m);
      c = mix(c, vec3(1.0, 0.95, 0.84) * (4.2 + 0.9 * vnoise(d.xy * 700.0)), disc * (1.0 - cl * 0.5));
      c += vec3(0.62, 0.74, 1.0) * (pow(max(m, 0.0), 900.0) * 0.40 + pow(max(m, 0.0), 90.0) * 0.045);
    }
  }
  return c;
}
`;
