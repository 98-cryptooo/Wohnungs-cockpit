// Geraet erkennen: Breite, Hochformat und Finger oder Maus. Das Ergebnis steht als data-dev an #stage, den Rest macht styles.css.
//   phone  iPhone (kurze Seite unter 600)     padp  iPad hochkant und schmale Fenster
//   pad    iPad quer                          mac   Maus, 1000 bis 1599       macw  Maus, ab 1600
// data-low: wenig Hoehe (iPad Air 11 quer, Safari mit Leisten), dann kleinere Stufen.
import { DEMO } from './state.js';

const coarse = window.matchMedia('(pointer: coarse)');
// Im Demo-Modus laesst sich ein Touchgeraet vortaeuschen: ?demo=1&touch=1
const fake = DEMO && new URLSearchParams(location.search).has('touch');
let current = 'pad';

export const dev = () => current;
export const isPhone = () => current === 'phone';
// Heute und Bereich nebeneinander?
export const isSide = () => current === 'pad' || current === 'mac' || current === 'macw';

export function applyDevice() {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const touch = fake || coarse.matches;
  current = W < 600 || (touch && H < 600) ? 'phone' : W < 1000 || (touch && H > W) ? 'padp' : touch ? 'pad' : W < 1600 ? 'mac' : 'macw';
  const st = document.getElementById('stage');
  st.dataset.dev = current;
  st.toggleAttribute('data-low', H < 900);
}
export function initDevice(onChange) {
  applyDevice();
  let raf = 0;
  const go = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { applyDevice(); onChange(); }); };
  window.addEventListener('resize', go);
  coarse.addEventListener('change', go);
}
