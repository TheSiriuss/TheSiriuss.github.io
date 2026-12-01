import { bindTarget } from '../gl.js';
import { createCards } from '../cards.js';
import { createDimBg } from '../dimbg.js';
import * as C from '../crypto.js';

const CW = 1300, CH = 640;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const inEll = (x, y, cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
const segDist = (px, py, ax, ay, bx, by) => {
  const vx = bx - ax, vy = by - ay, t = clamp(((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy), 0, 1);
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
};
const ring = (x, y, cx, cy, rx, ry, th) => Math.abs(Math.sqrt(inEll(x, y, cx, cy, rx, ry)) - 1) * Math.min(rx, ry) < th / 2;
function inTri(x, y, ax, ay, bx, by, cx, cy) {
  const d = (px, py, qx, qy, rx, ry) => (px - rx) * (qy - ry) - (qx - rx) * (py - ry);
  const d1 = d(x, y, ax, ay, bx, by), d2 = d(x, y, bx, by, cx, cy), d3 = d(x, y, cx, cy, ax, ay);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}
function faceDots(blink, twitch) {
  const on = new Uint8Array(256);
  const earS = (ax, ay, bx, by, cx, cy) => (x, y) => segDist(x, y, ax, ay, bx, by) < 0.62 || segDist(x, y, bx, by, cx, cy) < 0.62;
  const l = earS(2.1, 7.2, 3.0, 1.2, 6.6, 4.7), r = earS(13.9, 7.2, 13.0, 1.2, 9.4, 4.7);
  const wh = [[0.2, 10.2 + twitch, 4.1, 10.9], [0.2, 12.4 + twitch, 4.1, 11.9], [15.8, 10.2 + twitch, 11.9, 10.9], [15.8, 12.4 + twitch, 11.9, 11.9]];
  for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
    const x = i + 0.5, y = j + 0.5;
    let v = false;
    if (!(y < 4.6 && x > 3 && x < 13) && ring(x, y, 8, 9.3, 6.4, 5.0, 1.15)) v = true;
    if (l(x, y) || r(x, y)) v = true;
    if (blink) { if (segDist(x, y, 3.9, 8.9, 6.5, 8.9) < 0.6 || segDist(x, y, 9.5, 8.9, 12.1, 8.9) < 0.6) v = true; }
    else if (inEll(x, y, 5.2, 8.7, 1.15, 1.55) < 1 || inEll(x, y, 10.8, 8.7, 1.15, 1.55) < 1) v = true;
    if (inTri(x, y, 7.0, 10.3, 9.0, 10.3, 8.0, 11.6) || segDist(x, y, 8, 11.6, 8, 12.5) < 0.5 || segDist(x, y, 8, 12.5, 6.7, 13.3) < 0.5 || segDist(x, y, 8, 12.5, 9.3, 13.3) < 0.5) v = true;
    for (const w of wh) if (segDist(x, y, w[0], w[1], w[2], w[3]) < 0.5) v = true;
    on[j * 16 + i] = v ? 1 : 0;
  }
  return on;
}
const FACES = { open: faceDots(false, 0), blink: faceDots(true, 0), twitch: faceDots(false, 0.9) };
function logo(ctx, x, y, size, color, t) {
  const cyc = t % 5.2, blink = cyc > 3.0 && cyc < 3.18, twitch = Math.sin(6.2832 * t / 3.1) > 0.9;
  const dots = blink ? FACES.blink : twitch ? FACES.twitch : FACES.open, pitch = size / 16;
  ctx.fillStyle = color;
  for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) if (dots[j * 16 + i]) { ctx.beginPath(); ctx.arc(x + (i + 0.5) * pitch, y + (j + 0.5) * pitch, pitch * 0.38, 0, 7); ctx.fill(); }
}

function fit(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text; while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}
function wrap(ctx, text, maxW, maxLines) {
  const words = text.split(' '), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  lines.push(cur); return lines.slice(0, maxLines);
}

const PAL = [
  { accent: '#f0b35b', alice: '#5fd6e0', bob: '#f0b35b', paper: '#eee5d1', mist: '#93a1b8', red: '#ff6a5a', green: '#7be3a1' },
  { accent: '#ffaf5f', alice: '#5fd7d7', bob: '#ffaf5f', paper: '#e4e4e4', mist: '#8a8a8a', red: '#ff5f5f', green: '#87d787' },
  { accent: '#ffff55', alice: '#55ffff', bob: '#ffff55', paper: '#ffffff', mist: '#aaaaaa', red: '#ff5555', green: '#55ff55' },
  { accent: '#e8e8e8', alice: '#e8e8e8', bob: '#e8e8e8', paper: '#e8e8e8', mist: '#9a9a9a', red: '#e8e8e8', green: '#e8e8e8' },
];

