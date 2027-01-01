// Kochmodus: Aktionen auf Rezepten, Schritte, Portionen, Timer.
import { data, ui, setUi, write, newId } from './state.js';
import { el, button, pad, scaleQ, stepMinutes, safeUrl } from './util.js';
import { isDataImage, ensureImage } from './recipeimage.js';
import { nutritionFor } from './nutrition.js';
import { askConfirm } from './confirm.js';
import { itemBelongsTo } from './core.js';
import { normIngr } from './recipeimport.js';
import { scaledIngredients, rescaleShop, clampServ } from './meals.js';

const $ = (id) => document.getElementById(id);

// ---- Aktionen ---------------------------------------------------------------
// servings: gewuenschte Portionen (z. B. aus dem Essensplan), sonst die des Rezepts
export function cookRecipe(rid, servings) {
  const r = data.recipes.find((x) => x.id === rid);
  if (!r) return;
  write('recipes', (list) => list.map((x) => {
    if (x.id === rid) x.status = 'today';
    else if (x.status === 'today') x.status = 'list';
    return x;
  }));
  setUi({ cook: { rid, step: 0, servings: servings > 0 ? clampServ(servings) : (r.servings || 1) }, open: null, timers: ui.cook && ui.cook.rid === rid ? ui.timers : [] });
}

export function openTodayCook() {
  const r = data.recipes.find((x) => x.status === 'today');
  if (r) setUi({ cook: { rid: r.id, step: 0, servings: r.servings || 1 } });
}

export function dropRecipe(rid) {
  const rec = data.recipes.find((x) => x.id === rid);
  write('recipes', (list) => list.map((x) => { if (x.id === rid) x.status = 'saved'; return x; }));
  write('shop', (list) => list.filter((x) => !(rec ? itemBelongsTo(x, rec) : x.r === rid)));
}

export function rebuy(rid) {
  const r = data.recipes.find((x) => x.id === rid);
  if (!r) return;
  write('recipes', (list) => list.map((x) => { if (x.id === rid) x.status = 'list'; return x; }));
  write('shop', (list) => list.filter((x) => !itemBelongsTo(x, r)).concat(
    scaledIngredients(r).map((z) => ({ t: z.t, q: z.q || undefined, g: r.name, r: rid, done: false, at: newId() }))
  ));
}

async function timersOk() {
  const n = ui.timers.filter((t) => t.endsAt > Date.now()).length;
  return !n || askConfirm(n === 1 ? 'Der Timer läuft noch. Kochen beenden?' : n + ' Timer laufen noch. Kochen beenden?', 'Beenden', 'Weiter kochen');
}
export async function closeCook() {
  if (!(await timersOk())) return;
  setUi({ cook: null, timers: [] });
}

async function finishCook() {
  const ck = ui.cook;
  if (!ck) return;
  const rid = ck.rid;
  if (!(await timersOk()) || !ui.cook || ui.cook.rid !== rid) return;
  const rec = data.recipes.find((x) => x.id === rid);
  const missing = data.shop.filter((x) => (rec ? itemBelongsTo(x, rec) : x.r === rid) && !x.done).length;
  if (missing > 0) {
    const text = missing === 1 ? '1 Zutat ist noch nicht gekauft. Sie wird von der Einkaufsliste entfernt.' : missing + ' Zutaten sind noch nicht gekauft. Sie werden von der Einkaufsliste entfernt.';
    if (!(await askConfirm(text, 'Fertig'))) return;
    if (!ui.cook || ui.cook.rid !== rid) return;
  }
  write('recipes', (list) => list.map((x) => { if (x.id === rid) x.status = 'saved'; return x; }));
  write('shop', (list) => list.filter((x) => !(rec ? itemBelongsTo(x, rec) : x.r === rid)));
  setUi({ cook: null, timers: [] });
}

function currentRecipe() {
  return ui.cook ? data.recipes.find((r) => r.id === ui.cook.rid) || null : null;
}
function stepIndex(cr) {
  return Math.min(ui.cook.step, Math.max(0, cr.steps.length - 1));
}

export function isCookOpen() { return !!currentRecipe(); }

