export const enc = new TextEncoder(), dec = new TextDecoder();
export const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
export const unhex = (s) => Uint8Array.from(s.match(/../g).map((x) => parseInt(x, 16)));
export function concat(...a) { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; }
export function ctEq(a, b) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; }

const primes = []; for (let n = 2; primes.length < 64; n++) if (primes.every((p) => n % p)) primes.push(n);
const frac32 = (x) => Math.floor((x - Math.floor(x)) * 4294967296) >>> 0;
const K256 = Uint32Array.from(primes, (p) => frac32(Math.cbrt(p)));
const H256 = Uint32Array.from(primes.slice(0, 8), (p) => frac32(Math.sqrt(p)));
const rotr = (x, n) => (x >>> n) | (x << (32 - n));
export function sha256(data) {
  const l = data.length, padLen = (l + 9 + 63) & ~63, buf = new Uint8Array(padLen);
  buf.set(data); buf[l] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(padLen - 8, Math.floor((l * 8) / 4294967296)); dv.setUint32(padLen - 4, (l * 8) >>> 0);
  const h = H256.slice(), w = new Uint32Array(64);
  for (let o = 0; o < padLen; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25), ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K256[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22), mj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + mj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  const out = new Uint8Array(32), od = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) od.setUint32(i * 4, h[i] >>> 0);
  return out;
}
export function hmac(key, msg) {
  if (key.length > 64) key = sha256(key);
  const k = new Uint8Array(64); k.set(key);
  const ip = k.map((x) => x ^ 0x36), op = k.map((x) => x ^ 0x5c);
  return sha256(concat(op, sha256(concat(ip, msg))));
}
export function hkdf(salt, ikm, info, len) {
  const prk = hmac(salt, ikm); let t = new Uint8Array(0); const out = [];
  for (let i = 1; out.length * 32 < len; i++) { t = hmac(prk, concat(t, info, Uint8Array.of(i))); out.push(t); }
  return concat(...out).slice(0, len);
}

const P25519 = (1n << 255n) - 19n;
const mod = (a) => { const r = a % P25519; return r >= 0n ? r : r + P25519; };
function powmod(b, e) { let r = 1n; b = mod(b); while (e > 0n) { if (e & 1n) r = mod(r * b); b = mod(b * b); e >>= 1n; } return r; }
const leToBig = (b) => { let r = 0n; for (let i = b.length - 1; i >= 0; i--) r = (r << 8n) | BigInt(b[i]); return r; };
function bigToLe(n) { const o = new Uint8Array(32); for (let i = 0; i < 32; i++) { o[i] = Number(n & 0xffn); n >>= 8n; } return o; }
export function clamp(k) { const c = k.slice(); c[0] &= 248; c[31] &= 127; c[31] |= 64; return c; }
export function x25519(kBytes, uBytes) {
  const k = leToBig(clamp(kBytes));
  const ub = uBytes.slice(); ub[31] &= 127;
  const x1 = mod(leToBig(ub));
  let x2 = 1n, z2 = 0n, x3 = x1, z3 = 1n, swap = 0n;
  for (let t = 254n; t >= 0n; t--) {
    const kt = (k >> t) & 1n;
    swap ^= kt;
    if (swap) { [x2, x3] = [x3, x2]; [z2, z3] = [z3, z2]; }
    swap = kt;
    const A = mod(x2 + z2), AA = mod(A * A), B = mod(x2 - z2), BB = mod(B * B), E = mod(AA - BB);
    const C = mod(x3 + z3), D = mod(x3 - z3), DA = mod(D * A), CB = mod(C * B);
    x3 = mod((DA + CB) ** 2n); z3 = mod(x1 * mod((DA - CB) ** 2n));
    x2 = mod(AA * BB); z2 = mod(E * (AA + 121665n * E));
  }
  if (swap) { [x2, x3] = [x3, x2]; [z2, z3] = [z3, z2]; }
  return bigToLe(mod(x2 * powmod(z2, P25519 - 2n)));
}
const BASE = (() => { const b = new Uint8Array(32); b[0] = 9; return b; })();
export const x25519Pub = (priv) => x25519(priv, BASE);

