import { program, bindTarget, useTexture, rng } from '../gl.js';
import { ChessEngine, unpack } from '../chess-engine.js';
import { vurl } from '../ver.js';

const HEADER = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
const PH = 0.20, FLIGHT = 0.6, SINK = 1.8, RAFT = 4.62;
const MK = { SEL: 1, MOVE: 2, CAPT: 4, LAST: 8, CHECK: 16, HOVER: 32 };
const LEVEL_ELO = [550, 650, 760, 870, 1000, 1150, 1210, 1260, 1310, 1360, 1410, 1460, 1500, 1540, 1580, 1620, 1660, 1800, 1950, 2100];
const OUTCOME = ['', 'Checkmate, White wins', 'Checkmate, Black wins', 'Stalemate, draw', 'Draw by the fifty-move rule', 'Draw by threefold repetition', 'Draw: not enough material'];
const PI = Math.PI;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrap = (a) => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Pond {
  constructor(rand) {
    this.r = rand; this.rnd = (a, b) => a + this.r() * (b - a);
    this.bounds = [-3, 11, -1.5, 9.5]; this.ripples = []; this.food = [];
    this.fish = [0, 1, 2, 3, 4, 5].map((kind, i) => { const [x, y] = this.waterPoint(); return { x, y, a: this.rnd(-PI, PI), speed: 0.3, phase: i * 1.7, kind, size: this.rnd(1.2, 1.5), depth: this.rnd(0.1, 0.3), turn: 0, tx: x, ty: y, retarget: 0 }; });
    this.lanterns = [[-1.15, 2.6], [9.2, 5.4], [-1.3, 6.9]].map(([x, y], i) => ({ x, y, vx: 0, vy: 0, seed: i * 2.3 + 0.7 }));
    this.fireflies = Array.from({ length: 5 }, (_, i) => ({ x: this.rnd(0, 8), y: this.rnd(0, 8), z: this.rnd(0.4, 1), vx: 0, vy: 0, vz: 0, seed: i * 1.37 + 0.3 }));
  }
  inRaft(x, y, m) { return Math.abs(x - 4) < RAFT + m && Math.abs(y - 4) < RAFT + m; }
  waterPoint() { const [x0, x1, y0, y1] = this.bounds; for (let i = 0; i < 40; i++) { const x = this.rnd(x0, x1), y = this.rnd(y0, y1); if (!this.inRaft(x, y, 0.35)) return [x, y]; } return [x0 + 0.5, (y0 + y1) / 2]; }
  ripple(x, y, t, amp) { this.ripples = this.ripples.filter((q) => t - q.t0 < 6); if (this.ripples.length >= 10) this.ripples.shift(); this.ripples.push({ x, y, t0: t, amp }); }
  dropFood(x, y, t) { if (this.food.length >= 6) this.food.shift(); this.food.push({ x, y, t0: t }); this.ripple(x, y, t, 0.010); }
  update(t, dt) {
    const [x0, x1, y0, y1] = this.bounds, rnd = this.rnd;
    this.food = this.food.filter((f) => t - f.t0 < 30);
    const eaten = new Set(), splash = [];
    this.fish.forEach((f, i) => {
      let best = null, bd = 6;
      this.food.forEach((fd, j) => { if (eaten.has(j)) return; const d = Math.hypot(fd.x - f.x, fd.y - f.y); if (d < bd) { bd = d; best = j; } });
      let target, turn;
      if (best !== null) {
        f.tx = this.food[best].x; f.ty = this.food[best].y;
        if (bd < 0.16 * f.size) { eaten.add(best); splash.push([f.tx, f.ty]); }
        target = 0.95; turn = 3.2;
      } else {
        f.retarget -= dt;
        if (f.retarget <= 0 || Math.hypot(f.tx - f.x, f.ty - f.y) < 0.5) {
          f.retarget = rnd(4, 9);
          let b = [rnd(x0, x1), rnd(y0, y1)];
          for (let k = 0; k < 4 && this.inRaft(b[0], b[1], 0.3); k++) b = [rnd(x0, x1), rnd(y0, y1)];
          [f.tx, f.ty] = b;
        }
        target = 0.32 + 0.1 * Math.sin(t * 0.3 + i); turn = 1.4;
      }
      const d = wrap(Math.atan2(f.ty - f.y, f.tx - f.x) - f.a);
      const da = clamp(d, -turn * dt, turn * dt);
      f.a = wrap(f.a + da);
      f.turn += ((dt > 0 ? da / dt : 0) - f.turn) * (1 - Math.exp(-dt * 4));
      f.speed += (target - f.speed) * (1 - Math.exp(-dt * 2));
      f.x += Math.cos(f.a) * f.speed * dt; f.y += Math.sin(f.a) * f.speed * dt;
      f.phase += dt * (3 + f.speed * 9);
      f.x = clamp(f.x, x0 - 1, x1 + 1); f.y = clamp(f.y, y0 - 1, y1 + 1);
    });
    for (let i = 0; i < this.fish.length; i++) for (let j = i + 1; j < this.fish.length; j++) {
      const a = this.fish[i], b = this.fish[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d < 0.45 && d > 1e-4) { const p = (0.45 - d) * 0.5 * dt * 4; a.x -= dx / d * p; a.y -= dy / d * p; b.x += dx / d * p; b.y += dy / d * p; }
    }
    this.food = this.food.filter((_, j) => !eaten.has(j));
    splash.forEach(([x, y]) => this.ripple(x, y, t, 0.014));
    for (const l of this.lanterns) {
      l.vx += rnd(-1, 1) * 0.05 * dt; l.vy += rnd(-1, 1) * 0.05 * dt;
      const sp = Math.hypot(l.vx, l.vy); if (sp > 0.12) { l.vx *= 0.12 / sp; l.vy *= 0.12 / sp; }
      l.x += l.vx * dt; l.y += l.vy * dt;
      if (l.x < x0 + 0.3 || l.x > x1 - 0.3) { l.vx = -l.vx; l.x = clamp(l.x, x0 + 0.3, x1 - 0.3); }
      if (l.y < y0 + 0.3 || l.y > y1 - 0.3) { l.vy = -l.vy; l.y = clamp(l.y, y0 + 0.3, y1 - 0.3); }
      const dx = l.x - 4, dy = l.y - 4, cheb = Math.max(Math.abs(dx), Math.abs(dy));
      if (cheb > RAFT + 1.4) { l.vx -= dx / cheb * 0.08 * dt; l.vy -= dy / cheb * 0.08 * dt; }
      if (this.inRaft(l.x, l.y, 0.3)) {
        if (Math.abs(dx) > Math.abs(dy)) { l.x = 4 + Math.sign(dx) * (RAFT + 0.3); l.vx = Math.sign(dx) * Math.abs(l.vx); }
        else { l.y = 4 + Math.sign(dy) * (RAFT + 0.3); l.vy = Math.sign(dy) * Math.abs(l.vy); }
      }
    }
    for (const f of this.fireflies) {
      f.vx += rnd(-1, 1) * 0.6 * dt; f.vy += rnd(-1, 1) * 0.6 * dt; f.vz += rnd(-1, 1) * 0.3 * dt;
      const sp = Math.hypot(f.vx, f.vy); if (sp > 0.35) { f.vx *= 0.35 / sp; f.vy *= 0.35 / sp; }
      f.vz = clamp(f.vz, -0.15, 0.15);
      f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
      if (f.x < x0 || f.x > x1) { f.vx = -f.vx; f.x = clamp(f.x, x0, x1); }
      if (f.y < y0 || f.y > y1) { f.vy = -f.vy; f.y = clamp(f.y, y0, y1); }
      if (f.z < 0.35 || f.z > 1.1) { f.vz = -f.vz; f.z = clamp(f.z, 0.35, 1.1); }
    }
  }
  lights(t, night) {
    const pl = new Float32Array(32), col = new Float32Array(32); let n = 0;
    for (const l of this.lanterns) {
      const fl = 0.85 + 0.08 * Math.sin(t * 7.1 + l.seed) + 0.05 * Math.sin(t * 12.7 + l.seed * 3);
      pl.set([l.x, l.y, 0.45, 3.6 * fl * night], n * 4); col.set([1, 0.55, 0.2, 5], n * 4); n++;
    }
    const nl = n;
    for (const f of this.fireflies) {
      const blink = Math.pow(Math.sin(t * 1.3 + f.seed * 6.28) * 0.5 + 0.5, 3);
      pl.set([f.x, f.y, f.z, 1.7 * blink * night], n * 4); col.set([0.7, 1, 0.35, 1.7], n * 4); n++;
    }
    return { pl, col, n, nl };
  }
  fishU() {
    const a = new Float32Array(24), k = new Float32Array(24);
    this.fish.slice(0, 6).forEach((f, i) => { a.set([f.x, f.y, f.a, f.phase], i * 4); k.set([f.kind, f.size, clamp(-f.turn * 0.32, -0.55, 0.55), f.depth], i * 4); });
    return { a, k, n: Math.min(6, this.fish.length) };
  }
  ripU() { const r = new Float32Array(40); this.ripples.slice(0, 10).forEach((q, i) => r.set([q.x, q.y, q.t0, q.amp], i * 4)); return r; }
  foodU(t) { const r = new Float32Array(24); this.food.slice(0, 6).forEach((q, i) => r.set([q.x, q.y, 1, q.t0], i * 4)); return r; }
}

