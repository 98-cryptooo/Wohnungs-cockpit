// Ruhe: nach 5 Minuten ohne Beruehrung kehrt das Cockpit zu Heute und Uebersicht zurueck, offene Fenster gehen zu.
// Nie im Kochmodus und nie, wenn gerade etwas eingetippt wird. Abschaltbar mit ?standby=aus.
const IDLE_MS = 5 * 60 * 1000;
const off = new URLSearchParams(location.search).get('standby') === 'aus';
let last = Date.now();
let resting = false;

// Einmal pro Sekunde. blocked: Kochmodus, Nacht, Ersteinrichtung, Eingabe offen.
export function standbyTick(blocked, rest) {
  if (off) return;
  if (blocked) { last = Date.now(); resting = false; return; }
  if (!resting && Date.now() - last >= IDLE_MS) { resting = true; rest(); }
}
export function initStandby() {
  const touch = () => { last = Date.now(); resting = false; };
  ['pointerdown', 'keydown', 'wheel', 'input'].forEach((ev) => document.addEventListener(ev, touch, { capture: true, passive: true }));
}