const rotl = (x, n) => (x << n) | (x >>> (32 - n));
function qr(s, a, b, c, d) {
  s[a] = (s[a] + s[b]) >>> 0; s[d] = rotl(s[d] ^ s[a], 16);
  s[c] = (s[c] + s[d]) >>> 0; s[b] = rotl(s[b] ^ s[c], 12);
  s[a] = (s[a] + s[b]) >>> 0; s[d] = rotl(s[d] ^ s[a], 8);
  s[c] = (s[c] + s[d]) >>> 0; s[b] = rotl(s[b] ^ s[c], 7);
}
const SIGMA = Uint32Array.of(0x61707865, 0x3320646e, 0x79622d32, 0x6b206574);
function rounds(s) {
  for (let i = 0; i < 10; i++) {
    qr(s, 0, 4, 8, 12); qr(s, 1, 5, 9, 13); qr(s, 2, 6, 10, 14); qr(s, 3, 7, 11, 15);
    qr(s, 0, 5, 10, 15); qr(s, 1, 6, 11, 12); qr(s, 2, 7, 8, 13); qr(s, 3, 4, 9, 14);
  }
}
const le32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
function chachaBlock(key, counter, nonce12) {
  const s = new Uint32Array(16);
  s.set(SIGMA); for (let i = 0; i < 8; i++) s[4 + i] = le32(key, i * 4);
  s[12] = counter >>> 0; for (let i = 0; i < 3; i++) s[13 + i] = le32(nonce12, i * 4);
  const x = s.slice(); rounds(x);
  const out = new Uint8Array(64), dv = new DataView(out.buffer);
  for (let i = 0; i < 16; i++) dv.setUint32(i * 4, (x[i] + s[i]) >>> 0, true);
  return out;
}
function hchacha20(key, nonce16) {
  const s = new Uint32Array(16);
  s.set(SIGMA); for (let i = 0; i < 8; i++) s[4 + i] = le32(key, i * 4);
  for (let i = 0; i < 4; i++) s[12 + i] = le32(nonce16, i * 4);
  rounds(s);
  const out = new Uint8Array(32), dv = new DataView(out.buffer);
  for (let i = 0; i < 4; i++) { dv.setUint32(i * 4, s[i], true); dv.setUint32(16 + i * 4, s[12 + i], true); }
  return out;
}
function chachaXor(key, nonce12, counter, data) {
  const out = new Uint8Array(data.length);
  for (let o = 0, c = counter; o < data.length; o += 64, c++) {
    const ks = chachaBlock(key, c, nonce12);
    for (let i = 0; i < 64 && o + i < data.length; i++) out[o + i] = data[o + i] ^ ks[i];
  }
  return out;
}
const MASK128 = (1n << 128n) - 1n, P1305 = (1n << 130n) - 5n;
function poly1305(key32, msg) {
  const r = leToBig(key32.slice(0, 16)) & 0x0ffffffc0ffffffc0ffffffc0fffffffn;
  const s = leToBig(key32.slice(16, 32));
  let acc = 0n;
  for (let o = 0; o < msg.length; o += 16) {
    const blk = msg.slice(o, o + 16);
    const n = leToBig(blk) + (1n << BigInt(8 * blk.length));
    acc = ((acc + n) * r) % P1305;
  }
  const tag = (acc + s) & MASK128, out = new Uint8Array(16);
  let t = tag; for (let i = 0; i < 16; i++) { out[i] = Number(t & 0xffn); t >>= 8n; }
  return out;
}
const pad16 = (b) => new Uint8Array((16 - (b.length % 16)) % 16);
function le64(n) { const o = new Uint8Array(8); new DataView(o.buffer).setBigUint64(0, BigInt(n), true); return o; }
function aeadParts(key, nonce24) {
  const sub = hchacha20(key, nonce24.slice(0, 16));
  const n12 = new Uint8Array(12); n12.set(nonce24.slice(16, 24), 4);
  const polyKey = chachaBlock(sub, 0, n12).slice(0, 32);
  return { sub, n12, polyKey };
}

export function xchachaSeal(key, nonce24, plaintext, aad) {
  const { sub, n12, polyKey } = aeadParts(key, nonce24);
  const ct = chachaXor(sub, n12, 1, plaintext);
  const tag = poly1305(polyKey, concat(aad, pad16(aad), ct, pad16(ct), le64(aad.length), le64(ct.length)));
  return concat(ct, tag);
}
export function xchachaOpen(key, nonce24, sealed, aad) {
  if (sealed.length < 16) return null;
  const ct = sealed.slice(0, -16), tag = sealed.slice(-16);
  const { sub, n12, polyKey } = aeadParts(key, nonce24);
  const want = poly1305(polyKey, concat(aad, pad16(aad), ct, pad16(ct), le64(aad.length), le64(ct.length)));
  if (!ctEq(tag, want)) return null;
  return chachaXor(sub, n12, 1, ct);
}

let rng = (n) => crypto.getRandomValues(new Uint8Array(n));
export const setRandom = (fn) => { rng = fn; };
export const randomBytes = (n) => rng(n);