export function createChess(gl, assets, dom, opts = {}) {
  const { index, deterministic } = opts;
  gl.getExtension('EXT_color_buffer_float');
  const pond = new Pond(deterministic ? rng(77) : Math.random);
  const eng = new ChessEngine('assets/chess.wasm', deterministic ? 1 : (Math.random() * 1e9) | 0);
  let ready = false, scene = null, post = null, hdr = null, stat = null, statKey = '';

  const look = { night: 0.35, dusk: 0.5, exposure: 1.2, sunDir: [-0.60, 0.50, 0.62], sunI: 3.4, sunCol: [1.0, 0.78, 0.55] };
  let st = null, sel = null, selMoves = [], hover = -1, thinking = false, level = 8, lift = 0;
  let anims = [], cap = null, pending = [], visible = false, lastRect = null, lastK = 1, nowT = 0, lastT = 0;
  let layKey = '', lay = null;
  function portraitLayout(c) {
    const k = c.k, key = `${c.w}x${c.h}x${k}x${document.body.classList.contains('ready')}`;
    if (key === layKey && lay) return lay;
    layKey = key;
    const m = 12 / k, f = 1.15, head = dom.ui.closest('.slide').querySelector('.stack');
    const top = head.getBoundingClientRect().bottom / k;
    const uw = c.w - 2 * m;
    dom.ui.style.width = `${(uw * k).toFixed(0)}px`;
    const uiH = dom.ui.offsetHeight / k, foot = 40 / k, room = c.h - top - uiH - foot - 3 * m;
    const size = Math.max(120 / k, Math.min(uw / f, room / f));
    const slack = Math.max(0, room - size * f);
    const by = top + m + size * (f - 1) / 2 + slack * 0.35, bx = (c.w - size) / 2;
    dom.ui.style.transform = `translate(${(m * k).toFixed(1)}px, ${((by + size + size * (f - 1) / 2 + m) * k).toFixed(1)}px)`;
    lay = { bx, by, size };
    return lay;
  }
  let this_api;
  const hist = [];
  const lost = () => [0, 1].map((s) => hist.filter((h) => h.cap && h.cap.side === s).map((h) => h.cap.code));
  const center = (s) => [(s & 7) + 0.5, (s >> 3) + 0.5];
  const el = (id) => document.getElementById(id);

  const shaders = Promise.all(['fullscreen.vert', 'scene.frag', 'post.frag'].map((f) => fetch(vurl(`assets/chess/${f}`)).then((r) => r.text()))).then(([vs, fs, pfs]) => {
    scene = program(gl, HEADER + vs, HEADER + fs);
    post = program(gl, HEADER + vs, HEADER + pfs);
  });
  const booted = (async () => {
    await shaders;
    await eng.ready; st = await eng.state(); ready = true; syncDom();
  })();
  booted.catch((e) => { console.error(e); if (window.__showcase) window.__showcase.error = 'chess: ' + e; });

  function makeTarget(w, h, mips, hdrFmt) {
    const levels = mips ? 32 - Math.clz32(Math.max(w, h)) : 1;
    for (const fmt of hdrFmt ? [gl.RGBA16F, gl.RGBA8] : [gl.RGBA8]) {
      const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, levels, fmt, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) return { tex, fbo, w, h, levels };
      gl.deleteFramebuffer(fbo); gl.deleteTexture(tex);
    }
    return null;
  }
  const drop = (t) => { if (t) { gl.deleteFramebuffer(t.fbo); gl.deleteTexture(t.tex); } };

  function startMove(m, prev) {
    const piece = prev[m.from], white = piece <= 6;
    const capSq = (m.flags & 2) ? (white ? m.to - 8 : m.to + 8) : m.to;
    const code = prev[capSq];
    let capInfo = null;
    if ((m.flags & 1) && code) {
      capInfo = { side: code > 6 ? 1 : 0, code };
      const index = lost()[capInfo.side].length;
      cap = { t0: nowT, side: capInfo.side, index, piece: code, square: capSq, splashed: false };
    }
    anims = [{ piece, from: center(m.from), to: center(m.to), t0: nowT, dur: 0.34, hide: m.to }];
    pending.push({ at: nowT + 0.34, x: center(m.to)[0], y: center(m.to)[1], amp: capInfo ? 0.016 : 0.010 });
    return capInfo;
  }
  async function applyMove(mvWord, m) {
    const prev = st.board.slice();
    const capInfo = startMove(m, prev);
    const r = await eng.play(mvWord & 0xffff);
    if (!r.ok) return false;
    st = r; hist.push({ san: r.san, cap: capInfo });
    syncDom(); return true;
  }
  async function engineReply() {
    if (st.outcome) return;
    thinking = true; syncDom();
    await sleep(deterministic ? 0 : 500);
    const { mv } = await eng.think(level, 700);
    if (mv) await applyMove(mv, unpack(mv));
    thinking = false; syncDom();
  }
  function clickSquare(s) {
    if (!ready || thinking || st.outcome || st.side !== 0) return;
    const moves = st.moves.map((w) => ({ w, ...unpack(w) }));
    if (sel !== null) {
      const m = moves.find((q) => q.from === sel && q.to === s && (q.promo === 0 || q.promo === 5));
      if (m) { sel = null; selMoves = []; applyMove(m.w, m).then((ok) => ok && !this_api.noEngine && engineReply()); return; }
    }
    const pc = st.board[s];
    if (pc >= 1 && pc <= 6) { sel = s; selMoves = moves.filter((q) => q.from === s); } else { sel = null; selMoves = []; }
  }
  async function newGame() { st = await eng.newGame(); hist.length = 0; sel = null; selMoves = []; cap = null; anims = []; thinking = false; syncDom(); }
  async function undo() {
    if (!ready || thinking || !hist.length) return;
    let r = await eng.undo(); hist.pop();
    if (r.side !== 0 && hist.length) { r = await eng.undo(); hist.pop(); }
    st = r; sel = null; selMoves = []; cap = null; anims = []; syncDom();
  }

  function syncDom() {
    if (!dom.ui) return;
    const status = !ready ? 'Loading the engine…' : st.outcome ? OUTCOME[st.outcome] : thinking ? 'Black is thinking…' : st.side === 0 ? (st.check ? 'Check. Your move' : 'Your move') : 'Black to move';
    el('ch-status').textContent = status;
    const items = []; for (let i = 0; i < hist.length; i += 2) items.push(`<li><b>${(i >> 1) + 1}.</b> ${hist[i].san} ${hist[i + 1] ? hist[i + 1].san : ''}</li>`);
    el('ch-moves').innerHTML = items.slice(-6).join('');
    el('ch-level-label').textContent = `level ${level} · ≈${LEVEL_ELO[level - 1]} Elo`;
  }
  if (dom.ui) {
    el('ch-new').addEventListener('click', newGame);
    el('ch-undo').addEventListener('click', undo);
    el('ch-level').addEventListener('input', (e) => { level = Number(e.target.value); syncDom(); });
  }
  addEventListener('pointerdown', (ev) => {
    if (!visible || !lastRect || ev.target.closest('button, input, a')) return;
    const { bx, by, size } = lastRect, sqv = size / 8;
    const x = (ev.clientX / lastK - bx) / sqv, y = 8 - (ev.clientY / lastK - by) / sqv;
    if (x >= 0 && x < 8 && y >= 0 && y < 8) clickSquare((y | 0) * 8 + (x | 0));
    else if (ready) pond.dropFood(x, y, nowT);
  });

  return {
    loaded: shaders,
    warm: () => booted.then(() => { void scene.u; void post.u; }),
    render(target, c) {
      nowT = c.t; lastK = c.k; visible = c.cur === index && !c.busy;
      const dt = clamp(c.t - lastT, 0, 0.1); lastT = c.t;
      if (!ready || !scene.done || !post.done) { bindTarget(gl, target); gl.clearColor(0.02, 0.05, 0.06, 1); gl.clear(gl.COLOR_BUFFER_BIT); return; }
      const rs = opts.scale || 0.75, W = Math.max(8, Math.round(c.w * rs)), H = Math.max(8, Math.round(c.h * rs));
      let size = Math.min(0.70 * c.h, 0.44 * c.w), bx = 0.705 * c.w - size / 2, by = 0.585 * c.h - size / 2;
      if (c.portrait && dom.ui) ({ bx, by, size } = portraitLayout(c));
      else if (lay) { lay = null; layKey = ''; dom.ui.style.transform = ''; dom.ui.style.width = ''; }
      const sqv = size / 8;
      lastRect = { bx, by, size };
      pond.bounds = [-bx / sqv, (c.w - bx) / sqv, 8 - (c.h - by) / sqv, 8 + by / sqv];
      pond.update(c.t, dt);
      pending = pending.filter((p) => { if (c.t >= p.at) { pond.ripple(p.x, p.y, c.t, p.amp); return false; } return true; });
      anims = anims.filter((a) => c.t - a.t0 < a.dur + 0.02);

      const px = (c.pointer[0] * 0.5 + 0.5) * c.w, py = (0.5 - c.pointer[1] * 0.5) * c.h;
      const hx = (px - bx) / sqv, hy = 8 - (py - by) / sqv;
      hover = c.hasPointer && hx >= 0 && hx < 8 && hy >= 0 && hy < 8 ? (hy | 0) * 8 + (hx | 0) : -1;

      const hidden = new Array(64).fill(false), movers = new Float32Array(16), mscale = new Float32Array([1, 1, 1, 1]);
      let nm = 0, topZ = PH + 0.01;
      for (const a of anims) {
        const k = clamp((c.t - a.t0) / a.dur, 0, 1), e = k * k * (3 - 2 * k);
        const x = a.from[0] + (a.to[0] - a.from[0]) * e, y = a.from[1] + (a.to[1] - a.from[1]) * e;
        const lf = Math.sin(PI * k) * 0.22;
        hidden[a.hide] = true;
        if (nm < 3) { movers.set([x, y, lf, a.piece], nm * 4); mscale[nm] = 1 + lf * 0.35; topZ = Math.max(topZ, lf + PH * mscale[nm] + 0.01); nm++; }
      }
      lift += ((sel !== null ? 0.10 : 0) - lift) * (1 - Math.exp(-dt * 14));
      if (sel !== null && st.board[sel] && !anims.some((a) => a.hide === sel) && nm < 3) {
        const [cx, cy] = center(sel);
        hidden[sel] = true; movers.set([cx, cy, lift, st.board[sel]], nm * 4); mscale[nm] = 1 + lift * 0.35; topZ = Math.max(topZ, lift + PH * mscale[nm] + 0.01); nm++;
      }
      const pieces = new Int32Array(64); for (let s = 0; s < 64; s++) if (st.board[s] && !hidden[s]) pieces[s] = st.board[s];
      const marks = new Int32Array(64);
      if (st.last) { const l = unpack(st.last); marks[l.from] |= MK.LAST; marks[l.to] |= MK.LAST; }
      if (sel !== null) { marks[sel] |= MK.SEL; for (const m of selMoves) marks[m.to] |= (m.flags & 1) ? MK.CAPT : MK.MOVE; }
      if (hover >= 0) marks[hover] |= MK.HOVER;
      if (st.check) marks[st.kings[st.side]] |= MK.CHECK;

      const lst = lost(); const sunk = new Int32Array(32); let sinkSlot = -1, sinkT = 0, flying = null;
      if (cap) {
        const k = clamp((c.t - cap.t0) / FLIGHT, 0, 1);
        if (!cap.splashed && k >= 1) { cap.splashed = true; const to = [cap.side === 0 ? -1.35 - Math.floor(cap.index / 8) * 0.72 : 9.35 + Math.floor(cap.index / 8) * 0.72, 7.45 - (cap.index % 8) * 0.98]; pond.ripple(to[0], to[1], c.t, 0.02); }
        if (!cap.splashed) {
          flying = [cap.side, cap.index];
          const from = center(cap.square), to = [cap.side === 0 ? -1.35 - Math.floor(cap.index / 8) * 0.72 : 9.35 + Math.floor(cap.index / 8) * 0.72, 7.45 - (cap.index % 8) * 0.98];
          const e = k * k * (3 - 2 * k), lf = Math.sin(PI * k) * 0.9;
          movers.set([from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e, lf, cap.piece], 12); mscale[3] = 1 + lf * 0.35; topZ = Math.max(topZ, lf + PH * mscale[3] + 0.01);
        } else { sinkSlot = cap.side * 16 + cap.index; sinkT = clamp((c.t - cap.t0 - FLIGHT) / SINK, 0, 1); if (sinkT >= 1) { cap = null; sinkSlot = -1; } }
      }
      for (let side = 0; side < 2; side++) lst[side].slice(0, 16).forEach((pc, i) => { if (!(flying && flying[0] === side && flying[1] === i)) sunk[side * 16 + i] = pc; });
      const night = look.night, L = pond.lights(c.t, night), F = pond.fishU(), pulse = Math.sin(c.t * 3) * 0.1 + 0.9;
      let glow0 = [0, 0, 0, 0]; if (sel !== null) { const [cx, cy] = center(sel); glow0 = [cx, cy, 0.45 + lift, 4 * pulse]; }
      let glow1 = [0, 0, 0, 0]; if (st.check) { const [cx, cy] = center(st.kings[st.side]); glow1 = [cx, cy, 0.5, 6 * (0.75 + 0.25 * Math.sin(c.t * 6))]; }

      if (!hdr || hdr.w !== W || hdr.h !== H) { drop(hdr); drop(stat); hdr = makeTarget(W, H, true, true); stat = makeTarget(W, H, false, false); statKey = ''; }
      gl.disable(gl.BLEND);
      const S = scene.u, set1i = (n, v) => gl.uniform1i(S[n], v);
      const key = [W, H, bx * rs, by * rs, size * rs].join();
      gl.useProgram(scene.p);
      if (key !== statKey) {

        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
        useTexture(gl, 1, hdr.tex); set1i('uStatic', 1);
        gl.bindFramebuffer(gl.FRAMEBUFFER, stat.fbo); gl.viewport(0, 0, W, H);
        set1i('uPass', 1); gl.uniform2f(S.uRes, W, H); gl.uniform3f(S.uBoard, bx * rs, by * rs, size * rs);
        gl.drawArrays(gl.TRIANGLES, 0, 3); statKey = key;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, hdr.fbo); gl.viewport(0, 0, W, H);
      set1i('uPass', 0);
      useTexture(gl, 1, stat.tex); set1i('uStatic', 1);
      gl.uniform2f(S.uRes, W, H); gl.uniform3f(S.uBoard, bx * rs, by * rs, size * rs); gl.uniform1f(S.uTime, c.t);
      gl.uniform1iv(S.uPieces, pieces); gl.uniform1iv(S.uMarks, marks);
      gl.uniform4fv(S.uMov, movers); gl.uniform1fv(S.uMovScale, mscale);
      gl.uniform4f(S.uOpt, 1, 23, 1, 1);
      gl.uniform4fv(S.uGlow0, glow0); gl.uniform3f(S.uGlow0Col, 1, 0.62, 0.28);
      gl.uniform4fv(S.uGlow1, glow1); gl.uniform3f(S.uGlow1Col, 1, 0.12, 0.06);
      gl.uniform1f(S.uTopZ, topZ);
      gl.uniform4f(S.uSun, look.sunDir[0], look.sunDir[1], look.sunDir[2], look.sunI); gl.uniform3fv(S.uSunCol, look.sunCol);
      gl.uniform1f(S.uNight, night); gl.uniform1f(S.uRain, 0); gl.uniform1f(S.uFlash, 0); gl.uniform1f(S.uDusk, look.dusk);
      gl.uniform4fv(S.uPL, L.pl); gl.uniform4fv(S.uPLCol, L.col); set1i('uNPL', L.n); set1i('uNLantern', L.nl);
      gl.uniform4fv(S.uFish, F.a); gl.uniform4fv(S.uFishK, F.k); set1i('uNFish', F.n);
      gl.uniform4fv(S.uRip, pond.ripU()); gl.uniform4fv(S.uFood, pond.foodU(c.t));
      gl.uniform1iv(S.uSunk, sunk); set1i('uSinkSlot', sinkSlot); gl.uniform1f(S.uSinkT, sinkT);
      gl.uniform4f(S.uArrow, 0, 0, 0, 0); gl.uniform1f(S.uArrowA, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindTexture(gl.TEXTURE_2D, hdr.tex); if (hdr.levels > 1) gl.generateMipmap(gl.TEXTURE_2D);
      bindTarget(gl, target);
      gl.useProgram(post.p);
      useTexture(gl, 0, hdr.tex); gl.uniform1i(post.u.uTex, 0);
      gl.uniform2f(post.u.uOutRes, c.w, c.h); gl.uniform1f(post.u.uBloom, 1); gl.uniform1f(post.u.uExposure, look.exposure);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },

    _api: this_api = { noEngine: false, look,
      async playMove(f, t) { const sqn = (n) => (n.charCodeAt(0) - 97) + 8 * (n.charCodeAt(1) - 49); const m = st.moves.map((w) => ({ w, ...unpack(w) })).find((q) => q.from === sqn(f) && q.to === sqn(t) && (q.promo === 0 || q.promo === 5)); return m ? applyMove(m.w, m) : false; },
      dbg() { gl.bindFramebuffer(gl.FRAMEBUFFER, stat.fbo); const px = new Uint8Array(4 * 5); const out = []; for (const [x, y] of [[stat.w >> 1, stat.h >> 1], [stat.w >> 2, stat.h >> 1], [10, 10]]) { gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); out.push(Array.from(px.slice(0, 4))); } const err = gl.getError(); return { out, err, w: stat.w, h: stat.h, key: statKey }; },
      get state() { return st; }, get ready() { return ready; }, get rect() { return lastRect; }, click: clickSquare, get hist() { return hist; }, newGame, engineReply, setLevel: (l) => { level = l; } },
  };
}
