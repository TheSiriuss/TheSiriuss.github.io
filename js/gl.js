import { vurl } from './ver.js';
export function initGL(canvas) {
  return canvas.getContext('webgl2', {
    antialias: false, alpha: false, depth: false, stencil: false,
    powerPreference: 'high-performance', preserveDrawingBuffer: false,
  });
}

function shader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  return { sh, src };
}

const made = [];
export const linking = () => made.find((r) => !r.done) || null;
export const programs = () => made.slice();
export function program(gl, vs, fs) {
  const psc = gl.getExtension('KHR_parallel_shader_compile');
  const v = shader(gl, gl.VERTEX_SHADER, vs), f = shader(gl, gl.FRAGMENT_SHADER, fs);
  const p = gl.createProgram();
  gl.attachShader(p, v.sh); gl.attachShader(p, f.sh);
  gl.linkProgram(p);
  let map = null;
  function finalize() {
    for (const x of [v, f]) {
      if (!gl.getShaderParameter(x.sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(x.sh);
        console.error(x.src.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n'));
        throw new Error('shader: ' + log);
      }
    }
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(p, i);
      u[a.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, a.name);
    }
    return u;
  }
  let ok = !psc;
  const rec = {
    p,
    get u() { if (!map) map = finalize(); return map; },
    get done() { if (!ok && !map) ok = !!gl.getProgramParameter(p, psc.COMPLETION_STATUS_KHR); return ok || !!map; },
  };
  made.push(rec);
  return rec;
}

export function lazyProgram(gl, vs, fs) {
  let r = null;
  const get = () => (r || (r = program(gl, vs, fs)));
  return { get p() { return get().p; }, get u() { return get().u; }, get made() { return !!r; }, get done() { return !!r && r.done; } };
}

export const FS_VS = `#version 300 es
out vec2 vUv;
void main() {
  vec2 c = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = c;
  gl_Position = vec4(c * 2.0 - 1.0, 0.0, 1.0);
}`;

export function drawFullscreen(gl) { gl.drawArrays(gl.TRIANGLES, 0, 3); }

let HALF = null;
export function makeTarget(gl, w, h) {
  if (HALF === null) HALF = !!gl.getExtension('EXT_color_buffer_float');
  const tex = gl.createTexture();
  const t = { tex, fbo: gl.createFramebuffer(), w: 0, h: 0 };
  resizeTarget(gl, t, w, h);
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return t;
}

export function resizeTarget(gl, t, w, h) {
  if (t.w === w && t.h === h) return;
  t.w = w; t.h = h;
  gl.bindTexture(gl.TEXTURE_2D, t.tex);
  if (HALF) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

export function bindTarget(gl, t) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
  gl.viewport(0, 0, t ? t.w : gl.drawingBufferWidth, t ? t.h : gl.drawingBufferHeight);
}

export async function loadTexture(gl, url, { premultiply = false, mip = true, plain = false } = {}) {
  const img = new Image();
  img.src = plain ? url : vurl(url);
  await img.decode();
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  if (mip) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
  else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return { tex, w: img.naturalWidth, h: img.naturalHeight };
}

export function useTexture(gl, unit, tex) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
}

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
