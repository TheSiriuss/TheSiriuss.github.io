import { initGL, makeTarget, resizeTarget, loadTexture, linking, programs } from './gl.js';
import { createPrologue } from './scenes/prologue.js';
import { createBoot } from './scenes/boot.js';
import { createCrypto } from './scenes/crypto.js';
import { createChess } from './scenes/chess.js';
import { createWater, prepareWater } from './scenes/water.js';
import { createGovernor, createFrameClock } from './quality.js';
import { createVortex } from './transitions/vortex.js';
import { createSlice } from './transitions/slice.js';
import { createCipher } from './transitions/cipher.js';
import { createRipple } from './transitions/ripple.js';
import { createIris } from './transitions/iris.js';

window.__errors = [];

const DEBUG_UI = /^(localhost|127\.|\[::1\])/.test(location.hostname) || new URLSearchParams(location.search).has('debug');
function toast(msg) {
  if (!DEBUG_UI || !document.body) return;
  let t = document.getElementById('err-toast');
  if (!t) {
    t = document.createElement('div'); t.id = 'err-toast';
    t.style.cssText = 'position:fixed;left:12px;bottom:12px;max-width:min(620px,92vw);max-height:40vh;overflow:auto;padding:8px 12px;border-radius:8px;background:#2a1010ee;color:#ffd9c9;font:12px/1.45 ui-monospace,monospace;z-index:98;white-space:pre-wrap;pointer-events:none';
    document.body.appendChild(t);
  }
  t.textContent = msg.slice(0, 900);
}
addEventListener('error', (e) => { const m = String(e.message) + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno; window.__errors.push(m); toast('JS error: ' + m); });
addEventListener('unhandledrejection', (e) => { const m = String(e.reason && e.reason.stack || e.reason); window.__errors.push('promise: ' + m); toast('Promise error: ' + m); });
const params = new URLSearchParams(location.search);
const canvas = document.getElementById('gl');
const gl = initGL(canvas);
if (!gl) {
  document.body.classList.add('no-gl');
  throw new Error('WebGL2 недоступен');
}

const SLIDES = [
  { id: 'prologue', label: 'Intro' },
  { id: 'boot', label: 'Boot menu' },
  { id: 'chess', label: 'Chess' },
  { id: 'crypto', label: 'Embertarn' },
  { id: 'water', label: '4D knot' },
  { id: 'finale', label: 'Contact' },
];

const TRANSITION_OF = { 1: 'vortex', 2: 'ripple', 3: 'cipher', 4: 'slice', 5: 'iris' };

let crashedBefore = false;
try {
  if (params.get('safe') === '0') { sessionStorage.removeItem('showcase-alive'); sessionStorage.removeItem('showcase-lost'); }
  crashedBefore = sessionStorage.getItem('showcase-alive') === '1' || sessionStorage.getItem('showcase-lost') === '1';
  sessionStorage.setItem('showcase-alive', '1');
} catch (e) {  }
addEventListener('pagehide', () => { try { sessionStorage.removeItem('showcase-alive'); } catch (e) {  } });
const SAFE = params.has('safe') ? params.get('safe') !== '0' : crashedBefore;
if (SAFE) document.documentElement.classList.add('safe');
const QUALITY = SAFE ? 1 : (Number(params.get('q')) || 2);
const TOUCH = matchMedia('(pointer: coarse)').matches;
if (TOUCH) document.documentElement.classList.add('touch');
let dprCap = SAFE ? 1 : (Number(params.get('dpr')) || Math.min(devicePixelRatio || 1, 2));

const GOVERN = params.get('govern') !== '0';
const clock = createFrameClock();
const dprGov = createGovernor({ clock, min: Math.min(0.6, dprCap), max: dprCap, value: TOUCH && !params.has('dpr') ? Math.min(dprCap, 1.25) : dprCap, down: 0.85, up: 1.12, hiMs: 30, nDown: 75, nUp: 240, backoff: 30 });
dprCap = dprGov.value;
let steadyAt = 4;

canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault(); window.__errors.push('webglcontextlost');
  try { sessionStorage.setItem('showcase-lost', '1'); } catch (err) {  }
  const m = document.createElement('div'); m.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;background:#0a1617;color:#eee5d1;font:20px Georgia,serif;z-index:99';
  m.textContent = 'The GPU reset the page. Reloading in a lighter mode…'; document.body.appendChild(m);
  setTimeout(() => location.reload(), 900);
});
const FORCED = params.has('t');

const slideEls = [...document.querySelectorAll('.slide')];
const dotsEl = document.getElementById('dots');
SLIDES.forEach((s, i) => {
  const b = document.createElement('button');
  b.setAttribute('aria-label', s.label);
  b.title = s.label;
  b.addEventListener('click', () => goto(i));
  dotsEl.appendChild(b);
});
const dotEls = [...dotsEl.children];

document.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
  const label = b.textContent;
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; b.classList.add('ok'); setTimeout(() => { b.textContent = label; b.classList.remove('ok'); }, 1400); }
  catch (e) { window.prompt('Copy:', b.dataset.copy); }
}));

const state = { cur: Number(params.get('slide')) || 0, trans: null, lockUntil: 0 };
const force = {};
if (params.has('t')) force.t = Number(params.get('t'));
if (params.has('trans')) { force.trans = Number(params.get('trans')); force.from = Number(params.get('from') || 0); force.to = Number(params.get('to') || 1); }
if (params.has('tr')) force.tr = params.get('tr');
const mouse = [0, 0], mouseTarget = [0, 0];
const drag = [0, 0];

const shared = { tier: Number(params.get('tier')) || 0, tierPrev: Number(params.get('tier')) || 0, tierT: -10 };
function setTier(i, instant = false) {
  if (i === shared.tier) return;
  shared.tierPrev = instant ? i : shared.tier; shared.tier = i; shared.tierT = instant ? -10 : nowSec();
  document.querySelectorAll('.tiers button').forEach((b) => b.classList.toggle('on', Number(b.dataset.t) === i));
}
document.querySelectorAll('.tiers button').forEach((b) => b.addEventListener('click', () => setTier(Number(b.dataset.t))));

const assets = {};
let targets;
const scenes = new Array(SLIDES.length).fill(null);
const fx = {};
let W = 1, H = 1;
const perf = { build: [], slow: [], frames: [], err: 0, safe: SAFE };

function resize() {
  const dpr = dprCap;
  W = Math.max(2, Math.round(canvas.clientWidth * dpr));
  H = Math.max(2, Math.round(canvas.clientHeight * dpr));
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  if (targets) targets.forEach((t) => resizeTarget(gl, t, W, H));
}

