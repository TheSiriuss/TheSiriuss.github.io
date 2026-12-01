export function createFrameClock() {
  const win = []; let vs = null, n = 0;
  return {
    get vsync() { return vs == null ? 1 / 60 : vs; },
    get known() { return vs != null; },
    observe(dt) {
      if (!(dt > 0.0025 && dt < 0.12)) return;
      win.push(dt); if (win.length > 240) win.shift();
      if (++n % 30 === 0 && win.length >= 90) { const q = win.slice().sort((a, b) => a - b)[Math.floor(win.length * 0.25)]; if (vs == null || q < vs * 0.85) vs = q; }
    },
  };
}

export function createGovernor({ clock, min, max, value = max, down = 0.85, up = 1.10, hiMs = 30, loFactor = 1.2, nDown = 60, nUp = 180, backoff = 20 }) {
  let v = Math.min(max, Math.max(min, value));
  let ema = 1 / 60, nHi = 0, nLo = 0;
  let badLevel = Infinity, badUntil = 0, bo = backoff, lastUp = -1e9, lastDown = -1e9;
  const thresholds = () => { const vs = clock.vsync; return { hi: Math.max(hiMs / 1000, 1.8 * vs), lo: vs * loFactor + 0.0015 }; };
  return {
    get value() { return v; },
    get avg() { return ema; },
    get max() { return max; },
    get min() { return min; },
    set max(m) { max = m; v = Math.min(v, m); },
    get thresholds() { return thresholds(); },

    reset() { nHi = nLo = 0; },

    update(dt, now) {
      if (!(dt > 0.002 && dt < 0.12) || !clock.known) return null;
      ema += (dt - ema) * 0.06;
      const { hi, lo } = thresholds();
      if (ema > hi) { nHi++; nLo = 0; } else if (ema < lo) { nLo++; nHi = 0; } else { nHi = nLo = 0; }
      if (now - lastDown > 180) bo = backoff;
      if (nHi >= nDown && v > min * 1.001) {
        const from = v;
        v = Math.max(min, v * down);
        if (now - lastUp < bo * 2 && from >= badLevel * 0.999) bo = Math.min(bo * 2, backoff * 8);
        badLevel = from; badUntil = now + bo; lastDown = now;
        nHi = nLo = 0; ema = (hi + lo) / 2;
        return v;
      }
      if (nLo >= nUp && v < max * 0.999) {
        const nv = Math.min(max, v * up);
        if (nv >= badLevel * 0.999 && now < badUntil) { nLo = Math.floor(nUp / 2); return null; }
        v = nv; lastUp = now;
        nHi = nLo = 0; ema = (hi + lo) / 2;
        return v;
      }
      return null;
    },
  };
}
