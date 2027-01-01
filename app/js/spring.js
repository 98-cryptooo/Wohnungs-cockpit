// Feder: startet immer beim aktuellen Wert, Ziel und Tempo sind jederzeit aenderbar (unterbrechbar).
// damping 1 = ohne Nachschwingen, response = Dauer in Sekunden.
export const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

export function spring(value, onFrame) {
  let x = value; let v = 0; let goal = value; let k = 0; let c = 0; let raf = 0; let last = 0; let then = null;
  const frame = (now) => {
    let dt = Math.min(0.064, (now - last) / 1000);
    last = now;
    while (dt > 0) { const s = Math.min(dt, 1 / 240); v += (-k * (x - goal) - c * v) * s; x += v * s; dt -= s; }
    if (Math.abs(v) < 2 && Math.abs(x - goal) < 0.4) {
      x = goal; v = 0; raf = 0;
      onFrame(x);
      const f = then; then = null;
      if (f) f();
      return;
    }
    onFrame(x);
    raf = requestAnimationFrame(frame);
  };
  return {
    get x() { return x; },
    set(n) { cancelAnimationFrame(raf); raf = 0; then = null; x = n; v = 0; goal = n; onFrame(x); },
    to(g, { damping = 1, response = 0.35, velocity, then: after } = {}) {
      goal = g; k = (2 * Math.PI / response) ** 2; c = 4 * Math.PI * damping / response;
      if (velocity !== undefined) v = velocity;
      then = after || null;
      // Ohne sichtbare Seite laeuft kein requestAnimationFrame: dann sofort ans Ziel
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0; x = goal; v = 0; onFrame(x); const f = then; then = null; if (f) f(); return; }
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    }
  };
}