export function createCrypto(gl, assets, dom, opts = {}) {
  const { index, deterministic, shared } = opts;
  const bg = createDimBg(gl);
  const cards = createCards(gl);
  const cvs = document.createElement('canvas'); cvs.width = CW; cvs.height = CH;
  let TW = CW, TH = CH, LW = CW, LH = CH, portrait = false, touch = false;
  const g2 = cvs.getContext('2d');
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, CW, CH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);

  let alice, bob, sas, log, stolen, armTamper, selected, nowT = 0, lastRect = null, lastK = 1, visible = false;
  let caption = '', story = 0;
  const zero = (b) => b.every((x) => x === 0);
  const card = { tilt: [0, 0], hover: 0 };
  const DEFAULT_CAPTION = 'Type a message and press “Alice sends”, or play the demo.';
  const say = (text) => { caption = text; };

  function reset(withDemo = true) {
    story++;
    if (deterministic) { let s = 12345; C.setRandom((n) => Uint8Array.from({ length: n }, () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) >> 16) & 255)); }
    const ah = C.newKeyPair(), bh = C.newKeyPair();
    const shared0 = C.hkdf(new Uint8Array(32), C.x25519(ah.priv, bh.pub), C.enc.encode('Embertarn session (demo)'), 32);
    alice = { name: 'alice', hs: ah, rs: C.initRatchet(shared0, { initiator: true, remotePub: bh.pub }), lastPub: null };
    bob = { name: 'bob', hs: bh, rs: C.initRatchet(shared0, { initiator: false, local: bh }), lastPub: null };
    sas = C.sas(ah.pub, bh.pub);
    log = []; stolen = null; armTamper = false; selected = -1; caption = DEFAULT_CAPTION;
    if (withDemo) { for (const [w, text] of DEMO) send(w, text, true); demoDone(); }
    syncDom();
  }
  const DEMO = [['alice', 'Hi Bob, are you there?'], ['bob', 'Yes! What’s up?'], ['alice', 'Meet me at nine.'], ['bob', 'Where?']];
  function demoDone() { selected = log.length - 1; }

  function peek(entry) {
    const h = C.parseHeader(entry.header), s = stolen.snap;
    if (!C.ctEq(h.pub, s.pub) || h.n < s.ns) return null;
    let ck = s.ck, mk; for (let i = s.ns; i <= h.n; i++) [ck, mk] = C.kdfCK(ck);
    return C.xchachaOpen(mk, entry.body.slice(0, 24), entry.body.slice(24), entry.header);
  }

  function send(from, text, silent = false) {
    const S = from === 'alice' ? alice : bob, R = from === 'alice' ? bob : alice;
    if (zero(S.rs.cks)) return null;
    const m = C.ratchetEncrypt(S.rs, C.enc.encode(text));
    let wire = m.body, tampered = false;
    if (armTamper && !silent) { wire = m.body.slice(); wire[24 + Math.min(2, m.sealed.length - 17)] ^= 1 << 3; tampered = true; armTamper = false; }
    const res = C.ratchetDecrypt(R.rs, m.header, wire);
    const pubHex = C.hex(C.parseHeader(m.header).pub);
    const e = {
      id: log.length, from, text, n: m.n, pn: C.parseHeader(m.header).pn, pub: pubHex, header: m.header, body: wire,
      newDH: S.lastPub !== pubHex, keyHex: C.hex(m.msgKey), tampered, ok: !!res.plain, error: res.error || null,
      plain: res.plain ? C.dec.decode(res.plain) : null, born: silent ? -10 : nowT, thief: null, afterTheft: !!stolen, y: null,
    };
    S.lastPub = pubHex;
    if (stolen) {
      let plain = null;
      if (from === 'alice') plain = tampered ? null : peek(e);
      else { const r = C.ratchetDecrypt(stolen.clone, m.header, wire); plain = r.plain || null; }
      e.thief = plain ? { read: true, text: C.dec.decode(plain) } : { read: false };
    }
    log.push(e);
    if (!silent) {
      selected = e.id;
      const who = from === 'alice' ? 'Alice → Bob' : 'Bob → Alice';
      if (tampered) say('One bit was flipped in transit. Bob rejects the message and nothing is decrypted.');
      else if (e.thief && e.thief.read) say(`${who}: the thief has the same chain keys, so he can read this one too.`);
      else if (e.thief && !e.thief.read) say('This message uses a new key pair the thief never saw. He is locked out again.');
      else if (e.newDH && log.length > 3) say(`${who}: each reply carries a new key pair (◆) that both sides mix into the chain.`);
      else say(`${who}: encrypted with a one-time key. The network sees only random-looking bytes.`);
      syncDom();
    }
    return e;
  }

  function doSteal() {
    if (stolen) return;
    const cl = C.cloneRatchet(alice.rs);
    stolen = { clone: cl, snap: { pub: cl.local.pub.slice(), ck: cl.cks.slice(), ns: cl.ns }, at: log.length };
    say('A thief copies Alice’s keys. Old messages stay locked because their keys are already erased.');
    syncDom();
  }

  async function playStory() {
    reset(false); const my = story;
    const wait = (ms) => sleep(deterministic ? 20 : ms);
    const ok = () => my === story;
    const stepTo = async (fn, ms = 2300) => { if (!ok()) return false; fn(); await wait(ms); return ok(); };
    say('Alice and Bob chat. Every message gets its own one-time key.'); await wait(1500);
    if (!await stepTo(() => send('alice', 'Hi Bob, are you there?'))) return;
    if (!await stepTo(() => send('bob', 'Yes! What’s up?'))) return;
    if (!await stepTo(() => send('alice', 'Meet me at nine.'))) return;
    if (!await stepTo(doSteal, 2600)) return;
    if (!await stepTo(() => send('alice', 'Bring the documents.'))) return;
    if (!await stepTo(() => send('bob', 'OK, on my way.'))) return;
    if (!await stepTo(() => send('alice', 'Great, see you soon!'), 2800)) return;
    if (!await stepTo(() => { armTamper = true; say('Now someone flips one bit of the next message in transit…'); syncDom(); }, 2200)) return;
    if (!await stepTo(() => send('alice', 'Transfer the money.'), 2600)) return;
    say('New keys all the time, and tampering is caught. Now try it yourself.');
  }

  const el = (id) => document.getElementById(id);
  function syncDom() {
    const btn = (a) => dom.ctl && dom.ctl.querySelector(`[data-act="${a}"]`);
    if (!dom.ctl) return;
    btn('bob').disabled = zero(bob.rs.cks);
    btn('flip').classList.toggle('on', armTamper);
    btn('flip').textContent = armTamper ? 'Bit flip armed' : 'Flip a bit';
    btn('steal').classList.toggle('on', !!stolen);
    btn('steal').textContent = stolen ? 'Keys stolen' : 'Steal Alice’s keys';
  }
  if (dom.ctl) {
    dom.ctl.addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b || b.disabled || b.closest('.tiers')) return;
      settle();
      const text = (el('cr-text').value || 'Hello!').slice(0, 30);
      const a = b.dataset.act;
      if (a === 'alice' || a === 'bob') { story++; send(a, text); }
      else if (a === 'flip') { armTamper = !armTamper; say(armTamper ? 'The next message will have one bit flipped in transit.' : DEFAULT_CAPTION); syncDom(); }
      else if (a === 'steal') doSteal();
      else if (a === 'story') playStory();
      else if (a === 'reset') reset(true);
    });
    el('cr-text').addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') { settle(); story++; send('alice', ev.target.value || 'Hello!'); } });
  }

  const WY = 60, WH = 420, WW = 410, WXA = 24, WXB = CW - 24 - WW, WC = CW / 2;
  const ROW0 = 160, ROWH = 80, ROWS = 4, BH = 56;
  const P_ROWS = 3, P_PAD = 12, P_WY = 60, P_WH = 186, P_RC = 117, P_RH = 38, P_NY = 254, P_NH = 194, P_NC = 314, P_NRH = 52, P_BY = 456;
  addEventListener('pointerdown', (ev) => {
    if (!visible || !lastRect || ev.target.closest('button, input')) return;
    const r = lastRect, k = lastK;
    const lx = ((ev.clientX - (r.x - r.w / 2) * k) / (r.w * k)) * LW, ly = ((ev.clientY - (r.y - r.h / 2) * k) / (r.h * k)) * LH;
    if (lx < 0 || ly < 0 || lx > LW || ly > LH) return;
    let first, slot, rows;
    if (portrait) {
      rows = P_ROWS; first = Math.max(0, log.length - rows);
      slot = ly < P_NY ? Math.round((ly - P_RC) / P_RH) : Math.round((ly - P_NC) / P_NRH);
      if (ly < P_WY || ly > P_NY + P_NH) slot = -1;
    } else { rows = ROWS; first = Math.max(0, log.length - rows); slot = Math.round((ly - ROW0) / ROWH); }
    if (slot >= 0 && slot < rows && log[first + slot]) { selected = first + slot; syncDom(); }
  });

  const AMBER = '#f0b35b', RED = '#ff6a5a', GREEN = '#7be3a1', PAPER = '#eee5d1', MIST = '#93a1b8', LINE = 'rgba(238,229,209,0.12)';
  const SANS = '"Alegreya Sans", "Alegreya", system-ui, sans-serif', MONO = 'ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace';
  const ease = (x) => { x = clamp(x, 0, 1); return 1 - Math.pow(1 - x, 3); };
  const clock = (id) => { const s = 21 * 3600 + 4 * 60 + 10 + id * 7; return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':'); };
  const keyColor = (hex) => (shared.tier === 3 ? PAPER : `hsl(${parseInt(hex.slice(0, 4), 16) % 360}, ${shared.tier === 2 ? 100 : 60}%, ${shared.tier === 2 ? 62 : 66}%)`);
  const hline = (x, x0, x1, y) => { x.beginPath(); x.moveTo(x0, y + 0.5); x.lineTo(x1, y + 0.5); x.stroke(); };

  function row(x, px, me, e, cy, t, P) {
    const mine = e.from === me, age = t - e.born, arrived = age >= 1.1;
    if (!mine && !arrived) return;
    const fa = mine ? ease(age / 0.25) : ease((age - 1.1) / 0.25);
    const rej = !mine && !e.ok, nick = e.from === 'alice' ? 'Alice' : 'Bob', col = e.from === 'alice' ? P.alice : P.bob;
    x.globalAlpha = fa;
    if (e.id === selected) { x.fillStyle = 'rgba(238,229,209,0.05)'; x.fillRect(px + 1, cy - 30, WW - 2, 60); x.fillStyle = col; x.fillRect(px + 1, cy - 30, 2, 60); }
    x.textAlign = 'left'; x.textBaseline = 'middle';
    x.font = `500 13px ${MONO}`; x.fillStyle = P.mist; x.fillText(clock(e.id), px + 16, cy - 11);
    x.font = `700 13px ${MONO}`; x.fillStyle = col; x.fillText(nick, px + 16 + 80, cy - 11);
    if (mine) {
      x.textAlign = 'right'; x.font = `500 13px ${MONO}`;
      if (e.tampered) { x.fillStyle = P.red; x.fillText('✗ not delivered', px + WW - 16, cy - 11); }
      else { x.fillStyle = arrived ? P.green : P.mist; x.fillText(arrived ? '✓✓' : '✓', px + WW - 16, cy - 11); }
      x.textAlign = 'left';
    }
    x.font = `500 18px ${MONO}`; x.fillStyle = rej ? P.red : P.paper;
    x.fillText(fit(x, rej ? '✗ rejected: altered' : e.text, WW - 32), px + 16, cy + 13);
    x.globalAlpha = 1;
  }

  function tuiWindow(px, me, t, vis) {
    const x = g2, P = PAL[shared.tier], isA = me === 'alice';
    x.fillStyle = 'rgb(7,11,14)'; x.beginPath(); x.roundRect(px, WY, WW, WH, 6); x.fill();
    x.strokeStyle = LINE; x.lineWidth = 1; x.beginPath(); x.roundRect(px + 0.5, WY + 0.5, WW - 1, WH - 1, 6); x.stroke();
    hline(x, px, px + WW, WY + 48); hline(x, px, px + WW, WY + WH - 38);
    logo(x, px + 14, WY + 10, 28, P.accent, t);
    x.textAlign = 'left'; x.textBaseline = 'middle';
    x.fillStyle = P.accent; x.font = `700 14px ${MONO}`; x.fillText('EMBERTARN', px + 52, WY + 24);
    const nw = x.measureText('EMBERTARN').width;
    x.fillStyle = isA ? P.alice : P.bob; x.font = `500 14px ${MONO}`; x.fillText(isA ? 'Alice' : 'Bob', px + 52 + nw + 14, WY + 24);
    x.textAlign = 'right'; x.font = `500 12px ${MONO}`; x.fillStyle = P.mist; x.fillText(`${isA ? 'Bob' : 'Alice'} online`, px + WW - 16, WY + 24);
    const ow = x.measureText(`${isA ? 'Bob' : 'Alice'} online`).width;
    x.fillStyle = P.green; x.beginPath(); x.arc(px + WW - 16 - ow - 9, WY + 24, 3, 0, 7); x.fill();
    x.textAlign = 'left';
    vis.forEach((e) => { if (e.y !== null) row(x, px, me, e, e.y, t, P); });
    if (!vis.length) { x.fillStyle = P.mist; x.font = `500 15px ${MONO}`; x.textAlign = 'center'; x.fillText('No messages yet', px + WW / 2, WY + WH / 2); x.textAlign = 'left'; }
    const fy = WY + WH - 19;
    x.font = `700 16px ${MONO}`; x.fillStyle = P.accent; x.fillText('›', px + 16, fy);
    if (Math.floor(t * 1.6) % 2 === 0) { x.fillStyle = 'rgba(238,229,209,0.55)'; x.fillRect(px + 32, fy - 8, 9, 16); }
    x.textAlign = 'right'; x.font = `500 12px ${MONO}`; x.fillStyle = P.mist; x.fillText('end-to-end encrypted', px + WW - 16, fy); x.textAlign = 'left';
  }

  function rowP(x, e, cy, t, P) {
    const px = P_PAD, ww = LW - 2 * P_PAD, mine = e.from === 'alice', age = t - e.born, arrived = age >= 1.1;
    if (!mine && !arrived) return;
    const fa = mine ? ease(age / 0.25) : ease((age - 1.1) / 0.25);
    const rej = !mine && !e.ok, col = e.from === 'alice' ? P.alice : P.bob;
    x.globalAlpha = fa;
    if (e.id === selected) { x.fillStyle = 'rgba(238,229,209,0.05)'; x.fillRect(px + 1, cy - 18, ww - 2, 36); x.fillStyle = col; x.fillRect(px + 1, cy - 18, 2, 36); }
    x.textAlign = 'left'; x.textBaseline = 'middle';
    x.font = `500 12px ${MONO}`; x.fillStyle = P.mist; x.fillText(clock(e.id), px + 12, cy - 8);
    x.font = `700 12px ${MONO}`; x.fillStyle = col; x.fillText(e.from === 'alice' ? 'Alice' : 'Bob', px + 12 + 68, cy - 8);
    if (mine) {
      x.textAlign = 'right'; x.font = `500 12px ${MONO}`;
      if (e.tampered) { x.fillStyle = P.red; x.fillText('✗ not delivered', px + ww - 12, cy - 8); }
      else { x.fillStyle = arrived ? P.green : P.mist; x.fillText(arrived ? '✓✓' : '✓', px + ww - 12, cy - 8); }
      x.textAlign = 'left';
    }
    x.font = `500 15px ${MONO}`; x.fillStyle = rej ? P.red : P.paper;
    x.fillText(fit(x, rej ? '✗ rejected: altered' : e.text, ww - 24), px + 12, cy + 9);
    x.globalAlpha = 1;
  }

  function drawP(t, dt) {
    const x = g2, P = PAL[shared.tier], px = P_PAD, ww = LW - 2 * P_PAD;
    x.setTransform(TW / LW, 0, 0, TH / LH, 0, 0);
    x.clearRect(0, 0, LW, LH); x.textBaseline = 'middle';
    x.fillStyle = 'rgba(10,15,18,0.94)'; x.beginPath(); x.roundRect(0, 0, LW, LH, 10); x.fill();
    x.strokeStyle = LINE; x.lineWidth = 1; x.beginPath(); x.roundRect(0.5, 0.5, LW - 1, LH - 1, 10); x.stroke();

    x.fillStyle = PAPER; x.font = `500 15px ${SANS}`; x.textAlign = 'left';
    const lines = wrap(x, caption || DEFAULT_CAPTION, LW - 2 * P_PAD, 3), y0 = 30 - (lines.length - 1) * 9;
    lines.forEach((l, i) => x.fillText(l, P_PAD, y0 + i * 18));

    const first = Math.max(0, log.length - P_ROWS), vis = log.slice(first);
    vis.forEach((e, i) => { if (e.ps == null) e.ps = i; e.ps += (i - e.ps) * Math.min(1, dt * 12); });

    x.fillStyle = 'rgb(7,11,14)'; x.beginPath(); x.roundRect(px, P_WY, ww, P_WH, 6); x.fill();
    x.strokeStyle = LINE; x.beginPath(); x.roundRect(px + 0.5, P_WY + 0.5, ww - 1, P_WH - 1, 6); x.stroke();
    hline(x, px, px + ww, P_WY + 34); hline(x, px, px + ww, P_WY + P_WH - 28);
    logo(x, px + 10, P_WY + 7, 20, P.accent, t);
    x.textAlign = 'left'; x.fillStyle = P.accent; x.font = `700 13px ${MONO}`; x.fillText('EMBERTARN', px + 38, P_WY + 17);
    const nw = x.measureText('EMBERTARN').width;
    x.fillStyle = P.alice; x.font = `500 13px ${MONO}`; x.fillText('Alice', px + 38 + nw + 10, P_WY + 17);
    x.textAlign = 'right'; x.font = `500 11px ${MONO}`; x.fillStyle = P.mist; x.fillText('Bob online', px + ww - 12, P_WY + 17);
    const ow = x.measureText('Bob online').width;
    x.fillStyle = P.green; x.beginPath(); x.arc(px + ww - 12 - ow - 8, P_WY + 17, 3, 0, 7); x.fill();
    x.save(); x.beginPath(); x.rect(px, P_WY + 35, ww, P_WH - 64); x.clip();
    vis.forEach((e) => rowP(x, e, P_RC + e.ps * P_RH, t, P));
    x.restore();
    if (!vis.length) { x.fillStyle = P.mist; x.font = `500 14px ${MONO}`; x.textAlign = 'center'; x.fillText('No messages yet', px + ww / 2, P_RC + P_RH); }
    const fy = P_WY + P_WH - 14;
    x.textAlign = 'left'; x.font = `700 15px ${MONO}`; x.fillStyle = P.accent; x.fillText('›', px + 12, fy);
    if (Math.floor(t * 1.6) % 2 === 0) { x.fillStyle = 'rgba(238,229,209,0.55)'; x.fillRect(px + 26, fy - 7, 8, 14); }
    x.textAlign = 'right'; x.font = `500 11px ${MONO}`; x.fillStyle = P.mist; x.fillText('end-to-end encrypted', px + ww - 12, fy);

    x.strokeStyle = LINE; x.beginPath(); x.roundRect(px + 0.5, P_NY + 0.5, ww - 1, P_NH - 1, 6); x.stroke();
    hline(x, px, px + ww, P_NY + 30);
    x.textAlign = 'left'; x.fillStyle = MIST; x.font = `600 11px ${MONO}`; x.fillText('WHAT THE NETWORK SEES', px + 12, P_NY + 15);
    x.textAlign = 'right';
    if (stolen) { x.fillStyle = RED; x.font = `600 11px ${MONO}`; x.fillText('THIEF HAS ALICE’S KEYS', px + ww - 12, P_NY + 15); }
    else { x.fillStyle = 'rgba(147,161,184,0.75)'; x.font = `500 12px ${SANS}`; x.fillText('only encrypted bytes', px + ww - 12, P_NY + 15); }
    x.save(); x.beginPath(); x.rect(px, P_NY + 31, ww, P_NH - 32); x.clip();
    vis.forEach((e, i) => {
      const cy = P_NC + e.ps * P_NRH, age = t - e.born, prog = clamp((age - 0.15) / 0.9, 0, 1), arrived = prog >= 1;
      x.globalAlpha = ease(age / 0.25);
      if (i > 0) { x.strokeStyle = 'rgba(238,229,209,0.06)'; hline(x, px + 10, px + ww - 10, Math.round(cy - P_NRH / 2)); }
      if (e.id === selected) { x.fillStyle = 'rgba(238,229,209,0.05)'; x.fillRect(px + 1, cy - P_NRH / 2 + 1, ww - 2, P_NRH - 2); }
      x.textAlign = 'left'; x.font = `500 15px ${MONO}`;
      x.fillStyle = MIST; x.fillText(e.from === 'alice' ? '→' : '←', px + 12, cy - 14);
      const hx = C.hex(e.body.slice(24, 24 + 8)), full = `${hx.slice(0, 4)} ${hx.slice(4, 8)} ${hx.slice(8, 12)} ${hx.slice(12, 16)}`;
      x.fillStyle = e.tampered ? RED : PAPER; x.fillText(full.slice(0, Math.ceil(full.length * prog)), px + 34, cy - 14);
      x.textAlign = 'right'; x.font = `500 12px ${MONO}`; x.fillStyle = MIST; x.fillText(`${e.body.length - 24} B`, px + ww - 12, cy - 14);
      if (e.newDH) { x.fillStyle = P.accent; x.fillText('◆', px + ww - 50, cy - 14); }
      x.textAlign = 'left';
      const kt = `key ${e.keyHex.slice(0, 4)}`, ky = cy + 3;
      x.font = `500 12px ${MONO}`; x.fillStyle = keyColor(e.keyHex); x.fillText(kt, px + 34, ky);
      const kw = x.measureText(kt).width;
      x.font = `500 12px ${SANS}`; x.fillStyle = MIST;
      if (arrived) { x.strokeStyle = 'rgba(147,161,184,0.8)'; x.lineWidth = 1; hline(x, px + 34, px + 34 + kw, ky); x.fillText('used once · erased', px + 34 + kw + 12, ky + 1); }
      else x.fillText('one-time key', px + 34 + kw + 12, ky + 1);
      x.globalAlpha = 1;
      if (e.thief && arrived) {
        x.font = `600 11px ${MONO}`;
        if (e.thief.read) { x.fillStyle = RED; x.fillText(`thief reads: “${fit(x, e.thief.text, ww - 150)}”`, px + 34, cy + 19); }
        else { x.fillStyle = GREEN; x.fillText('thief: locked out', px + 34, cy + 19); }
      }
    });
    x.restore(); x.globalAlpha = 1;
    if (!vis.length) { x.fillStyle = MIST; x.font = `500 14px ${SANS}`; x.textAlign = 'center'; x.fillText('Press “Alice sends” to start the chat.', px + ww / 2, P_NY + P_NH / 2 + 14); }

    if (LH < P_BY + 100) return;
    const by = P_BY;
    x.strokeStyle = LINE; x.lineWidth = 1; hline(x, P_PAD, LW - P_PAD, by);
    x.textAlign = 'left'; x.fillStyle = MIST; x.font = `500 13px ${SANS}`; x.fillText('Safety code', P_PAD, by + 20);
    const sl = x.measureText('Safety code').width;
    x.fillStyle = PAPER; x.font = `600 15px ${MONO}`; x.fillText(sas, P_PAD + sl + 10, by + 20);
    x.fillStyle = MIST; x.font = `500 12px ${SANS}`;
    wrap(x, 'Both sides see the same code. Compare it out loud to catch a man in the middle.', LW - 2 * P_PAD, 2).forEach((l, i) => x.fillText(l, P_PAD, by + 40 + i * 15));
    const e = log[selected];
    if (e) {
      const sealed = e.body.slice(24), body = sealed.slice(0, -16), tag = sealed.slice(-16), short = (b, n) => C.hex(b).slice(0, n) + '…';
      x.fillStyle = PAPER; x.font = `500 13px ${SANS}`;
      wrap(x, `Message #${e.id + 1}, ${e.from === 'alice' ? 'Alice → Bob' : 'Bob → Alice'} (values from the cipher running in this page)`, LW - 2 * P_PAD, 2).forEach((l, i) => x.fillText(l, P_PAD, by + 80 + i * 16));
      x.fillStyle = MIST; x.font = `500 11px ${MONO}`;
      x.fillText(`one-time key ${e.keyHex.slice(0, 12)}…  nonce ${short(e.body.slice(0, 24), 12)}`, P_PAD, by + 118);
      x.fillText(`ciphertext ${short(body, 12)} (${body.length} bytes)`, P_PAD, by + 134);
      x.fillText(`tag ${short(tag, 12)}  chain PN ${e.pn} · N ${e.n}`, P_PAD, by + 150);
    } else {
      x.fillStyle = MIST; x.font = `500 13px ${SANS}`;
      x.fillText(touch ? 'Tap a message to see its key, nonce, ciphertext and tag.' : 'Click a message to see its key, nonce, ciphertext and tag.', P_PAD, by + 84);
    }
  }

  function draw(t, dt) {
    if (portrait) return drawP(t, dt);
    const x = g2, P = PAL[shared.tier];
    x.setTransform(TW / CW, 0, 0, TH / CH, 0, 0);
    x.clearRect(0, 0, CW, CH); x.textBaseline = 'middle';
    x.fillStyle = 'rgba(10,15,18,0.94)'; x.beginPath(); x.roundRect(0, 0, CW, CH, 10); x.fill();
    x.strokeStyle = LINE; x.lineWidth = 1; x.beginPath(); x.roundRect(0.5, 0.5, CW - 1, CH - 1, 10); x.stroke();

    const cap = caption || DEFAULT_CAPTION;
    x.fillStyle = PAPER; x.font = `500 18px ${SANS}`; x.textAlign = 'left';
    const lines = wrap(x, cap, CW - 48, 2), lh = 22, y0 = 30 - (lines.length - 1) * lh / 2;
    lines.forEach((l, i) => x.fillText(l, 24, y0 + i * lh));

    const first = Math.max(0, log.length - ROWS), vis = log.slice(first);
    vis.forEach((e, i) => { const target = ROW0 + i * ROWH; if (e.y === null) e.y = target; e.y += (target - e.y) * Math.min(1, dt * 12); });

    const mx = WXA + WW + 10, mw = WXB - mx - 10;
    x.strokeStyle = LINE; x.lineWidth = 1; x.beginPath(); x.roundRect(mx + 0.5, WY + 0.5, mw - 1, WH - 1, 6); x.stroke();
    hline(x, mx, mx + mw, WY + 48);
    x.textAlign = 'left'; x.fillStyle = MIST; x.font = `600 12px ${MONO}`; x.fillText('WHAT THE NETWORK SEES', mx + 16, WY + 18);
    if (stolen) { x.fillStyle = RED; x.font = `600 12px ${MONO}`; x.fillText('THIEF HAS ALICE’S KEYS', mx + 16, WY + 34); }
    else { x.fillStyle = 'rgba(147,161,184,0.75)'; x.font = `500 13px ${SANS}`; x.fillText('only encrypted bytes', mx + 16, WY + 34); }

    tuiWindow(WXA, 'alice', t, vis); tuiWindow(WXB, 'bob', t, vis);

    vis.forEach((e, i) => {
      const cy = e.y, age = t - e.born, prog = clamp((age - 0.15) / 0.9, 0, 1), arrived = prog >= 1, fa = ease(age / 0.25);
      const fromA = e.from === 'alice', sel = e.id === selected;
      x.globalAlpha = fa;
      if (i > 0) { x.strokeStyle = 'rgba(238,229,209,0.06)'; hline(x, mx + 12, mx + mw - 12, Math.round(cy - ROWH / 2)); }
      if (sel) { x.fillStyle = 'rgba(238,229,209,0.05)'; x.fillRect(mx + 1, cy - 30, mw - 2, 60); }
      x.textAlign = 'left'; x.font = `500 16px ${MONO}`;
      x.fillStyle = MIST; x.fillText(fromA ? '→' : '←', mx + 16, cy - 9);
      const hx = C.hex(e.body.slice(24, 24 + 8)), full = `${hx.slice(0, 4)} ${hx.slice(4, 8)} ${hx.slice(8, 12)} ${hx.slice(12, 16)}`;
      const shown = full.slice(0, Math.ceil(full.length * prog));
      x.fillStyle = e.tampered ? RED : PAPER; x.fillText(shown, mx + 40, cy - 9);
      x.textAlign = 'right'; x.font = `500 13px ${MONO}`; x.fillStyle = MIST; x.fillText(`${e.body.length - 24} B`, mx + mw - 16, cy - 9);
      if (e.newDH) { x.fillStyle = P.accent; x.fillText('◆', mx + mw - 58, cy - 9); }
      x.textAlign = 'left';
      const kt = `key ${e.keyHex.slice(0, 4)}`, ky = cy + 14;
      x.font = `500 13px ${MONO}`; x.fillStyle = keyColor(e.keyHex); x.fillText(kt, mx + 40, ky);
      const kw = x.measureText(kt).width;
      x.font = `500 13px ${SANS}`; x.fillStyle = MIST;
      if (arrived) { x.strokeStyle = 'rgba(147,161,184,0.8)'; x.lineWidth = 1; hline(x, mx + 40, mx + 40 + kw, ky); x.fillText('used once · erased', mx + 40 + kw + 14, ky + 1); }
      else x.fillText('one-time key', mx + 40 + kw + 14, ky + 1);
      x.globalAlpha = 1;
      if (e.thief && arrived) {
        x.textAlign = 'left'; x.font = `600 12px ${MONO}`;
        if (e.thief.read) { x.fillStyle = RED; x.fillText(`thief reads: “${fit(x, e.thief.text, 230)}”`, mx + 40, cy + 33); }
        else { x.fillStyle = GREEN; x.fillText('thief: locked out', mx + 40, cy + 33); }
      }
    });
    if (!vis.length) { x.fillStyle = MIST; x.font = `500 15px ${SANS}`; x.textAlign = 'center'; x.fillText('Press “Alice sends” to start the chat.', mx + mw / 2, WY + WH / 2); }

    x.strokeStyle = LINE; x.lineWidth = 1; hline(x, 24, CW - 24, 498);
    x.textAlign = 'left'; x.fillStyle = MIST; x.font = `500 14px ${SANS}`; x.fillText('Safety code', 24, 524);
    x.fillStyle = PAPER; x.font = `600 17px ${MONO}`; x.fillText(sas, 116, 524);
    const sw = x.measureText(sas).width;
    x.fillStyle = MIST; x.font = `500 14px ${SANS}`; x.fillText('Both sides see the same code. Compare it out loud to catch a man in the middle.', 116 + sw + 24, 524);
    const e = log[selected];
    if (e) {
      const sealed = e.body.slice(24), body = sealed.slice(0, -16), tag = sealed.slice(-16), short = (b, n) => C.hex(b).slice(0, n) + '…';
      x.fillStyle = PAPER; x.font = `500 14px ${SANS}`; x.fillText(`Message #${e.id + 1}, ${e.from === 'alice' ? 'Alice → Bob' : 'Bob → Alice'} (values from the cipher running in this page)`, 24, 558);
      x.fillStyle = MIST; x.font = `500 13px ${MONO}`;
      x.fillText(`one-time key ${e.keyHex.slice(0, 12)}…    nonce ${short(e.body.slice(0, 24), 12)}`, 24, 584);
      x.fillText(`ciphertext ${short(body, 12)} (${body.length} bytes)    tag ${short(tag, 12)}    chain PN ${e.pn} · N ${e.n}`, 24, 606);
    } else { x.fillStyle = MIST; x.font = `500 14px ${SANS}`; x.fillText(touch ? 'Tap a message to see its key, nonce, ciphertext and tag.' : 'Click a message to see its key, nonce, ciphertext and tag.', 24, 566); }
  }

  function upload() {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cvs);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  function portraitRect(c) {
    const k = c.k, m = 12 / k, foot = 40 / k;
    const top = dom.ctl ? dom.ctl.closest('.slide').querySelector('.stack').getBoundingClientRect().bottom / k : 0.2 * c.h;
    const full = c.w - 2 * m;
    let ctlH = 0;
    if (dom.ctl) { dom.ctl.style.width = `${(full * k).toFixed(0)}px`; ctlH = dom.ctl.offsetHeight / k; }
    const avail = c.h - top - ctlH - foot - 3 * m;
    let w = full, h = w * LH / LW;
    if (h > avail) { h = Math.max(160 / k, avail); w = h * LW / LH; }
    w = Math.round(w / 2) * 2; h = Math.round(w * LH / LW / 2) * 2;
    const slack = Math.max(0, avail - h), y0 = top + m + slack * 0.3;
    if (dom.ctl) dom.ctl.style.transform = `translate(${(m * k).toFixed(1)}px, ${((y0 + h + m) * k).toFixed(1)}px)`;
    return { x: Math.round(c.w / 2), y: y0 + h / 2, w, h };
  }

  function compactRect(c) {
    const k = c.k, m = 12 / k, right = 44 / k;
    const h = Math.round((c.h - 2 * m) / 2) * 2, w = Math.round(h * LW / LH / 2) * 2;
    const top = dom.ctl ? dom.ctl.closest('.slide').querySelector('.stack').getBoundingClientRect().bottom / k : 0.3 * c.h;
    if (dom.ctl) {
      dom.ctl.style.width = `${((c.w - w - right - 3 * m) * k).toFixed(0)}px`;
      dom.ctl.style.transform = `translate(${(m * k).toFixed(1)}px, ${((top + m) * k).toFixed(1)}px)`;
    }
    return { x: Math.round(c.w - right - w / 2), y: c.h / 2, w, h };
  }

  const pending = [() => reset(false), ...DEMO.map(([w, text]) => () => send(w, text, true)), () => { demoDone(); syncDom(); }];
  const settle = () => { while (pending.length) pending.shift()(); };
  const now = (f) => (...a) => { settle(); return f(...a); };
  const api = { send: now(send), get log() { settle(); return log; }, get rect() { return lastRect; }, get selected() { settle(); return selected; }, steal: now(doSteal), playStory: now(playStory), reset: now(reset), get caption() { settle(); return caption; } };

  return {
    prewarm: () => pending.map(() => () => { if (pending.length) pending.shift()(); }),
    render(target, c) {
      settle();
      nowT = c.t; lastK = c.k; touch = !!c.touch;
      visible = c.cur === index && !c.busy;
      const mode = c.portrait ? 'p' : c.h * c.k <= 500 ? 'c' : 'd';
      if (mode !== this._mode) {
        this._mode = mode; portrait = mode !== 'd'; LW = portrait ? 360 : CW; LH = mode === 'p' ? 620 : mode === 'c' ? 456 : CH; this._key = '';
        if (dom.ctl) { dom.ctl.style.width = ''; dom.ctl.style.transform = ''; }
        log.forEach((e) => { e.ps = null; });
      }
      let r;
      if (portrait) r = this._pr && this._key === `${c.w}x${c.h}x${c.k}x${document.body.classList.contains('ready')}` ? this._pr : (this._pr = mode === 'p' ? portraitRect(c) : compactRect(c));
      else {
        let w = Math.min(0.86 * c.w, 0.585 * c.h * CW / CH, 1.6 * c.h); w = Math.max(320, Math.round(w / 2) * 2);
        const h = Math.round(w * CH / CW / 2) * 2, left = Math.round(c.w / 2) - w / 2, top = Math.round(0.255 * c.h);
        r = { x: left + w / 2, y: top + h / 2, w, h };
      }
      if (r.w !== TW || r.h !== TH) { cvs.width = TW = r.w; cvs.height = TH = r.h; }
      draw(c.t, c.dt || 0.016); upload();
      bindTarget(gl, target);
      bg.draw(assets.bg, c);
      lastRect = r;
      cards.draw({ x: r.x, y: r.y, w: r.w, h: r.h, tilt: [0, 0], lift: 1, glow: 0, rim: 0, radius: 10, texA: tex, texB: null, mix: 0, cells: 30, sheen: 0 }, c.w, c.h, c.t);

      const key = portrait ? `${c.w}x${c.h}x${c.k}x${document.body.classList.contains('ready')}` : `${c.w}x${c.h}`;
      if (key !== (this._key || '') && dom.ctl) {
        this._key = key;
        const k = c.k;
        if (portrait) return;
        dom.ctl.style.transform = `translate(${((r.x - r.w / 2) * k).toFixed(1)}px, ${((r.y + r.h / 2 + 0.016 * c.h) * k).toFixed(1)}px)`;
        dom.ctl.style.width = `${(r.w * k).toFixed(0)}px`;
      }
    },
    _api: api,
  };
}
