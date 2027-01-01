// "Beim Gehen": Checkliste vor dem Verlassen der Wohnung. Logik ohne DOM, unter Node testbar.
// Haken stehen in der Liste cats mit id "leave-<Punkt>", done und doneAt (Zeit in ms). Der Sync gleicht sie ab.
// 60 Minuten nach dem letzten Haken gilt die Liste wieder als leer. Das rechnet jedes Geraet beim Lesen selbst,
// alte Haken ohne doneAt (vor 4.0) zaehlen nicht mehr.
export const LEAVE_MS = 60 * 60 * 1000;
export const LEAVE_ITEMS = [
  ['ofen', 'Ofen aus'],
  ['licht', 'Licht aus'],
  ['foehn', 'Föhn aus'],
  ['fenster', 'Fenster alle zu'],
  ['katzenessen', 'Katzen Essen gegeben'],
  ['katzenklo', 'Katzenklo gemacht']
];
const isLeave = (c) => String(c.id).startsWith('leave-');

// Menge der abgehakten Punkte, leer wenn der letzte Haken zu lange her ist
export function leaveChecked(cats, nowMs) {
  const on = cats.filter((c) => isLeave(c) && c.done && Number(c.doneAt) > 0);
  const last = Math.max(0, ...on.map((c) => Number(c.doneAt)));
  return nowMs - last > LEAVE_MS ? new Set() : new Set(on.map((c) => c.id.slice('leave-'.length)));
}
export const leaveReady = (cats, nowMs) => { const s = leaveChecked(cats, nowMs); return LEAVE_ITEMS.every(([id]) => s.has(id)); };

// Punkt umschalten. Arbeitet auf der Kopie aus write('cats'). Verfallene Haken werden dabei geloescht.
export function toggleLeave(list, id, nowMs) {
  const on = leaveChecked(list, nowMs);
  list.forEach((c) => { if (isLeave(c) && c.done && !on.has(c.id.slice('leave-'.length))) { c.done = false; delete c.doneAt; } });
  let y = list.find((c) => c.id === 'leave-' + id);
  if (!y) { y = { id: 'leave-' + id, done: false }; list.push(y); }
  if (on.has(id)) { y.done = false; delete y.doneAt; } else { y.done = true; y.doneAt = nowMs; }
  return list;
}
