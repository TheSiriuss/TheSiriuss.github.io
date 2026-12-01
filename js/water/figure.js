import { lazyProgram as program } from '../gl.js';
import { SKY } from './sky.js';
import { FIELD } from './field.js';

const TAU = Math.PI * 2, D4 = 3.0;
const PLANES = [[0, 3], [1, 3], [2, 3], [0, 1], [0, 2], [1, 2]];

const dot4 = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3];
const unit4 = (v) => { const l = Math.hypot(v[0], v[1], v[2], v[3]) || 1; return [v[0] / l, v[1] / l, v[2] / l, v[3] / l]; };
const orth4 = (v, against) => { let r = v.slice(); for (const a of against) { const d = dot4(r, a); r = [r[0] - d * a[0], r[1] - d * a[1], r[2] - d * a[2], r[3] - d * a[3]]; } return r; };

function tubeMesh(c, n1, n2, nv, radius, name) {
  const nu = c.length, P = new Float32Array(nu * nv * 4);
  let maxR = 0;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const v = (j / nv) * TAU, cv = Math.cos(v), sv = Math.sin(v), o = (i * nv + j) * 4;
    for (let d = 0; d < 4; d++) P[o + d] = c[i][d] + radius * (cv * n1[i][d] + sv * n2[i][d]);
    maxR = Math.max(maxR, Math.hypot(P[o], P[o + 1], P[o + 2], P[o + 3]));
  }
  const inv = 1 / maxR; for (let k = 0; k < P.length; k++) P[k] *= inv;
  const stride = 14, V = new Float32Array(nu * nv * stride);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const o = (i * nv + j) * 4, ip = ((i + 1) % nu) * nv + j, im = ((i + nu - 1) % nu) * nv + j, jp = i * nv + (j + 1) % nv, jm = i * nv + (j + nv - 1) % nv;
    const w = (i * nv + j) * stride;
    for (let d = 0; d < 4; d++) {
      V[w + d] = P[o + d];
      V[w + 4 + d] = P[ip * 4 + d] - P[im * 4 + d];
      V[w + 8 + d] = P[jp * 4 + d] - P[jm * 4 + d];
    }
    V[w + 12] = i / nu; V[w + 13] = j / nv;
  }
  const idx = new Uint16Array(nu * nv * 6);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * nv + j, b = ((i + 1) % nu) * nv + j, cc = i * nv + (j + 1) % nv, d = ((i + 1) % nu) * nv + (j + 1) % nv, o = (i * nv + j) * 6;
    idx[o] = a; idx[o + 1] = b; idx[o + 2] = cc; idx[o + 3] = b; idx[o + 4] = d; idx[o + 5] = cc;
  }

  const samples = []; for (let i = 0; i < nu; i += 16) samples.push([c[i][0] * inv, c[i][1] * inv, c[i][2] * inv, c[i][3] * inv]);
  return { name, V, idx, stride, samples, nu, nv };
}

function lissajous(nu, nv, tube) {
  const curve = (u) => [Math.cos(3 * u + 0.7), Math.cos(2 * u + 0.2), Math.cos(7 * u), Math.cos(5 * u + 0.4)];
  const c = [], T = [], e = 1e-3;
  for (let i = 0; i < nu; i++) {
    const u = (i / nu) * TAU, a = curve(u + e), b = curve(u - e);
    c.push(curve(u)); T.push(unit4([a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]]));
  }

  const N1 = T.map((t) => unit4(orth4([0, 0, 0, 1], [t])));
  let best = null, bestScore = -1;
  for (let k = 0; k < 400; k++) {
    const g = unit4([Math.sin(k * 12.9898) * 43758.5, Math.sin(k * 78.233) * 12345.6, Math.sin(k * 39.346) * 9876.5, 0]);
    let m = 1; for (let i = 0; i < nu; i += 6) { const r = orth4(g, [T[i], N1[i]]); m = Math.min(m, Math.hypot(r[0], r[1], r[2], r[3])); }
    if (m > bestScore) { bestScore = m; best = g; }
  }
  const N2 = T.map((t, i) => unit4(orth4(best, [t, N1[i]])));
  return tubeMesh(c, N1, N2, nv, tube, 'Lissajous');
}
function cliffordKnot(p, q, nu, nv, tube, name) {
  const r2 = Math.SQRT1_2, norm = 1 / Math.hypot(p, q), c = [], N1 = [], N2 = [];
  for (let i = 0; i < nu; i++) {
    const u = (i / nu) * TAU, a = p * u, b = q * u, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    c.push([ca * r2, sa * r2, cb * r2, sb * r2]);
    N1.push([ca * r2, sa * r2, -cb * r2, -sb * r2]);
    N2.push([-q * sa * norm, q * ca * norm, p * sb * norm, -p * cb * norm]);
  }
  return tubeMesh(c, N1, N2, nv, tube, name);
}

