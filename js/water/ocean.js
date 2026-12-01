import { lazyProgram as program, FS_VS, drawFullscreen, useTexture, rng } from '../gl.js';

const TAU = Math.PI * 2, G = 9.81;
const rsm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function* spectrumGen(N, L, { wind, dir, seed, band, kc }, res) {
  const r = rng(seed), data = new Float32Array(N * N * 4), Lp = wind * wind / G, l2 = (Lp * 0.0012) ** 2;
  const dk = TAU / L, wd = [dir[0], dir[1]], wl = Math.hypot(...wd); wd[0] /= wl; wd[1] /= wl;
  let varH = 0, varS = 0;
  const gauss = () => { const u = r() || 1e-9, v = r(); return [Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v), Math.sqrt(-2 * Math.log(u)) * Math.sin(TAU * v)]; };
  for (let m = 1; m < N; m++) for (let n = 1; n < N; n++) {
    const kx = dk * (n - N / 2), kz = dk * (m - N / 2), k = Math.hypot(kx, kz);
    if (k < 1e-6) continue;
    const s = rsm(0.7 * kc, 1.3 * kc, k), w = band === 'low' ? Math.cos(Math.PI / 2 * s) : Math.sin(Math.PI / 2 * s);
    const dot = (kx * wd[0] + kz * wd[1]) / k, D = dot * dot * (dot < 0 ? 0.07 : 1);
    const P = Math.exp(-1 / ((k * Lp) ** 2)) / (k ** 4) * D * Math.exp(-k * k * l2) * w * w;
    const amp = Math.sqrt(P) * dk, [g1, g2] = gauss();
    const o = (m * N + n) * 4;
    data[o] = g1 * amp / Math.SQRT2; data[o + 1] = g2 * amp / Math.SQRT2;
    varH += 2 * P * dk * dk; varS += 2 * P * dk * dk * k * k;
    if (n === N - 1) yield;
  }
  for (let m = 1; m < N; m++) for (let n = 1; n < N; n++) {
    const a = (m * N + n) * 4, b = ((N - m) % N * N + (N - n) % N) * 4;
    data[a + 2] = data[b]; data[a + 3] = -data[b + 1];
  }
  Object.assign(res, { data, varH, varS });
}

function spectrum(N, L, o) { const res = {}; for (const _ of spectrumGen(N, L, o, res)); return res; }
const KC = TAU / 1.2, ready = new Map();
const keyOf = (c, i, wind, dir, seed) => [c.N, c.L, c.band, wind, dir.join(), seed + i * 977].join('|');

export async function prepareOcean({ cascades, wind = 9, dir = [1, 0.32], seed = 11 }, pause) {
  for (const [i, c] of cascades.entries()) {
    const key = keyOf(c, i, wind, dir, seed);
    if (ready.has(key)) continue;
    const res = {};
    let t0 = performance.now();
    for (const _ of spectrumGen(c.N, c.L, { wind, dir, seed: seed + i * 977, band: c.band, kc: KC }, res)) {
      if (performance.now() - t0 > 6) { await pause(); t0 = performance.now(); }
    }
    ready.set(key, res);
  }
}

function tex(gl, w, h, internal, format, type, data, { wrap = gl.CLAMP_TO_EDGE, linear = false, mips = false } = {}) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data || null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : (linear ? gl.LINEAR : gl.NEAREST));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear || mips ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return t;
}
function fbo(gl, t) {
  const f = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  return f;
}