const byEl = (id) => document.getElementById(id);
const sceneMakers = {
  prologue: () => createPrologue(gl, assets),
  finale: () => createPrologue(gl, assets),
  boot: () => createBoot(gl, assets, { main: byEl('boot-main') }),
  crypto: (i) => createCrypto(gl, assets, { ctl: byEl('cr-ctl') }, { index: i, deterministic: FORCED, shared }),
  chess: (i) => createChess(gl, assets, { ui: byEl('ch-ui') }, { index: i, deterministic: FORCED, scale: SAFE ? 0.5 : QUALITY === 1 ? 0.5 : QUALITY === 3 ? 1 : 0.75 }),
  water: (i) => createWater(gl, assets, { ui: byEl('wa-ui') }, { index: i, deterministic: FORCED, quality: QUALITY, safe: SAFE, clock, govern: GOVERN }),
};
const fxMakers = {
  vortex: () => createVortex(gl, assets, QUALITY), slice: () => createSlice(gl), cipher: () => createCipher(gl),
  ripple: () => createRipple(gl), iris: () => createIris(gl, assets),
};
function timed(name, fn) {
  const t0 = performance.now(); const r = fn(); perf.build.push([name, +(performance.now() - t0).toFixed(1), +(t0 / 1000).toFixed(2)]); return r;
}
function getScene(i) {
  if (!scenes[i]) {
    const s = SLIDES[i];
    scenes[i] = timed('scene:' + s.id, () => sceneMakers[s.id](i));
    if (scenes[i]._api) window.__showcase[s.id] = scenes[i]._api;
  }
  return scenes[i];
}
function getFx(kind) {
  if (!fx[kind]) fx[kind] = timed('fx:' + kind, () => fxMakers[kind]());
  return fx[kind];
}

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
async function prepare(texReady) {
  const bar = document.getElementById('load'), px1 = new Uint8Array(4);
  let lastYield = performance.now();
  const breathe = async () => { if (performance.now() - lastYield > 90) { await nextFrame(); lastYield = performance.now(); } };
  const list = SLIDES.map((s, i) => i).filter((i) => {
    const id = SLIDES[i].id;
    return !(SAFE && (id === 'chess' || id === 'water')) && !(id === 'water' && params.has('nowater'));
  });
  const fxKinds = Object.keys(fxMakers), steps = [];
  for (const i of list) steps.push(['make:' + SLIDES[i].id, async () => {
    if (SLIDES[i].id === 'water' && !scenes[i]) await prepareWater({ quality: QUALITY, safe: SAFE }, breathe);
    const sc = getScene(i);
    if (sc.kick) sc.kick();
    if (sc.loaded) await sc.loaded;
  }]);
  for (const kind of fxKinds) steps.push(['make:' + kind, () => getFx(kind)]);
  steps.push(['link', async () => { for (const r of programs()) { void r.u; await breathe(); } }]);
  for (const i of list) steps.push(['prewarm:' + SLIDES[i].id, async () => {
    const sc = getScene(i);
    if (sc.prewarm) for (const link of sc.prewarm()) { link(); await breathe(); }
  }]);
  steps.push(['textures', () => texReady]);
  for (const i of list) steps.push(['draw:' + SLIDES[i].id, async () => {
    const sc = getScene(i);
    if (sc.warm) await Promise.race([sc.warm().catch(() => {}), new Promise((r) => setTimeout(r, 8000))]);
    sc.render(targets[0], warmCtx());
  }]);
  for (const kind of fxKinds) steps.push(['draw:' + kind, () => getFx(kind).render(targets[1], targets[0].tex, targets[0].tex, 0.5, warmCtx())]);
  steps.push(['finish', () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px1)]);
  for (const [k, [name, fn]] of steps.entries()) {
    const t0 = performance.now();
    await fn();
    perf.build.push([name, +(performance.now() - t0).toFixed(1), +(t0 / 1000).toFixed(2)]);
    if (bar) bar.style.width = `${(100 * (k + 1) / steps.length).toFixed(1)}%`;
    await breathe();
  }
}
let bgBusy = false;
async function backgroundOk() {
  const want = params.get('compile');
  if (want === 'sync' || SAFE) return false;
  if (want !== 'parallel' && !gl.getExtension('KHR_parallel_shader_compile')) return false;
  const sc = getScene(SLIDES.findIndex((s) => s.id === 'chess'));
  await Promise.race([sc.loaded, new Promise((r) => setTimeout(r, 3000))]);
  return want === 'parallel' || !!linking();
}
async function background() {
  bgBusy = true;
  const t0 = performance.now();
  const order = SLIDES.map((s, i) => i).filter((i) => !(SLIDES[i].id === 'water' && params.has('nowater')));
  order.sort((a, b) => (SLIDES[b].id === 'chess') - (SLIDES[a].id === 'chess'));
  for (const i of order) {
    if (SLIDES[i].id === 'water' && !scenes[i]) await prepareWater({ quality: QUALITY, safe: SAFE }, nextFrame);
    const sc = getScene(i);
    if (sc.kick) sc.kick();
    await nextFrame();
  }
  for (const kind of Object.keys(fxMakers)) { getFx(kind); await nextFrame(); }
  const until = performance.now() + 30000;
  while (linking() && performance.now() < until) await nextFrame();
  perf.build.push(['bg:linked', +(performance.now() - t0).toFixed(1), +(t0 / 1000).toFixed(2)]);
  for (const i of order) {
    const sc = getScene(i);
    if (sc.warm) await sc.warm().catch(() => {});
    if (sc.prewarm) for (const link of sc.prewarm()) { link(); await nextFrame(); }
    while (state.trans) await nextFrame();
    if (i !== state.cur) { sc.render(targets[0], warmCtx(nowSec())); await nextFrame(); }
  }
  for (const kind of Object.keys(fxMakers)) {
    while (state.trans) await nextFrame();
    getFx(kind).render(targets[1], targets[0].tex, targets[0].tex, 0.5, warmCtx(nowSec())); await nextFrame();
  }
  perf.build.push(['bg', +(performance.now() - t0).toFixed(1), +(t0 / 1000).toFixed(2)]);
  bgBusy = false;
}
function warmCtx(t = 0) {
  return { t, dt: 0.016, rawDt: 0.016, touch: TOUCH, portrait: W / H < 0.8, govern: GOVERN, clock, w: W, h: H, aspect: W / H, mouse, pointer: mouseTarget, drag, k: canvas.clientHeight / H, hasPointer: false, forced: false, cur: state.cur, busy: true };
}