function setServings(delta) {
  const ck = ui.cook;
  if (!ck) return;
  const n = Math.min(40, Math.max(1, ck.servings + delta));
  if (n === ck.servings) return;
  setUi({ cook: Object.assign({}, ck, { servings: n }) });
  // Noch nicht gekaufte Zutaten dieses Rezepts auf der Einkaufsliste mit umrechnen
  const cr = data.recipes.find((r) => r.id === ck.rid);
  if (cr && data.shop.some((i) => !i.done && itemBelongsTo(i, cr))) write('shop', (l) => rescaleShop(l, cr, n));
}
function goStep(delta) {
  const cr = currentRecipe();
  if (!cr) return;
  const idx = stepIndex(cr);
  const last = !cr.steps.length || idx >= cr.steps.length - 1;
  if (delta > 0 && last) { finishCook(); return; }
  setUi({ cook: Object.assign({}, ui.cook, { step: Math.max(0, idx + delta) }) });
}
// Je Schritt hoechstens ein Timer, mehrere Schritte koennen gleichzeitig laufen
function startTimer(step, min) {
  setUi({ timers: ui.timers.filter((t) => t.step !== step).concat({ step, endsAt: Date.now() + min * 60000, total: min }) });
}
function stopTimer(step) { setUi({ timers: ui.timers.filter((t) => t.step !== step) }); }

// ---- Anzeige ------------------------------------------------------------------
let wasOpen = false;

// Die Knoepfe werden nur neu gebaut, wenn sich etwas aendert. Im Sekundentakt aendert sich nur die Zeit.
let timerKey = '';
function applyTimer() {
  const box = $('cook-timers');
  const cr = currentRecipe();
  const idx = cr ? stepIndex(cr) : 0;
  const min = cr ? stepMinutes(cr.steps[idx]) : 0;
  const list = cr ? ui.timers.map((t) => ({ ...t, left: Math.max(0, Math.round((t.endsAt - Date.now()) / 1000)) })) : [];
  const offer = min > 0 && !list.some((t) => t.step === idx);
  const key = [cr ? cr.id : '', idx, offer ? min : 0, ...list.map((t) => t.step + (t.left ? 'l' : 'f'))].join('|');
  if (key !== timerKey) {
    timerKey = key;
    box.replaceChildren(...list.map((t) => {
      const row = el('div', 'timer' + (t.left ? '' : ' done'));
      if (!t.left) row.setAttribute('role', 'alert');
      row.append(el('span', null, 'Schritt ' + (t.step + 1)), el('b', 'num'), button('btn soft', t.left ? 'Stopp' : 'Aus', () => stopTimer(t.step), (t.left ? 'Timer stoppen: Schritt ' : 'Timer ausschalten: Schritt ') + (t.step + 1), 'ct-' + t.step));
      return row;
    }), ...(offer ? [button('timer-btn', 'Timer starten, ' + min + ' Min', () => startTimer(idx, min), null, 'ct-start')] : []));
  }
  list.forEach((t, i) => { box.children[i].querySelector('b').textContent = t.left ? Math.floor(t.left / 60) + ':' + pad(t.left % 60) : 'Zeit ist um'; });
}
export const updateTimerView = applyTimer;

// Bild vom Gericht oben in der Zutatenspalte, ohne Bild bleibt der Platz frei fuer die Zutaten
function renderCookImage(cr) {
  const box = $('cook-img');
  const src = isDataImage(cr.image) ? cr.image : null;
  if (box.dataset.src === (src || '-')) { if (!src) ensureImage(cr); return; }
  box.dataset.src = src || '-';
  box.hidden = !src;
  if (src) {
    const img = el('img');
    img.alt = 'Bild vom Gericht: ' + cr.name;
    img.decoding = 'async';
    img.src = src;
    box.replaceChildren(img);
  } else {
    box.replaceChildren();
    ensureImage(cr);
  }
}

