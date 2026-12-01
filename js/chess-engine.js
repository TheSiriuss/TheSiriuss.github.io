import { vurl } from './ver.js';
export class ChessEngine {
  constructor(wasmUrl, seed = 1) {
    this.w = new Worker(vurl('js/chess-worker.js'));
    this.id = 0; this.pending = new Map();
    this.w.onmessage = (e) => { const p = this.pending.get(e.data.id); if (p) { this.pending.delete(e.data.id); e.data.error ? p.reject(new Error(e.data.error)) : p.resolve(e.data); } };
    this.ready = this.call('init', { url: new URL(vurl(wasmUrl), document.baseURI).href, seed });
  }
  call(cmd, extra = {}) { return new Promise((resolve, reject) => { const id = ++this.id; this.pending.set(id, { resolve, reject }); this.w.postMessage({ id, cmd, ...extra }); }); }
  state() { return this.call('state'); }
  newGame() { return this.call('new'); }
  undo() { return this.call('undo'); }
  play(mv) { return this.call('play', { mv }); }
  think(level, ms) { return this.call('engine', { level, ms }); }
}
export const sq = (name) => (name.charCodeAt(0) - 97) + 8 * (name.charCodeAt(1) - 49);
export const sqName = (s) => String.fromCharCode(97 + (s & 7)) + (1 + (s >> 3));
export const unpack = (m) => ({ from: m & 63, to: (m >> 6) & 63, promo: (m >> 12) & 15, flags: (m >> 16) & 255 });