const INFO_ROOT = enc.encode('Embertarn-Ratchet-Root');
export function kdfRK(rk, dh) {
  const out = hkdf(rk, dh, INFO_ROOT, 64);
  return [out.slice(0, 32), out.slice(32, 64)];
}
export function kdfCK(ck) {
  return [hmac(ck, Uint8Array.of(2)), hmac(ck, Uint8Array.of(1))];
}
export function newKeyPair() { const priv = clamp(randomBytes(32)); return { priv, pub: x25519Pub(priv) }; }
const zero32 = (b) => !b || b.every((x) => x === 0);
const u32be = (n) => Uint8Array.of(n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
const be32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
export const header = (pub, pn, n) => concat(pub, u32be(pn), u32be(n));
export const parseHeader = (h) => ({ pub: h.slice(0, 32), pn: be32(h, 32), n: be32(h, 36) });
const skKey = (pub, n) => hex(pub) + ':' + n;

export function initRatchet(sharedSecret, { initiator, remotePub, local }) {
  const rs = { rk: sharedSecret.slice(), cks: new Uint8Array(32), ckr: new Uint8Array(32), local: null, remote: null, ns: 0, nr: 0, pn: 0, skipped: new Map() };
  if (initiator) {
    rs.local = newKeyPair(); rs.remote = remotePub;
    [rs.rk, rs.cks] = kdfRK(rs.rk, x25519(rs.local.priv, rs.remote));
  } else {
    rs.local = local;
  }
  return rs;
}
export function ratchetEncrypt(rs, plaintext) {
  if (zero32(rs.cks)) throw new Error('sending ratchet is not initialized');
  const [next, mk] = kdfCK(rs.cks);
  const hdr = header(rs.local.pub, rs.pn, rs.ns);
  const nonce = randomBytes(24);
  const sealed = xchachaSeal(mk, nonce, plaintext, hdr);
  rs.cks = next; rs.ns++;
  return { header: hdr, body: concat(nonce, sealed), nonce, sealed, msgKey: mk, n: rs.ns - 1 };
}
function skipKeys(rs, until) {
  if (zero32(rs.ckr)) return;
  if (until - rs.nr > 64) throw new Error('too many skipped messages');
  while (rs.nr < until) { const [next, mk] = kdfCK(rs.ckr); rs.skipped.set(skKey(rs.remote, rs.nr), mk); rs.ckr = next; rs.nr++; }
}
function dhStep(rs, remotePub) {
  rs.pn = rs.ns; rs.ns = 0; rs.nr = 0; rs.remote = remotePub;
  [rs.rk, rs.ckr] = kdfRK(rs.rk, x25519(rs.local.priv, remotePub));
  rs.local = newKeyPair();
  [rs.rk, rs.cks] = kdfRK(rs.rk, x25519(rs.local.priv, remotePub));
}

export function ratchetDecrypt(rs, hdr, body) {
  const h = parseHeader(hdr);
  const nonce = body.slice(0, 24), sealed = body.slice(24);
  const sk = skKey(h.pub, h.n);
  if (rs.skipped.has(sk)) {
    const mk = rs.skipped.get(sk); rs.skipped.delete(sk);
    const plain = xchachaOpen(mk, nonce, sealed, hdr);
    return plain ? { plain, msgKey: mk, dhStep: false } : { error: 'authentication failed' };
  }
  const need = !rs.remote || !ctEq(h.pub, rs.remote);
  if (!need && h.n < rs.nr) return { error: 'replayed or expired message' };
  try {
    if (need) { skipKeys(rs, h.pn); dhStep(rs, h.pub); }
    skipKeys(rs, h.n);
  } catch (e) { return { error: e.message }; }
  if (zero32(rs.ckr)) return { error: 'receiving chain is not initialized' };
  const [next, mk] = kdfCK(rs.ckr);
  rs.ckr = next; rs.nr++;
  const plain = xchachaOpen(mk, nonce, sealed, hdr);
  return plain ? { plain, msgKey: mk, dhStep: need } : { error: 'authentication failed', msgKey: mk, dhStep: need };
}
export function cloneRatchet(rs) {
  return { ...rs, rk: rs.rk.slice(), cks: rs.cks.slice(), ckr: rs.ckr.slice(), local: { priv: rs.local.priv.slice(), pub: rs.local.pub.slice() },
    remote: rs.remote && rs.remote.slice(), skipped: new Map(rs.skipped) };
}

const upperHex = (b) => hex(b).toUpperCase();
export function fingerprint(pub) {
  const h = upperHex(sha256(pub).slice(0, 20));
  return Array.from({ length: 10 }, (_, i) => h.slice(i * 4, i * 4 + 4)).join('-');
}
export function sas(pub1, pub2) {
  const [lo, hi] = hex(pub1) <= hex(pub2) ? [pub1, pub2] : [pub2, pub1];
  const h = upperHex(sha256(concat(enc.encode('Embertarn-SAS-v1:'), lo, hi)).slice(0, 8));
  return [h.slice(0, 4), h.slice(4, 8), h.slice(8, 12), h.slice(12, 16)].join('-');
}