// Naehrwerte unter dem Bild: pro Portion und pro 100 g. Geschaetzte Zahlen tragen "ca.".
const NUTR = [['kcal', 'kcal'], ['p', 'Eiweiß g'], ['f', 'Fett g'], ['c', 'KH g']];
export function nutrSource(n) {
  const anyEst = NUTR.some(([k]) => n.est[k]) || NUTR.some(([k]) => n.per100[k] != null && n.gEst);
  if (NUTR.every(([k]) => n.portion[k] == null)) return 'Zu wenig Zutaten erkannt';
  const base = n.src === 'page' ? 'Laut Rezeptseite' : n.src === 'user' ? 'Eigene Angabe' : '';
  if (!base) return 'Ungefähre Werte, geschätzt aus den Zutaten';
  return anyEst ? base + ', Rest geschätzt' : base;
}
function renderCookNutr(cr) {
  const n = nutritionFor(cr);
  // Gar nichts erkannt: eine Zeile statt acht Mal "k. A."
  if (NUTR.every(([k]) => n.portion[k] == null)) { $('cook-nutr').replaceChildren(el('p', 'nutr-src', 'Nährwerte: k. A., zu wenig Zutaten erkannt')); return; }
  const allEst = nutrSource(n).startsWith('Ungefähre'); // dann steht es einmal darunter statt an jeder Zahl
  const t = el('table', 'nutr');
  const head = el('tr');
  head.append(el('td'), ...NUTR.map(([, label]) => { const th = el('th', null, label); th.scope = 'col'; return th; }));
  const row = (label, vals, est) => {
    const tr = el('tr');
    const th = el('th', 'nutr-row', label);
    th.scope = 'row';
    tr.append(th, ...NUTR.map(([k]) => {
      const td = el('td');
      if (vals[k] == null) td.append(el('span', 'nutr-na', 'k. A.'));
      else {
        if (!allEst && est(k)) td.append(el('span', 'nutr-ca', 'ca. '));
        td.append(String(vals[k]));
      }
      return td;
    }));
    return tr;
  };
  const thead = el('thead');
  thead.append(head);
  const tbody = el('tbody');
  tbody.append(row('pro Portion', n.portion, (k) => n.est[k]), row('pro 100\u00a0g', n.per100, (k) => n.est[k] || n.gEst));
  t.append(thead, tbody);
  $('cook-nutr').replaceChildren(t, el('p', 'nutr-src', nutrSource(n)));
}

export function renderCook() {
  const root = $('cook');
  const cr = currentRecipe();
  if (!cr) { root.hidden = true; wasOpen = false; return; }
  root.hidden = false;
  const ck = ui.cook;
  const n = cr.steps.length;
  const idx = stepIndex(cr);
  const last = !n || idx >= n - 1;
  const factor = ck.servings / (cr.servings || 1);

  $('cook-counter').textContent = n ? 'Schritt ' + (idx + 1) + ' von ' + n : 'Zutaten';
  $('cook-name').textContent = cr.name;
  const href = safeUrl(cr.url);
  const link = $('cook-link');
  link.hidden = !href;
  if (href) { link.href = href; link.rel = 'noopener noreferrer'; link.target = '_blank'; }
  else link.removeAttribute('href');

  renderCookImage(cr);
  renderCookNutr(cr);
  // yieldText von Seiten ist manchmal "6 Gläser Marmelade": die Zahl darin nicht doppelt zeigen
  const unit = cr.yieldText && !/^\d/.test(cr.yieldText) ? cr.yieldText : (String(cr.yieldText || '').replace(/^\d+\s*/, '') || 'Portionen');
  $('serv-label').textContent = ck.servings + ' ' + unit;
  $('serv-less').disabled = ck.servings <= 1;
  $('cook-ingr').replaceChildren(...cr.ingredients.map((raw) => {
    const z = normIngr(raw);
    const row = el('div', 'ingr');
    row.append(el('span', 'ingr-q', scaleQ(z.q, factor)), el('span', 'ingr-t', z.t));
    return row;
  }));

  const st = $('step-text');
  if (n) { st.className = 'step-text'; st.textContent = cr.steps[idx]; }
  else { st.className = 'step-text muted'; st.textContent = 'Zu diesem Rezept ist keine Anleitung gespeichert. Die Zutaten stehen links, die Anleitung findest du im Original.'; }

  // Mengen im Anleitungstext rechnet niemand um: das dazusagen
  const note = factor !== 1 && n && /\d\s*(g|kg|ml|l|EL|TL|Stück)\b/.test(cr.steps[idx]);
  $('step-note').textContent = note ? 'Mengen im Text gelten für ' + (cr.servings || 1) + ' ' + unit + '.' : '';

  $('step-prev').setAttribute('aria-disabled', idx > 0 ? 'false' : 'true');
  $('step-next').textContent = last ? 'Fertig' : 'Weiter';
  applyTimer();

  if (!wasOpen) { wasOpen = true; $('cook-close').focus({ preventScroll: true }); }
}

export function initCook() {
  $('cook-close').addEventListener('click', closeCook);
  $('serv-less').addEventListener('click', () => setServings(-1));
  $('serv-more').addEventListener('click', () => setServings(1));
  $('step-prev').addEventListener('click', () => { const cr = currentRecipe(); if (cr && stepIndex(cr) > 0) goStep(-1); });
  $('step-next').addEventListener('click', () => goStep(1));
}
