let x = null;
const view = (T, ptr, n) => new T(x.memory.buffer, ptr, n);
function state(extra = {}) {
  const n = x.refresh();
  return {
    board: Array.from(view(Uint8Array, x.board_ptr(), 64)),
    moves: Array.from(view(Uint32Array, x.moves_ptr(), n)),
    side: x.side(), check: x.in_check(), kings: [x.king_square(0), x.king_square(1)],
    outcome: x.outcome(), last: x.last_move(), count: x.move_count(), ...extra,
  };
}
const san = () => new TextDecoder().decode(view(Uint8Array, x.san_ptr(), x.san_len()));
onmessage = async (e) => {
  const m = e.data;
  try {
    let r;
    if (m.cmd === 'init') {
      const buf = await (await fetch(m.url)).arrayBuffer();
      x = (await WebAssembly.instantiate(buf, { env: { now_ms: () => performance.now() } })).instance.exports;
      x.init(m.seed >>> 0); r = state();
    } else if (m.cmd === 'state') r = state();
    else if (m.cmd === 'new') { x.new_game(); r = state(); }
    else if (m.cmd === 'undo') { const a = x.undo(); r = state({ undone: a }); }
    else if (m.cmd === 'play') { const ok = x.play(m.mv); r = state({ ok, san: ok ? san() : '' }); }
    else if (m.cmd === 'engine') { const mv = x.engine(m.level, m.ms); r = { mv }; }
    postMessage({ id: m.id, ...r });
  } catch (err) { postMessage({ id: m.id, error: String(err && err.message || err) }); }
};