const CM = `vec2 cm(vec2 a, vec2 b){ return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }`;
const EVOLVE_FS = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D uH0; uniform float uT, uL, uN;
out vec4 o;
${CM}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 h = texelFetch(uH0, ij, 0);
  vec2 k = 6.28318530718 * (vec2(ij) - uN * 0.5) / uL;
  float w = sqrt(9.81 * length(k));
  vec2 e = vec2(cos(w * uT), sin(w * uT));
  vec2 hk = cm(h.xy, e) + cm(h.zw, vec2(e.x, -e.y));
  o = vec4(hk, cm(hk, vec2(-k.y, k.x)));
}`;
const FFT_FS = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D uIn, uBf; uniform int uStage, uDir;
out vec4 o;
${CM}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 bf = texelFetch(uBf, ivec2(uStage, uDir == 0 ? p.x : p.y), 0);
  ivec2 pa = uDir == 0 ? ivec2(int(bf.z), p.y) : ivec2(p.x, int(bf.z));
  ivec2 pb = uDir == 0 ? ivec2(int(bf.w), p.y) : ivec2(p.x, int(bf.w));
  vec4 a = texelFetch(uIn, pa, 0), b = texelFetch(uIn, pb, 0);
  o = vec4(a.xy + cm(bf.xy, b.xy), a.zw + cm(bf.xy, b.zw));
}`;
const PACK_FS = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D uIn;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 v = texelFetch(uIn, p, 0);
  float s = (((p.x + p.y) & 1) == 0) ? 1.0 : -1.0;
  o = vec4(s * v.x, s * v.z, s * v.w, 1.0);
}`;

function butterfly(N) {
  const S = Math.log2(N), d = new Float32Array(S * N * 4), rev = (x) => { let r = 0; for (let b = 0; b < S; b++) r |= ((x >> b) & 1) << (S - 1 - b); return r; };
  for (let s = 0; s < S; s++) for (let x = 0; x < N; x++) {
    const span = 1 << s, group = span << 1, j = x % span, top = (x % group) < span, ang = TAU * j / group;
    let wr = Math.cos(ang), wi = Math.sin(ang), i0, i1;
    if (top) { i0 = x; i1 = x + span; } else { i0 = x - span; i1 = x; wr = -wr; wi = -wi; }
    if (s === 0) { i0 = rev(i0); i1 = rev(i1); }
    const o = (x * S + s) * 4; d[o] = wr; d[o + 1] = wi; d[o + 2] = i0; d[o + 3] = i1;
  }
  return d;
}

export function createOcean(gl, { cascades, sigma = 0.1, wind = 9, dir = [1, 0.32], seed = 11 }) {
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const pEv = program(gl, FS_VS, EVOLVE_FS), pFft = program(gl, FS_VS, FFT_FS), pPack = program(gl, FS_VS, PACK_FS);
  const raw = cascades.map((c, i) => {
    const key = keyOf(c, i, wind, dir, seed), pre = ready.get(key);
    ready.delete(key);
    return pre || spectrum(c.N, c.L, { wind, dir, seed: seed + i * 977, band: c.band, kc: KC });
  });

  const scale = Math.sqrt(sigma * sigma / raw[0].varH);
  const stats = raw.map((r, i) => ({ rmsH: Math.sqrt(r.varH) * scale, rmsSlope: Math.sqrt(r.varS) * scale }));
  const out = cascades.map((c, i) => {
    const N = c.N, S = Math.log2(N), d = raw[i].data;
    for (let k = 0; k < d.length; k++) d[k] *= scale;
    const h0 = tex(gl, N, N, gl.RGBA32F, gl.RGBA, gl.FLOAT, d);
    const bf = tex(gl, S, N, gl.RGBA32F, gl.RGBA, gl.FLOAT, butterfly(N));
    const ping = [tex(gl, N, N, gl.RGBA32F, gl.RGBA, gl.FLOAT, null), tex(gl, N, N, gl.RGBA32F, gl.RGBA, gl.FLOAT, null)];
    const pingF = ping.map((t) => fbo(gl, t));
    const packed = tex(gl, N, N, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, { wrap: gl.REPEAT, mips: true });
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    const packedF = fbo(gl, packed);
    return { N, S, L: c.L, h0, bf, ping, pingF, packed, packedF };
  });
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  function update(t) {
    gl.disable(gl.BLEND);
    for (const c of out) {
      gl.viewport(0, 0, c.N, c.N);
      gl.useProgram(pEv.p);
      useTexture(gl, 0, c.h0); gl.uniform1i(pEv.u.uH0, 0);
      gl.uniform1f(pEv.u.uT, t); gl.uniform1f(pEv.u.uL, c.L); gl.uniform1f(pEv.u.uN, c.N);
      gl.bindFramebuffer(gl.FRAMEBUFFER, c.pingF[0]); drawFullscreen(gl);
      gl.useProgram(pFft.p);
      useTexture(gl, 1, c.bf); gl.uniform1i(pFft.u.uBf, 1); gl.uniform1i(pFft.u.uIn, 0);
      let src = 0;
      for (let dir = 0; dir < 2; dir++) for (let s = 0; s < c.S; s++) {
        useTexture(gl, 0, c.ping[src]);
        gl.uniform1i(pFft.u.uStage, s); gl.uniform1i(pFft.u.uDir, dir);
        gl.bindFramebuffer(gl.FRAMEBUFFER, c.pingF[1 - src]); drawFullscreen(gl);
        src = 1 - src;
      }
      gl.useProgram(pPack.p);
      useTexture(gl, 0, c.ping[src]); gl.uniform1i(pPack.u.uIn, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, c.packedF); drawFullscreen(gl);
      gl.bindTexture(gl.TEXTURE_2D, c.packed); gl.generateMipmap(gl.TEXTURE_2D);
    }
  }
  return { cascades: out, update, stats, programs: [pEv, pFft, pPack] };
}
