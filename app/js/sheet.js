// Fenster: am iPhone ein ziehbarer Bogen von unten, sonst waechst es aus dem Knopf heraus.
// Was darin steht, melden die Module mit registerSheet(name, {build, live, wide}) an.
//   ui.open = 'name' oder 'name:argument'. live: bei jeder Aenderung neu zeichnen. Ohne live nur beim Oeffnen,
//   sonst verloere der Minutentakt die Eingaben.
//   form: true oder eine Funktion (gibt es Ungespeichertes?). Dann fragt das Schliessen von Hand nach.
import { ui, setUi } from './state.js';
import { keepFocus, byFk } from './util.js';
import { isPhone } from './device.js';
import { spring, reduced } from './spring.js';
import { askConfirm } from './confirm.js';

const $ = (id) => document.getElementById(id);
const kinds = {};
export function registerSheet(name, def) { kinds[name] = def; }
const split = (k) => { const i = k.indexOf(':'); return i < 0 ? [k, ''] : [k.slice(0, i), k.slice(i + 1)]; };

let shown = null;     // was gerade gebaut ist (auch waehrend es zugeht)
let opener = null;    // {node, fk}: dorthin geht der Fokus zurueck, von dort waechst das Fenster
let lastButton = null; // Safari gibt getippten Knoepfen keinen Fokus, deshalb selbst merken
let height = 400;
let closeWith = null; // Tempo aus einem Wisch
let regrab = false;   // im Zugehen wieder gegriffen: Inhalt behalten
let dirty = false;    // im Fenster wurde getippt oder gewaehlt
let typed = false;    // im Fenster wurde getippt

export const setTitle = (t) => { $('ov-title').textContent = t; };
export function openOverlay(kind) {
  if (!ui.open) { const b = lastButton && lastButton.isConnected ? lastButton : document.activeElement; opener = b && b !== document.body ? { node: b, fk: b.dataset ? b.dataset.fk : null } : null; }
  setUi({ open: kind });
}
export function closeOverlay() { if (ui.open) setUi({ open: null }); }
const def = () => (ui.open ? kinds[split(ui.open)[0]] : null) || {};
const unsaved = () => { const f = def().form; return typeof f === 'function' ? f() : !!f && typed; };
// Schliessen von Hand (X, daneben, Escape, Wisch): Ungespeichertes geht nie ohne Rueckfrage verloren
export async function dismissOverlay(then) {
  if (!ui.open) return;
  const kind = ui.open;
  if (unsaved() && !(await askConfirm('Änderungen verwerfen?', 'Verwerfen', 'Weiter bearbeiten'))) return;
  if (ui.open !== kind) return;
  if (typeof then === 'function') then(); else closeOverlay();
}
// Steht gerade etwas halb Getipptes im Fenster? Dann weder schliessen noch neu laden.
export const isEditing = () => !!ui.open && dirty && !def().live;
export const markClean = () => { dirty = false; typed = false; };

const sy = spring(0, (y) => {
  const off = Math.max(0, Math.min(1, y / height));
  const s = $('ov-dialog').style;
  $('ov-scrim').style.opacity = 1 - off;
  if (isPhone() && !reduced.matches) { s.opacity = 1; s.transform = 'translateY(' + y + 'px)'; } else { s.opacity = 1 - off; s.transform = reduced.matches ? 'none' : 'scale(' + (1 - off * 0.08) + ')'; }
});
const measure = () => { height = isPhone() ? Math.max(200, $('ov-dialog').offsetHeight - 96) : 400; };

function build(now) {
  const [name, arg] = split(ui.open);
  const k = kinds[name];
  if (!k) return;
  $('ov-dialog').classList.toggle('wide', !!k.wide);
  k.build($('ov-body'), arg, now);
}
function finishClose() {
  if (ui.open) return;
  $('overlay').hidden = true;
  $('ov-body').replaceChildren();
  shown = null;
}