const SHAPE_DEFS = [
  { make: () => lissajous(900, 14, 0.15), rate: [0.31, 0.23, 0.17, 0.12, 0.09, 0.07], phase: [0.4, 0.2, 0.9, 0.3, 0.6, 0.1], size: 1.00 },
  { make: () => cliffordKnot(3, 5, 760, 14, 0.10, 'Knot 3·5'), rate: [-0.26, 0.29, 0.21, 0.08, -0.11, 0.10], phase: [1.1, 0.5, 0.0, 0.7, 0.2, 0.9], size: 1.0 },
  { make: () => cliffordKnot(2, 3, 520, 14, 0.14, 'Knot 2·3'), rate: [0.22, -0.18, 0.25, 0.10, 0.07, -0.12], phase: [0.8, 0.1, 0.5, 1.3, 0.4, 0.2], size: 0.95 },
];
export const SHAPE_NAMES = ['Lissajous', 'Knot 3·5', 'Knot 2·3'];

const FIG_VS = `#version 300 es
layout(location=0) in vec4 aP;
layout(location=1) in vec4 aTu;
layout(location=2) in vec4 aTv;
layout(location=3) in vec2 aUV;
uniform mat4 uRot; uniform vec3 uCenter; uniform float uSc, uD4;
uniform mat4 uVP; uniform float uMirror;
out vec3 vW; out vec3 vWo; out vec3 vN; out vec3 vA;
void main() {
  vec4 r = uRot * aP, tu = uRot * aTu, tv = uRot * aTv;
  float k = uD4 / (uD4 - r.w), dk = uD4 / ((uD4 - r.w) * (uD4 - r.w));
  vec3 p = uCenter + uSc * r.xyz * k;
  vec3 du = uSc * (tu.xyz * k + r.xyz * dk * tu.w), dv = uSc * (tv.xyz * k + r.xyz * dk * tv.w);
  vec3 n = cross(du, dv); n /= max(length(n), 1e-12);
  vWo = p;
  vW = uMirror > 0.5 ? vec3(p.x, -p.y, p.z) : p;
  vN = uMirror > 0.5 ? vec3(n.x, -n.y, n.z) : n;
  vA = vec3(aUV, r.w);
  gl_Position = uVP * vec4(vW, 1.0);
}`;
const FIG_FS = `#version 300 es
precision highp float;
#define SMP(s, uv) textureLod(s, uv, 0.0)
${SKY}
${FIELD}
uniform int uMode; uniform vec3 uCam; uniform float uTime, uGrab, uDepthCap;
in vec3 vW; in vec3 vWo; in vec3 vN; in vec3 vA;
out vec4 o;
vec3 pal(float h) {
  vec3 c = mix(vec3(0.28, 0.52, 1.00), vec3(0.22, 0.86, 0.98), rs(0.0, 0.34, h));
  c = mix(c, vec3(0.42, 1.00, 0.78), rs(0.30, 0.66, h));
  return mix(c, vec3(1.00, 0.76, 0.44), rs(0.74, 1.0, h));
}
void main() {
  if (uMode == 3) {
    float d = clamp(-vWo.y, 0.0, uDepthCap);
    o = vec4(d, 1.0, 0.0, -d);
    return;
  }
  float depth = waterH(vWo.xz) - vWo.y;
  if (uMode == 0 ? depth < 0.0 : depth > 0.0) discard;
  vec3 N = normalize(vN), V = normalize(uCam - vW);
  float ndv = dot(N, V); if (ndv < 0.0) { N = -N; ndv = -ndv; }
  ndv = clamp(ndv, 0.0, 1.0);
  float fr = pow(1.0 - ndv, 2.6);
  float w01 = clamp(vA.z * 0.5 + 0.5, 0.0, 1.0);
  vec3 base = pal(0.03 + 0.46 * w01);
  float flow = 0.5 + 0.5 * sin(6.28318 * (vA.x * 7.0 - uTime * 0.10));
  float dash = pow(flow, 7.0);
  vec3 R = reflect(-V, N);
  vec3 env = skyColor(vec3(R.x, abs(R.y) + 0.03, R.z), uTime, 0.0);
  vec3 col = base * (0.14 + 0.46 * (0.35 + 0.65 * ndv)) * (1.0 - 0.30 * fr) + pal(0.93) * dash * 0.50 + env * fr * 0.55;
  col += vec3(1.0, 0.95, 0.85) * pow(max(dot(N, normalize(V + MOON)), 0.0), 140.0) * 0.9;
  col += vec3(0.45, 0.85, 0.95) * exp(-abs(depth) * 45.0) * 0.30;
  col += base * uGrab * 0.35;
  float a = clamp(0.80 + 0.20 * fr, 0.0, 1.0);
  if (uMode == 0) {
    vec3 T = exp(-vec3(0.62, 0.17, 0.10) * max(depth, 0.0) * 1.8);
    col *= mix(vec3(1.0), T, 0.85); a *= exp(-max(depth, 0.0) * 0.5);
  }
  o = vec4(col * a, a);
}`;