async function init() {
  const texReady = Promise.all([
    loadTexture(gl, 'assets/bg.webp', { plain: true }),
    loadTexture(gl, 'assets/cat.webp', { premultiply: true }),
    loadTexture(gl, 'assets/lid1.webp', { premultiply: true, mip: false }),
    loadTexture(gl, 'assets/lid2.webp', { premultiply: true, mip: false }),
    loadTexture(gl, 'assets/lid3.webp', { premultiply: true, mip: false }),
  ]).then(([bg, cat, l1, l2, l3]) => { Object.assign(assets, { bg, cat, lids: [l1, l2, l3] }); });
  window.__showcase.debug = () => ({ bootLive: !!(assets.boot && assets.boot.live), bootPaused: assets.boot ? assets.boot.vid.paused : null, bootT: assets.boot ? assets.boot.vid.currentTime : null, bootHover: scenes[1] && scenes[1].hover ? scenes[1].hover() : null, quality: () => ({ dpr: +dprCap.toFixed(3), max: dprGov.max, avgMs: +(dprGov.avg * 1000).toFixed(1), vsyncMs: +(clock.vsync * 1000).toFixed(1), known: clock.known, governed: !!(scenes[state.cur] && scenes[state.cur].governed) }), tier: shared.tier, perf });
  resize();
  targets = [makeTarget(gl, W, H), makeTarget(gl, W, H)];
  document.fonts?.ready.then(() => document.body.classList.add('ready'));
  const root = document.documentElement;
  if (FORCED) { await texReady; root.classList.add('live', 'instant'); }
  else if (await backgroundOk()) { await texReady; background(); }
  else {
    const t0 = performance.now();
    await prepare(texReady);
    perf.build.push(['prep', +(performance.now() - t0).toFixed(1), +(t0 / 1000).toFixed(2)]);
    t00 = performance.now(); last = 0;
  }
  getScene(state.cur);
  window.__showcase.ready = true;
  requestAnimationFrame(frame);
  requestAnimationFrame(() => root.classList.add('live'));
}

function goto(i) {
  if (i === state.cur || i < 0 || i >= SLIDES.length || state.trans) return;
  const kind = TRANSITION_OF[Math.max(state.cur, i)];
  getScene(state.cur); getScene(i);
  const fx = getFx(kind);
  state.trans = { from: state.cur, to: i, prog: 0, dur: fx.duration, kind };
}
const step = (d) => goto(state.cur + d);

