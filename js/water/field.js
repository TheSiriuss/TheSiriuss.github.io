export const FIELD = `
uniform sampler2D uOcA, uOcB, uSim;
uniform vec4 uOc;
uniform vec4 uSimR;
float waterField(vec2 xz, out vec2 s) {
  vec4 a = SMP(uOcA, xz * uOc.x);
  vec4 b = SMP(uOcB, xz * uOc.y + vec2(0.37, 0.61));
  vec2 q = (xz - uSimR.xy) * uSimR.z + 0.5;
  vec4 m = SMP(uSim, q);
  float win = 1.0 - rs(0.84, 1.0, max(abs(q.x - 0.5), abs(q.y - 0.5)) * 2.0);
  float h = a.x * uOc.z + b.x * uOc.w + m.x * win * uSimR.w;
  s = a.yz * uOc.z + b.yz * uOc.w + m.yz * win * uSimR.w;
  return h;
}
float waterH(vec2 xz) { vec2 s; return waterField(xz, s); }
`;