function matIdentity() { const m = new Float64Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; }
function rotatePlane(m, i, j, ang) {
  const c = Math.cos(ang), s = Math.sin(ang);
  for (let col = 0; col < 4; col++) {
    const a = m[i * 4 + col], b = m[j * 4 + col];
    m[i * 4 + col] = c * a - s * b; m[j * 4 + col] = s * a + c * b;
  }
}
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export const BOUNDS = { x: [-7.0, 7.0], y: [-1.2, 4.4], z: [-6.5, 3.0] };
const MARGIN = 0.9, WALL_K = 22, RESTITUTION = 0.3, MAX_SPEED = 7.0;
const AXES = [BOUNDS.x, BOUNDS.y, BOUNDS.z];
function wall(F, a) {
  const [lo, hi] = AXES[a];
  if (F.pos[a] < lo) { F.pos[a] = lo; if (F.vel[a] < 0) F.vel[a] *= -RESTITUTION; }
  else if (F.pos[a] > hi) { F.pos[a] = hi; if (F.vel[a] > 0) F.vel[a] *= -RESTITUTION; }
}
const softWall = (p, lo, hi) => (p < lo + MARGIN ? (lo + MARGIN - p) * WALL_K : p > hi - MARGIN ? (hi - MARGIN - p) * WALL_K : 0);