let wheelAcc = 0;
addEventListener('wheel', (e) => {
  e.preventDefault();
  if (window.__showcaseGrab) return;
  if (state.trans || nowSec() < state.lockUntil) { wheelAcc = 0; return; }
  wheelAcc += e.deltaY;
  if (Math.abs(wheelAcc) > 50) { step(wheelAcc > 0 ? 1 : -1); wheelAcc = 0; }
}, { passive: false });
addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('input')) return;
  if (['ArrowDown', 'PageDown', ' ', 'ArrowRight'].includes(e.key)) { e.preventDefault(); step(1); }
  else if (['ArrowUp', 'PageUp', 'ArrowLeft'].includes(e.key)) { e.preventDefault(); step(-1); }
  else if (e.key === 'Home') goto(0);
  else if (e.key === 'End') goto(SLIDES.length - 1);
});
let touch0 = null;
addEventListener('touchstart', (e) => {
  touch0 = e.touches.length === 1 && !e.target.closest('input') ? { x: e.touches[0].clientX, y: e.touches[0].clientY, grab: false } : null;
}, { passive: true });
addEventListener('touchmove', (e) => { if (touch0 && (window.__showcaseGrab || e.touches.length > 1)) touch0.grab = true; }, { passive: true });
addEventListener('touchend', (e) => {
  const t0 = touch0; touch0 = null;
  if (!t0 || t0.grab || window.__showcaseGrab) return;
  const dx = t0.x - e.changedTouches[0].clientX, dy = t0.y - e.changedTouches[0].clientY;
  if (Math.abs(dy) > 50 && Math.abs(dy) > 1.5 * Math.abs(dx) && !state.trans && nowSec() >= state.lockUntil) step(dy > 0 ? 1 : -1);
}, { passive: true });
addEventListener('touchcancel', () => { touch0 = null; }, { passive: true });
if (TOUCH) document.querySelectorAll('[data-touch]').forEach((el) => { el.textContent = el.dataset.touch; });
let dragging = false, lastP = null, pointerSeen = false;
addEventListener('pointerdown', (e) => { if (!e.target.closest('button, a, input')) { dragging = true; lastP = [e.clientX, e.clientY]; } });
addEventListener('pointerup', () => { dragging = false; });
addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'touch') {
    pointerSeen = true;
    mouseTarget[0] = (e.clientX / innerWidth) * 2 - 1;
    mouseTarget[1] = -((e.clientY / innerHeight) * 2 - 1);
  }
  if (dragging && lastP) {
    drag[0] += (e.clientX - lastP[0]) * 0.007;
    drag[1] += (e.clientY - lastP[1]) * 0.007;
    lastP = [e.clientX, e.clientY];
  }
});
addEventListener('resize', resize);

let t00 = performance.now();
function nowSec() { return force.t != null ? force.t : (performance.now() - t00) / 1000; }

let last = 0, lastFrameMs = 0;
function frame(now) {
  if (lastFrameMs) {
    const d = now - lastFrameMs;
    if (d > 50) { perf.slow.push([+(now / 1000).toFixed(2), +d.toFixed(0)]); if (perf.slow.length > 60) perf.slow.shift(); }
  }
  lastFrameMs = now;
  if (window.__showcase.burn) { const e = performance.now() + window.__showcase.burn; while (performance.now() < e); }
  try { render(); } catch (e) { if (perf.err < 20) { window.__errors.push('render: ' + (e && e.stack || e)); toast('Render error (page keeps running): ' + (e && e.stack || e)); } perf.err++; }
  requestAnimationFrame(frame);
}

