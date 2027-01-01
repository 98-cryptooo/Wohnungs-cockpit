// Welcher Bereich rechts offen ist (am iPhone: welche Seite). Nur Ansicht, wird nicht gespeichert.
import { notify } from './state.js';
import { spring } from './spring.js';

const $ = (id) => document.getElementById(id);
let current = 'start';
export const view = () => current;
const fade = spring(100, (x) => { $('view').style.opacity = x / 100; });

export function go(v) {
  if (current === v) return;
  current = v;
  notify('view');
  $('view').scrollTop = 0;
  $('app').scrollTop = 0;
  fade.set(30);
  fade.to(100, { response: 0.3 });
}
