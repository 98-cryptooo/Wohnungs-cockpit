// Essen: Plan fuer die naechsten Tage, Gericht waehlen und "Zutaten auf die Einkaufsliste". Logik in meals.js.
import { data, write, newId, nowDate, notify } from './state.js';
import { el, button } from './util.js';
import { berlinNow } from './calendar.js';
import { askConfirm } from './confirm.js';
import { cookRecipe } from './cook.js';
import { SLOT_LABEL, planDays, mealsOn, setMeal, setMealServings, mealServings, plannedRecipes, plannedServings, shoppingFor, rescaleShop } from './meals.js';
import { registerSheet, openOverlay, closeOverlay, setTitle, redrawSheet } from './sheet.js';
import { pill } from './tasksui.js';
import { DAYS, weekday, addDays } from './tasks.js';

const WEEK = 7;
const MANY = 14;
let shownDays = WEEK;
const recipeOf = (rid) => data.recipes.find((r) => String(r.id) === String(rid)) || null;
export const recipeName = (rid) => { const r = recipeOf(rid); return r ? r.name : ''; };

export function foodView(today, topRow, dayName) {
  const c = el('section', 'card');
  planDays(today, shownDays).forEach((d) => {
    const m = mealsOn(data.cats, d);
    const row = button('dish', null, () => openOverlay('meal:' + d + ':abend'), null, 'f-' + d);
    const box = el('div');
    if (m.mittag) box.append(el('small', null, 'Mittag: ' + (recipeName(m.mittag.rid) || 'Rezept fehlt')));
    box.append(m.abend ? el('span', null, recipeName(m.abend.rid) || 'Rezept fehlt') : el('span', 'free', 'Gericht wählen'));
    row.append(el('b', 'num', dayName(d, today)), box);
    c.append(row);
  });
  const foot = el('div', 'foot');
  foot.append(button('btn', 'Zutaten auf die Einkaufsliste', shopPlanned, null, 'f-shop'),
    button('link', shownDays === WEEK ? 'Zwei Wochen zeigen' : 'Nur eine Woche', () => { shownDays = shownDays === WEEK ? MANY : WEEK; notify('view'); }, null, 'f-more'));
  return [topRow('Essen', button('btn soft', 'Rezepte', () => openOverlay('saved'), null, 'f-rec')), c, foot];
}

