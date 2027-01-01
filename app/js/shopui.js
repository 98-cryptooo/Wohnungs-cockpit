// Einkauf: nach Laden, darin Rezepte als Untergruppe (einklappbar). Neues kommt ueber das Plus dazu.
import { data, write } from './state.js';
import { el, button, icon, safeUrl } from './util.js';
import { recipeForItem } from './core.js';
import { cookRecipe, dropRecipe } from './cook.js';
import { askConfirm } from './confirm.js';
import { check } from './tasksui.js';

const STORES = [['food', 'Supermarkt'], ['drug', 'Drogerie'], ['other', 'Andere']];
function storeOf(x) {
  if (x.r || x.u) return 'food';
  const g = String(x.g || '').trim().toLowerCase();
  if (g === 'drogerie') return 'drug';
  return !g || g === 'allgemein' ? 'food' : 'other';
}
const byDone = (a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0);
// Zuordnung Posten zu Rezept: ueber r (ID), u (Link) oder u mit g (Name), siehe core.js itemBelongsTo.
// Ohne passendes Rezept (die Partner-App hat es noch nicht hochgeladen) gruppiert der Posten nach r oder g.
const recipeKey = (x) => {
  const rec = recipeForItem(data.recipes, x);
  return rec ? 'rec:' + rec.id : (x.r ? 'r:' + x.r : (x.u ? 'g:' + x.g : null));
};

// Eingeklappte Rezepte: Eintraege in cats mit id "rec-<Schluessel>" (done = eingeklappt), so gleicht der Sync sie ab.
const isCollapsed = (key) => data.cats.some((c) => c.id === 'rec-' + key && c.done);
function toggleCollapsed(key) {
  write('cats', (l) => {
    const y = l.find((z) => z.id === 'rec-' + key);
    if (y) y.done = !y.done; else l.push({ id: 'rec-' + key, done: true });
  });
}
function toggleShop(at) {
  write('shop', (list) => {
    const x = list.find((y) => y.at === at);
    if (!x) return;
    x.done = !x.done;
    if (x.done) x.doneAt = Date.now(); else delete x.doneAt;
  });
}
// Nur selbst eingetragene Artikel. Rezept-Zutaten gehen mit "Abwählen" oder nach dem Kochen weg
// und zaehlen fuer "schon gekauft" beim Essensplan (BOUGHT_DAYS).
async function clearDone(n) {
  const one = data.shop.find((x) => x.done && !recipeKey(x));
  const stay = data.shop.some((x) => x.done && recipeKey(x)) ? ' Abgehakte Zutaten bleiben, bis das Rezept fertig ist.' : '';
  if (!(await askConfirm((n === 1 ? '"' + one.t + '" entfernen?' : n + ' erledigte Artikel entfernen?') + stay, 'Entfernen'))) return;
  write('shop', (list) => list.filter((x) => !(x.done && !recipeKey(x))));
}

export const openItems = () => STORES.flatMap(([k]) => data.shop.filter((x) => !x.done && storeOf(x) === k));

function itemRow(x) {
  const flip = () => toggleShop(x.at);
  const row = el('div', 'row' + (x.done ? ' done' : ''));
  const name = button('name', null, flip);
  name.tabIndex = -1;
  name.setAttribute('aria-hidden', 'true');
  name.append(el('span', null, x.t));
  row.append(check(x.t + (x.q ? ', ' + x.q : ''), !!x.done, 's-' + x.at, flip), name);
  if (x.q) row.append(el('span', 'hint muted', x.q));
  return row;
}

function recipeGroup(key, members) {
  const rec = recipeForItem(data.recipes, members[0]);
  const title = rec ? rec.name : (members.map((x) => x.g).find(Boolean) || 'Rezept');
  const ckey = rec ? 'rec:' + rec.id : 'key:' + key;
  const closed = isCollapsed(ckey);
  const open = members.filter((x) => !x.done).length;
  const box = el('div', 'sub');
  const tog = button('sub-toggle', null, () => toggleCollapsed(ckey), 'Für ' + title + (open ? ', ' + open + ' offen' : ', alles da'), 's-tog-' + ckey);
  tog.setAttribute('aria-expanded', closed ? 'false' : 'true');
  tog.append(icon(closed ? 'next' : 'down'), el('span', null, 'Für ' + title), el('span', 'num muted', open ? String(open) : ''));
  box.append(tog);
  if (closed) return box;
  const acts = el('div', 'sub-acts');
  if (rec) {
    acts.append(button('link', 'Kochen', () => cookRecipe(rec.id), 'Kochen: ' + title, 's-cook-' + rec.id),
      button('link', 'Abwählen', async () => { if (await askConfirm('"' + title + '" abwählen? Die Zutaten verschwinden von der Einkaufsliste, das Rezept bleibt in der Sammlung.', 'Abwählen')) dropRecipe(rec.id); }, 'Rezept abwählen: ' + title, 's-drop-' + rec.id));
  } else {
    acts.append(el('span', 'muted', 'Anleitung noch nicht synchronisiert'));
    const href = members.map((x) => safeUrl(x.u)).find(Boolean);
    if (href) {
      const a = el('a', 'link', 'Original öffnen');
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.setAttribute('aria-label', 'Original öffnen: ' + title);
      acts.append(a);
    }
  }
  box.append(...members.slice().sort(byDone).map(itemRow), acts);
  return box;
}

export function shopView(topRow) {
  const out = [];
  STORES.forEach(([k, name]) => {
    const list = data.shop.filter((x) => storeOf(x) === k);
    if (!list.length) return;
    const c = el('section', 'card');
    const h = el('h2', null, name);
    const open = list.filter((x) => !x.done).length;
    h.append(el('span', 'num', open ? String(open) : 'alles da'));
    c.append(h, ...list.filter((x) => !recipeKey(x)).sort(byDone).map(itemRow));
    [...new Set(list.map(recipeKey).filter(Boolean))].forEach((key) => c.append(recipeGroup(key, list.filter((x) => recipeKey(x) === key))));
    out.push(c);
  });
  const doneN = data.shop.filter((x) => x.done && !recipeKey(x)).length;
  const clear = doneN ? button('link', 'Erledigte entfernen', () => clearDone(doneN), null, 's-clear') : null;
  if (!out.length) return [topRow('Einkauf'), el('p', 'empty', 'Die Liste ist leer. Mit dem Plus kommt etwas dazu.')];
  const halves = el('div', 'halves' + (out.length < 2 ? ' one' : ''));
  halves.append(...out);
  return [topRow('Einkauf', clear), halves];
}
