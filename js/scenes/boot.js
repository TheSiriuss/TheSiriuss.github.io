import { bindTarget, loadTexture } from '../gl.js';
import { vurl } from '../ver.js';
import { createFireflies } from '../fireflies.js';
import { createCards } from '../cards.js';
import { createDimBg } from '../dimbg.js';

const LOOP = 8.8;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function createBootVideo(gl) {
  const vid = document.createElement('video');
  vid.muted = true; vid.loop = true; vid.playsInline = true; vid.preload = 'auto';
  vid.src = vurl('assets/ui/refind.webm');
  vid.play().catch(() => {});
  const tex = gl.createTexture();
  let ready = false, poster = null;
  loadTexture(gl, 'assets/ui/refind.webp').then((t) => { poster = t; });
  const blank = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, blank);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([8, 18, 20, 255]));
  return {
    vid,
    get live() { return ready; },
    get tex() { return ready ? tex : (poster ? poster.tex : blank); },

    update(c) {
      if (c.forced) {
        if (!vid.paused) vid.pause();
        const want = c.t % LOOP;
        if (Math.abs(vid.currentTime - want) > 0.04) vid.currentTime = want;
      } else if (vid.paused) vid.play().catch(() => {});
      if (vid.readyState < 2 || !vid.videoWidth) return;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, vid);
      if (!ready) {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        ready = true;
      }
    },
  };
}

export function createBoot(gl, assets, dom) {
  assets.boot = assets.boot || createBootVideo(gl);
  const bg = createDimBg(gl);
  const cards = createCards(gl);
  const flies = createFireflies(gl, 30, 5);
  const card = { tilt: [0, 0], hover: 0 };
  let lastLayout = '';

  return {
    hover: () => card.hover,
    render(target, c) {
      assets.boot.update(c);
      bindTarget(gl, target);
      bg.draw(assets.bg, c);
      flies.draw(c.t, c.aspect, 0.7, Math.max(1, c.h / 900));

      let h = 0.45 * c.h, w = h * (760 / 475);
      if (w > c.w - 32 / c.k) { w = c.w - 32 / c.k; h = w * (475 / 760); }
      const r = { x: 0.5 * c.w, y: c.portrait ? 0.53 * c.h : 0.605 * c.h, w, h };

      const px = (c.pointer[0] * 0.5 + 0.5) * c.w, py = (0.5 - c.pointer[1] * 0.5) * c.h;
      const dt = c.dt || 0.016;
      const over = c.hasPointer && Math.abs(px - r.x) < r.w / 2 && Math.abs(py - r.y) < r.h / 2 ? 1 : 0;
      card.hover += (over - card.hover) * Math.min(1, dt * 18);
      const idle = 0.03 * Math.sin(c.t * 0.6 + 1.3);
      const tx = over ? clamp((px - r.x) / (r.w / 2), -1, 1) * 0.16 : idle + c.mouse[0] * 0.03;
      const ty = over ? clamp((py - r.y) / (r.h / 2), -1, 1) * 0.12 : 0.5 * idle + c.mouse[1] * 0.02;
      card.tilt[0] += (tx - card.tilt[0]) * Math.min(1, dt * 12);
      card.tilt[1] += (ty - card.tilt[1]) * Math.min(1, dt * 12);
      cards.draw({
        x: r.x, y: r.y + Math.sin(c.t * 0.8 + 1.0) * 0.004 * c.h, w: r.w, h: r.h, tilt: card.tilt,
        lift: 1 + 0.035 * card.hover, glow: 0.35 + 0.65 * card.hover, radius: 14,
        texA: assets.boot.tex, texB: null, mix: 0, cells: 40,
      }, c.w, c.h, c.t);

      const key = `${c.w}x${c.h}`;
      if (key !== lastLayout && dom.main) {
        lastLayout = key;
        dom.main.style.transform = `translate(${((r.x - r.w / 2) * c.k).toFixed(1)}px, ${((r.y + r.h / 2 + 0.02 * c.h) * c.k).toFixed(1)}px)`;
        dom.main.style.width = `${(r.w * c.k).toFixed(0)}px`;
      }
    },
  };
}