// ---- Gericht waehlen (Fenster "meal:DATUM:PLATZ") -----------------------------------------------------
function buildPicker(body, key) {
  const [date, slot] = key.split(':');
  const today = berlinNow(nowDate()).date;
  setTitle('Essen für ' + (date === today ? 'heute' : date === addDays(today, 1) ? 'morgen' : DAYS[weekday(date)]));
  const search = el('input', 'field');
  search.type = 'search';
  search.placeholder = 'Rezept suchen';
  search.dataset.fk = 'pick-search';
  search.setAttribute('aria-label', 'Rezept suchen');
  search.autocomplete = 'off';
  const list = el('div');

  const drawList = () => {
    const cur = mealsOn(data.cats, date)[slot];
    const q = search.value.trim().toLowerCase();
    const recs = data.recipes
      .filter((r) => !q || String(r.name).toLowerCase().includes(q) || String(r.cat || '').toLowerCase().includes(q))
      .slice().sort((a, b) => (!!b.fav - !!a.fav) || String(a.name).localeCompare(String(b.name), 'de'));
    const rows = recs.map((r) => {
      const on = !!cur && String(cur.rid) === String(r.id);
      const b = button('pick-row', null, () => {
        // Portionen vom bisherigen Platz behalten, sonst die des Rezepts
        const keep = cur && Number(cur.n) > 0 ? cur.n : r.servings;
        write('cats', (l) => setMeal(l, date, slot, r.id, keep));
        closeOverlay();
      }, null, 'pick-' + r.id);
      if (on) b.setAttribute('aria-current', 'true');
      b.append(el('span', null, r.name));
      const meta = [r.fav ? 'Favorit' : '', r.time ? r.time + ' Min' : ''].filter(Boolean).join(', ');
      if (meta) b.append(el('small', null, meta));
      return b;
    });
    if (!rows.length) rows.push(el('p', 'muted', data.recipes.length ? 'Kein Rezept passt zur Suche.' : 'Noch keine Rezepte. Lege eines an oder hole es per Link.'));
    list.replaceChildren(...rows);
  };

  const draw = (root) => {
    const cur = mealsOn(data.cats, date)[slot];
    const rec = cur ? recipeOf(cur.rid) : null;
    const when = el('div', 'opts');
    when.append(...['mittag', 'abend'].map((s) => pill(SLOT_LABEL[s], s === slot, () => openOverlay('meal:' + date + ':' + s), 'pick-' + s)));
    const parts = [when];
    if (cur) {
      const box = el('section', 'planned');
      box.append(el('h3', null, 'Geplant'), el('p', null, rec ? rec.name : 'Rezept nicht mehr da'));
      const acts = el('div', 'opts');
      if (rec) {
        // Portionen fuer diesen Platz: Einkauf und Kochmodus rechnen die Mengen darauf um
        const sv = mealServings(cur, rec);
        const unit = rec.yieldText && !/^\d/.test(rec.yieldText) ? rec.yieldText : 'Portionen';
        const step = (by, fk) => {
          const n = Math.min(40, Math.max(1, sv + by));
          if (n === sv) return;
          write('cats', (l) => setMealServings(l, date, slot, n));
          // Offene Zutaten dieses Rezepts auf der Einkaufsliste gleich mit umrechnen
          const want = plannedServings(data.cats, data.recipes, planDays(today, MANY))[String(rec.id)];
          if (want) write('shop', (l) => rescaleShop(l, rec, want));
          redrawSheet(draw, fk);
        };
        const s = el('div', 'step');
        const less = button('x', '−', () => step(-1, 'pick-less'), 'Weniger Portionen', 'pick-less');
        less.disabled = sv <= 1;
        s.append(less, el('span', 'num', sv + ' ' + unit), button('x', '+', () => step(1, 'pick-plus'), 'Mehr Portionen', 'pick-plus'));
        box.append(s);
        acts.append(button('btn', 'Kochen', () => { closeOverlay(); cookRecipe(rec.id, sv); }, 'Kochen: ' + rec.name, 'pick-cook'));
      }
      acts.append(button('btn soft', 'Aus dem Plan nehmen', () => { write('cats', (l) => setMeal(l, date, slot, '')); closeOverlay(); }, null, 'pick-clear'));
      box.append(acts);
      parts.push(box);
    }
    drawList();
    const sec = el('section');
    sec.append(el('h3', null, cur ? 'Anderes Gericht' : 'Gericht'), search, list);
    parts.push(sec, button('btn soft', 'Neues Rezept', () => openOverlay('rec:new'), null, 'pick-new'));
    root.replaceChildren(...parts);
  };
  search.addEventListener('input', drawList);
  draw(body);
}

// ---- Zutaten in den Einkauf (Essensplan und Sammlung) ---------------------------------------------
// Erst fragen, dann im write() neu rechnen: kam waehrenddessen etwas per Sync dazu, entsteht nichts doppelt.
export async function shopRecipes(recs) {
  if (!recs.length) { await askConfirm('Für die nächsten Tage ist noch kein Rezept geplant.', 'OK'); return; }
  const preview = shoppingFor(data.shop, recs, () => 0);
  if (!preview.length) { await askConfirm('Alle Zutaten stehen schon auf der Einkaufsliste oder wurden in den letzten Tagen gekauft.', 'OK'); return; }
  const used = new Set(preview.map((i) => i.r));
  const msg = (preview.length === 1 ? '1 Zutat' : preview.length + ' Zutaten') + ' aus ' + (used.size === 1 ? '1 Rezept' : used.size + ' Rezepten') + ' in den Einkauf legen?';
  if (!(await askConfirm(msg, 'Einkaufen'))) return;
  let n = 0;
  write('shop', (l) => l.concat(shoppingFor(l, recs, () => newId() + n++)));
  // Rezepte aus der Sammlung erscheinen damit auch als Gruppe im Einkauf
  write('recipes', (l) => l.map((r) => { if (used.has(String(r.id)) && r.status === 'saved') r.status = 'list'; return r; }));
}

function shopPlanned() {
  const days = planDays(berlinNow(nowDate()).date, shownDays);
  const want = plannedServings(data.cats, data.recipes, days);
  // Mengen auf die geplanten Portionen umrechnen (mehrfach geplant = zusammengezaehlt)
  return shopRecipes(plannedRecipes(data.cats, data.recipes, days).map((r) => Object.assign({}, r, { want: want[String(r.id)] })));
}

export function initMeals() { registerSheet('meal', { build: buildPicker }); }