const G = 7.5, BUOY = 3.0 * G;
export function createFigure(gl) {
  const prog = program(gl, FIG_VS, FIG_FS);
  const SC = 1.45;
  const F = {
    shape: 0, angle: new Float64Array(6), impulse: new Float64Array(6), rot: matIdentity(),
    pos: [0.3, 0.45, 0], vel: [0, 0, 0], anchor: [0.3, 0.3], grab: 0, radius: 1.5,
    programs: [prog], shapes: [], topSign: 1, depthCap: 0.10,
  };
  function upload(def) {
    const m = def.make(); const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.V, gl.STATIC_DRAW);
    for (let a = 0; a < 3; a++) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.FLOAT, false, m.stride * 4, a * 16); }
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, m.stride * 4, 48);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { ...def, mesh: m, vao, count: m.idx.length };
  }

  F.shapes = SHAPE_DEFS.map(() => null);
  const get = (i) => F.shapes[i] || (F.shapes[i] = upload(SHAPE_DEFS[i]));
  F.setShape = (i) => { F.shape = i; get(i); for (let p = 0; p < 6; p++) F.angle[p] = F.shapes[i].phase[p]; };
  F.warmShapes = () => SHAPE_DEFS.map((_, i) => () => { get(i); });

  function estimateRadius() {
    const sh = F.shapes[F.shape], m = F.rot; let R = 0;
    for (const p of sh.mesh.samples) {
      const x = m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3] * p[3], y = m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7] * p[3];
      const z = m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11] * p[3], w = m[12] * p[0] + m[13] * p[1] + m[14] * p[2] + m[15] * p[3];
      const k = D4 / (D4 - w) * sh.size * SC; R = Math.max(R, Math.hypot(x, y, z) * k);
    }
    F.radius += (clamp(R + 0.25, 0.9, 2.2) - F.radius) * 0.1;
  }

  F.update = (t, dt, o) => {
    const sh = get(F.shape);
    if (o.forced) {
      for (let p = 0; p < 6; p++) F.angle[p] = sh.phase[p] + sh.rate[p] * t;
      F.pos = [0.5 * Math.sin(0.17 * t), 0.38 + 0.12 * Math.sin(0.55 * t), 0.30 * Math.sin(0.11 * t + 1.0)];
      F.vel = [0, 0, 0]; F.grab = 0;
    } else {
      for (let p = 0; p < 6; p++) { F.angle[p] += (sh.rate[p] + F.impulse[p]) * dt; F.impulse[p] *= Math.exp(-dt * 0.8); }
      const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
      for (let s = 0; s < n; s++) {
        if (o.grabTarget) {
          for (let a = 0; a < 3; a++) { F.vel[a] += ((o.grabTarget[a] - F.pos[a]) * 140 - F.vel[a] * 24) * h; F.pos[a] += F.vel[a] * h; }
        } else {
          const R = F.radius, sub = clamp((R - F.pos[1]) / (2 * R), 0, 1);
          const cw = 0.15 + 3.2 * sub, ch = 0.5 + 2.2 * sub;
          F.vel[1] += (-G + BUOY * sub - F.vel[1] * cw + 0.9 * Math.sin(0.9 * t) * sub) * h;
          F.vel[0] += ((F.anchor[0] - F.pos[0]) * 0.6 + 0.25 * Math.sin(0.21 * t + 1.0) - F.vel[0] * ch + softWall(F.pos[0], ...BOUNDS.x)) * h;
          F.vel[2] += ((F.anchor[1] - F.pos[2]) * 0.6 + 0.20 * Math.sin(0.17 * t) - F.vel[2] * ch + softWall(F.pos[2], ...BOUNDS.z)) * h;
          for (let a = 0; a < 3; a++) F.pos[a] += F.vel[a] * h;
          F.anchor[0] += (F.pos[0] - F.anchor[0]) * 0.8 * h; F.anchor[1] += (F.pos[2] - F.anchor[1]) * 0.8 * h;
          F.anchor[0] = clamp(F.anchor[0], BOUNDS.x[0] + MARGIN, BOUNDS.x[1] - MARGIN); F.anchor[1] = clamp(F.anchor[1], BOUNDS.z[0] + MARGIN, BOUNDS.z[1] - MARGIN);
        }
        const hs = Math.hypot(F.vel[0], F.vel[2]); if (hs > MAX_SPEED) { F.vel[0] *= MAX_SPEED / hs; F.vel[2] *= MAX_SPEED / hs; }
        wall(F, 0); wall(F, 1); wall(F, 2);
      }
      F.grab += ((o.grabTarget ? 1 : 0) - F.grab) * Math.min(1, dt * 8);
    }
    const m = matIdentity();
    for (let p = 0; p < 6; p++) rotatePlane(m, PLANES[p][0], PLANES[p][1], F.angle[p]);
    F.rot = m; estimateRadius();
  };
  F.prepare = () => {};

  const rot32 = new Float32Array(16);
  F.draw = (mode, mirror, vp, cam, time, setCommon) => {
    const sh = get(F.shape);
    gl.useProgram(prog.p);
    const u = prog.u;
    for (let k = 0; k < 16; k++) rot32[k] = F.rot[k];
    gl.uniformMatrix4fv(u.uRot, true, rot32);
    gl.uniform3f(u.uCenter, F.pos[0], F.pos[1], F.pos[2]); gl.uniform1f(u.uSc, SC * sh.size); gl.uniform1f(u.uD4, D4);
    gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform1f(u.uMirror, mirror ? 1 : 0);
    gl.uniform1i(u.uMode, mode); gl.uniform3fv(u.uCam, cam); gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uGrab, F.grab); gl.uniform1f(u.uDepthCap, F.depthCap);
    setCommon(prog);
    gl.bindVertexArray(sh.vao);
    gl.drawElements(gl.TRIANGLES, sh.count, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
  };
  return F;
}