function render() {
  if (!assets.bg) return;
  resize();
  const t = nowSec();
  const rawDt = t - last;
  const dt = Math.max(0, Math.min(0.05, rawDt)); last = t;
  if (!FORCED) clock.observe(rawDt);
  mouse[0] += (mouseTarget[0] - mouse[0]) * Math.min(1, dt * 4);
  mouse[1] += (mouseTarget[1] - mouse[1]) * Math.min(1, dt * 4);

  let tr = state.trans, p = 0, from = state.cur, to = state.cur, kind = null;
  if (force.trans != null) { tr = true; p = force.trans; from = force.from; to = force.to; kind = force.tr || TRANSITION_OF[Math.max(from, to)]; }
  else if (tr) {
    tr.prog += dt / tr.dur;
    p = tr.prog; from = tr.from; to = tr.to; kind = tr.kind;
    if (p >= 1) { state.cur = tr.to; state.trans = null; state.lockUntil = t + 0.45; tr = null; steadyAt = t + 0.8; }
  }
  const c = { t, dt, rawDt, touch: TOUCH, portrait: W / H < 0.8, govern: GOVERN, clock, w: W, h: H, aspect: W / H, mouse, pointer: mouseTarget, drag, k: canvas.clientHeight / H, hasPointer: pointerSeen, forced: force.t != null, cur: state.cur, busy: !!tr };

  if (GOVERN && !FORCED && !tr && !bgBusy && t > steadyAt && !(scenes[state.cur] && scenes[state.cur].governed)) {
    const nv = dprGov.update(rawDt, t);
    if (nv != null) { dprCap = nv; perf.dpr = +dprCap.toFixed(2); steadyAt = t + 0.8; resize(); }
  }

  const tR = performance.now();
  if (!tr) {
    getScene(state.cur).render(null, c);
  } else {
    getScene(from).render(targets[0], c);
    getScene(to).render(targets[1], c);
    const pc = Math.min(1, Math.max(0, p)), f = getFx(kind);

    if (to < from) f.render(null, targets[1].tex, targets[0].tex, 1 - pc, c);
    else f.render(null, targets[0].tex, targets[1].tex, pc, c);
  }
  if (perf.frames.length < 8) perf.frames.push(+(performance.now() - tR).toFixed(1));
  syncDom(tr ? { from, to, p, fade: getFx(kind).fade } : null);
}

const sm = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
function syncDom(tr) {
  slideEls.forEach((el, i) => {
    let o = 0;
    if (!tr) o = i === state.cur ? 1 : 0;
    else if (i === tr.from) o = 1 - sm(tr.fade[0], tr.fade[1], tr.p);
    else if (i === tr.to) o = sm(tr.fade[2], tr.fade[3], tr.p);
    el.style.opacity = o.toFixed(3);
    el.style.visibility = o > 0.002 ? 'visible' : 'hidden';
    el.style.pointerEvents = !tr && i === state.cur ? 'auto' : 'none';
  });
  const shown = tr ? (tr.p > 0.5 ? tr.to : tr.from) : state.cur;
  dotEls.forEach((d, i) => d.classList.toggle('on', i === shown));
}

window.__showcase = {
  ready: false,
  get busy() { return !!state.trans || nowSec() < state.lockUntil; },
  set(o) {
    if ('tier' in o) setTier(o.tier, true);
    if ('drag' in o) { drag[0] = o.drag[0]; drag[1] = o.drag[1]; }
    if ('tr' in o) { if (o.tr == null) delete force.tr; else force.tr = o.tr; }
    for (const k of ['t', 'trans', 'from', 'to']) { if (k in o) { if (o[k] == null) delete force[k]; else force[k] = o[k]; } }

    if ('slide' in o) { state.cur = o.slide; if (!('trans' in o)) { delete force.trans; delete force.from; delete force.to; delete force.tr; } }
    render();
  },
};

init().catch((e) => { console.error(e); window.__showcase.error = String((e && e.stack) || e); toast('Init failed: ' + window.__showcase.error); document.body.classList.add('no-gl'); });