export function renderOverlay(now) {
  const root = $('overlay');
  const kind = ui.open;
  if (!kind) {
    if (root.hidden || root.classList.contains('closing')) return;
    root.classList.add('closing');
    $('ov-body').inert = true; // ein zweiter Tipp im Zugehen darf nichts mehr ausloesen
    const back = opener && (opener.node.isConnected ? opener.node : byFk(opener.fk));
    if (back) setTimeout(() => { if (!ui.open) back.focus({ preventScroll: true }); }, 0); // erst wenn der Hintergrund wieder bedienbar ist
    sy.to(height, { velocity: closeWith === null ? undefined : closeWith, response: 0.3, then: finishClose });
    closeWith = null;
    return;
  }
  const closing = root.classList.contains('closing');
  const wasOpen = !root.hidden && !closing;
  const same = shown === kind && (!closing || regrab); // nach dem Schliessen immer frisch aufbauen
  regrab = false;
  root.classList.remove('closing');
  $('ov-body').inert = false;
  if (same) {
    if (kinds[split(kind)[0]] && kinds[split(kind)[0]].live) { const y = $('ov-body').scrollTop; keepFocus(() => build(now)); $('ov-body').scrollTop = y; }
    root.hidden = false;
    if (!wasOpen) sy.to(0);
    return;
  }
  const fresh = root.hidden;
  root.hidden = false;
  shown = kind;
  markClean();
  build(now);
  $('ov-body').scrollTop = 0;
  measure();
  if (fresh) {
    const d = $('ov-dialog');
    d.style.transform = 'none';
    const a = opener && opener.node.isConnected ? opener.node.getBoundingClientRect() : null;
    const b = d.getBoundingClientRect();
    d.style.transformOrigin = a ? (a.left + a.width / 2 - b.left) + 'px ' + (a.top + a.height / 2 - b.top) + 'px' : '50% 50%';
    sy.set(height);
  }
  sy.to(0);
  const first = $('ov-body').querySelector('[data-first]');
  (first || $('ov-close')).focus({ preventScroll: true });
}
// Nachts ist alles andere ausgeblendet, das Fenster bleibt aber, wie es war
export function hideOverlay() { $('overlay').hidden = true; }

// Nach einem Umbau im Fenster (Formulare zeichnen sich selbst neu)
export function redrawSheet(fn, fk) {
  const body = $('ov-body');
  const y = body.scrollTop;
  fn(body);
  body.scrollTop = y;
  measure();
  const n = byFk(fk);
  if (n) n.focus({ preventScroll: true });
}

export function initSheet() {
  document.addEventListener('click', (e) => { lastButton = e.target.closest ? e.target.closest('button') : null; }, true);
  $('ov-scrim').addEventListener('click', () => dismissOverlay());
  $('ov-close').addEventListener('click', () => dismissOverlay());
  $('ov-body').addEventListener('input', () => { dirty = true; typed = true; }, true);
  $('ov-body').addEventListener('click', () => { dirty = true; }, true);

  // Bogen am Griff ziehen. Entscheidend ist, wohin er mit dem Schwung rutschen wuerde.
  const g = $('ov-grab');
  let start = null;
  let hist = [];
  g.addEventListener('pointerdown', (e) => {
    if (!isPhone() || e.target.closest('button') || !shown) return;
    g.setPointerCapture(e.pointerId);
    if (!ui.open) { // im Zugehen wieder gegriffen
      regrab = true;
      $('overlay').classList.remove('closing');
      $('ov-body').inert = false;
      setUi({ open: shown });
    }
    sy.set(sy.x);
    start = e.clientY - sy.x;
    hist = [[e.timeStamp, e.clientY]];
  });
  g.addEventListener('pointermove', (e) => {
    if (start === null) return;
    let y = e.clientY - start;
    if (y < 0) y = (y * height * 0.55) / (height + 0.55 * -y); // Gummiband nach oben
    hist.push([e.timeStamp, e.clientY]);
    hist = hist.slice(-5);
    sy.set(y);
  });
  const up = (e) => {
    if (start === null) return;
    start = null;
    const a = hist[0];
    const b = hist[hist.length - 1];
    const v = e.timeStamp - b[0] > 80 || b[0] === a[0] ? 0 : (b[1] - a[1]) / (b[0] - a[0]) * 1000;
    if (sy.x + v * 0.499 > height / 2 && !unsaved()) { closeWith = v; closeOverlay(); } else sy.to(0, { velocity: v, damping: 0.8, response: 0.3 });
    if (sy.x + v * 0.499 > height / 2 && unsaved()) dismissOverlay();
  };
  g.addEventListener('pointerup', up);
  g.addEventListener('pointercancel', up);

  // Bildschirmtastatur: das Fenster bleibt darueber
  const vv = window.visualViewport;
  if (vv) {
    const fit = () => { const kb = window.innerHeight - vv.height - vv.offsetTop; $('overlay').style.setProperty('--kb', (kb > 80 ? Math.round(kb) : 0) + 'px'); };
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
  }
}
