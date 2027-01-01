// Aufgaben zeigen und bedienen: Zeile mit Haken, Detail, Neu und Bearbeiten, Jeden Tag, Erledigt. Logik in tasks.js.
import { data, write, newId, nowDate } from './state.js';
import { el, button, icon, byFk } from './util.js';
import { berlinNow } from './calendar.js';
import { askConfirm } from './confirm.js';
import { registerSheet, openOverlay, closeOverlay, setTitle, redrawSheet, markClean } from './sheet.js';
import { spring, reduced } from './spring.js';
import {
  WHO, REMIND_OPTIONS, DAYS, kindOf, isRecurring, isDaily, isDate, dayFor, curDay, isDue, doneToday, doneBy, isMissed, statusText, rhythm, shortDate,
  planLists, doneOnce, newTask, applyPlan, complete, undo, skip, postpone, setDoneBy, addDays, firstWeekday, firstMonthday, weekday
} from './tasks.js';

export const now = () => berlinNow(nowDate());
const find = (l, id) => l.find((z) => String(z.id) === String(id));
const change = (id, fn) => write('tasks', (l) => { const t = find(l, id); if (t) fn(t); });

// ---- Eben abgehakt: jede Aufgabe behaelt 6 Sekunden lang ihre Zeile, fuer Person und Rueckgaengig ----------------
const FRESH_MS = 6000;
const fresh = new Map(); // id -> Timer
let onFreshEnd = () => {};
export const setFreshListener = (fn) => { onFreshEnd = fn; };
function drop(id) { clearTimeout(fresh.get(String(id))); fresh.delete(String(id)); }
function keep(id) { drop(id); fresh.set(String(id), setTimeout(() => {
  // Die Zeile geht gleich weg: wer per Tastatur darauf steht, landet auf der naechsten
  const a = document.activeElement;
  const row = a && a.dataset && String(a.dataset.fk || '').endsWith(String(id)) ? a.closest('.row') : null;
  const near = row && [row.nextElementSibling, row.previousElementSibling].map((x) => x && x.querySelector('.ring')).find(Boolean);
  fresh.delete(String(id));
  onFreshEnd();
  const n = near && byFk(near.dataset.fk);
  if (n) n.focus({ preventScroll: true });
}, FRESH_MS)); }
export const lists = () => planLists(data.tasks, now(), new Set(fresh.keys()));

export function completeTask(id) {
  const t = find(data.tasks, id);
  const d = now().date;
  if (!t || doneToday(t, d) || (!isRecurring(t) && t.done)) return;
  hideSnack(); // das Rueckgaengig vom Verschieben gilt jetzt nicht mehr
  if (!isDaily(t)) keep(id);
  change(id, (y) => complete(y, 'Beide', d));
}
// Nur was eben oder heute erledigt wurde: sonst naehme ein doppelter Tipp den Eintrag davor mit
function undoTask(id) {
  const t = find(data.tasks, id);
  const ok = t && (fresh.has(String(id)) || doneToday(t, now().date) || (!isRecurring(t) && t.done));
  hideSnack();
  drop(id);
  if (ok) change(id, undo);
}
function toggle(t, fk) {
  const d = now().date;
  if (doneToday(t, d) || (!isRecurring(t) && t.done)) undoTask(t.id); else completeTask(t.id);
  const i = byFk(fk) && byFk(fk).querySelector('i');
  if (i && !reduced.matches) { const p = spring(70, (x) => { i.style.transform = 'scale(' + x / 100 + ')'; }); p.set(70); p.to(100, { response: 0.3 }); }
}

// ---- Verschoben oder ausgelassen: 6 Sekunden Meldung mit Rueckgaengig -----------------------------------------------
let snackTimer = null;
function hideSnack() { clearTimeout(snackTimer); document.getElementById('snack').hidden = true; }
function move(id, fn, text) {
  const t = find(data.tasks, id);
  if (!t) return;
  const before = { due: t.due, moved: t.moved, today: t.today };
  change(id, fn);
  const bar = document.getElementById('snack');
  bar.replaceChildren(el('span', null, t.text + ' ' + text), button('link', 'Rückgängig', () => {
    hideSnack();
    change(id, (y) => Object.entries(before).forEach(([k, v]) => { if (v === undefined) delete y[k]; else y[k] = v; }));
  }, 'Rückgängig: ' + t.text));
  bar.hidden = false;
  clearTimeout(snackTimer);
  snackTimer = setTimeout(hideSnack, FRESH_MS);
}

// ---- Bausteine -----------------------------------------------------------------------------------------------------
export function check(label, on, fk, fn) {
  const r = button('ring', null, fn, label, fk);
  const i = el('i');
  i.append(icon('check'));
  r.append(i);
  r.setAttribute('role', 'checkbox');
  r.setAttribute('aria-checked', on ? 'true' : 'false');
  return r;
}
export function pill(label, on, fn, fk) {
  const b = button('pill', label, fn, null, fk);
  b.setAttribute('aria-pressed', on ? 'true' : 'false');
  return b;
}
function whoButtons(t, fk, after) {
  return ['Rik', 'Melina'].map((w) => {
    const on = doneBy(t) === w;
    const b = button('who ' + w[0], w[0], () => { after(); change(t.id, (y) => setDoneBy(y, on ? 'Beide' : w)); }, 'Erledigt von ' + w, fk + 'w' + w[0] + t.id);
    b.dataset.row = fk + t.id;
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    return b;
  });
}
const section = (title, ...kids) => { const s = el('section'); s.append(el('h3', null, title), ...kids); return s; };
const box = (cls, ...kids) => { const b = el('div', cls); b.append(...kids.filter(Boolean)); return b; };

// Zeile. where: 't-' = Fenster Heute (rechts steht nur eine Uhrzeit), 'h-' = Haushalt (Tag rechts, Rhythmus klein darunter)
export function taskRow(t, where) {
  const n = now();
  const done = doneToday(t, n.date) || (!isRecurring(t) && t.done);
  const isFresh = done && fresh.has(String(t.id));
  const home = where === 'h-';
  const late = isMissed(t, n);
  const day = curDay(t, n.date);
  let hint = '';
  if (!done && home) hint = (statusText(t, n) || (day && day > n.date ? shortDate(day, n.date) : '')).replace('am ', '');
  else if (!done && (late || (t.time && day === n.date))) hint = statusText(t, n);
  const row = el('div', 'row' + (done ? ' done' : '') + (home && !isFresh ? ' two' : ''));
  const name = button('name', null, () => openOverlay('task:' + t.id), t.text + (hint ? ', ' + hint : '') + '. Öffnen', where + 'n' + t.id);
  name.append(el('span', null, t.text));
  if (home && !done && isRecurring(t)) name.append(el('small', null, rhythm(t)));
  row.append(check(t.text, done, where + t.id, () => toggle(t, where + t.id)), name);
  if (isFresh) {
    const u = button('link', 'Rückgängig', () => undoTask(t.id), 'Rückgängig: ' + t.text, where + 'u' + t.id);
    u.dataset.row = where + t.id;
    row.append(box('undo', el('span', 'ask', 'Wer?'), ...whoButtons(t, where, () => keep(t.id)), u));
  } else if (hint) row.append(el('span', 'hint' + (late ? ' late' : ''), hint));
  return row;
}

// ---- Detail --------------------------------------------------------------------------------------------------------
const gone = (body) => { setTitle('Aufgabe'); body.replaceChildren(el('p', null, 'Diese Aufgabe gibt es nicht mehr.')); };

function buildDetail(body, id) {
  const t = find(data.tasks, id);
  if (!t) { gone(body); return; }
  setTitle(t.text);
  const n = now();
  const today = doneToday(t, n.date);
  const over = !isRecurring(t) && t.done;
  const day = curDay(t, n.date);
  const act = (fn) => () => { const y = find(data.tasks, id); closeOverlay(); if (y) fn(); };
  const st = today ? 'heute erledigt' : over ? 'erledigt' + (isDate(t.doneAt) ? ' am ' + shortDate(t.doneAt, n.date) : '')
    : isDue(t, n.date) && !statusText(t, n) ? (day === n.date || !day ? 'heute dran' : 'seit ' + shortDate(day, n.date)) : statusText(t, n);
  const line = [rhythm(t), st].filter(Boolean).join(', ') + (t.who !== 'Beide' && !isRecurring(t) ? ', für ' + t.who : '');
  const out = [el('p', isMissed(t, n) ? 'late' : null, line + (line.endsWith('.') ? '' : '.'))];
  if (today || over) {
    out.push(section('Erledigt von', box('opts', ...WHO.map((w) => pill(w, doneBy(t) === w, () => change(id, (y) => setDoneBy(y, w)), 'd-by' + w)))),
      button('btn soft', today ? 'Rückgängig' : 'Wieder öffnen', act(() => undoTask(id)), null, 'd-undo'));
  } else {
    const acts = box('acts', button('btn wide', 'Erledigt', act(() => completeTask(id)), null, 'd-ok'));
    const later = day || t.today
      ? button('btn soft', day && day > n.date ? 'Einen Tag später' : 'Morgen', act(() => move(id, (y) => postpone(y, n.date), day && day > n.date ? 'kommt einen Tag später.' : 'ist auf morgen verschoben.')), null, 'd-later')
      : button('btn soft', 'Heute machen', act(() => change(id, (y) => applyPlan(y, { due: n.date }, n.date))), null, 'd-today');
    if (isDaily(t)) { /* Jeden Tag: nichts zu verschieben */ } else if (isRecurring(t)) acts.append(later, button('btn soft', 'Auslassen', act(() => move(id, (y) => skip(y, n.date), 'ist ausgelassen.')), null, 'd-skip'));
    else { later.classList.add('wide'); acts.append(later); }
    out.push(acts);
  }
  const log = Array.isArray(t.log) ? t.log : [];
  if (log.length) {
    const h = el('div', 'hist');
    log.slice(0, 5).forEach((l) => h.append(el('span', 'num', shortDate(l.at, n.date)), el('span', null, l.by)));
    out.push(section('Zuletzt erledigt', h));
  }
  const foot = box('foot', button('link', 'Bearbeiten', () => openOverlay('edit:' + id), null, 'd-edit'), button('link danger', 'Löschen', async () => {
    if ((isRecurring(t) || !t.done) && !(await askConfirm('"' + t.text + '" wirklich löschen?' + (log.length ? ' Der Verlauf geht mit verloren.' : ''), 'Löschen'))) return;
    write('tasks', (l) => l.filter((z) => String(z.id) !== String(id)));
    closeOverlay();
  }, 'Aufgabe löschen', 'd-del'));
  body.replaceChildren(...out, foot);
}

// ---- Neu und Bearbeiten ----------------------------------------------------------------------------------------------
const STORES = [['Allgemein', 'Supermarkt'], ['Drogerie', 'Drogerie'], ['Andere', 'Andere']]; // wie die Karten im Einkauf
let addTo = 'home'; // wo Neu zuerst hinlegt, je nach offenem Bereich
export function openNew(where) { addTo = where; openOverlay('new'); }

function formOf(t) {
  const d = now().date;
  const k = t ? kindOf(t) : 'once';
  const own = t ? dayFor(t) : d;
  const day = own && own < d ? d : own; // laengst faellig heisst: heute
  const due = t && isDate(t.due) ? t.due : d;
  return {
    where: t ? 'home' : addTo, text: t ? t.text : '', rep: k === 'daily' ? 'gap' : k, n: t && isRecurring(t) && k !== 'fix' ? t.every : 7,
    grid: k === 'fix' && t.every === 'm' ? 'm' : 'w', wd: weekday(due), dom: (t && t.dom) || Number(due.slice(8)),
    day: day || (t && t.today ? d : ''), picked: false, time: (t && t.time) || '', remind: t && t.remind !== undefined ? String(t.remind) : '', more: !!(t && t.time), who: (t && t.who) || 'Beide', store: 'Allgemein'
  };
}
// Aus dem Formular wird nur uebernommen, was sich geaendert hat (sonst ueberschreibt der Dialog den Abgleich)
function planOf(f, was, t) {
  const d = now().date;
  const diff = (...ks) => !was || ks.some((k) => f[k] !== was[k]);
  const out = {};
  if (diff('text')) out.text = f.text;
  if (diff('rep', 'n', 'grid', 'wd', 'dom', 'day')) {
    const base = t && doneToday(t, d) ? addDays(d, 1) : d; // heute schon erledigt: erst danach wieder
    if (f.rep === 'once') { out.every = null; out.due = f.day || null; }
    if (f.rep === 'gap') {
      out.every = f.n;
      const last = t && Array.isArray(t.log) && t.log[0] ? t.log[0].at : null;
      if (diff('rep', 'day')) out.due = f.day || d;
      else if (last && f.n !== 'm') out.due = addDays(last, f.n); // anderer Abstand: ab dem letzten Mal neu gerechnet
    }
    if (f.rep === 'fix' && diff('rep', 'grid', 'wd', 'dom')) {
      out.fix = true;
      out.every = f.grid === 'w' ? 7 : 'm';
      out.dom = f.grid === 'w' ? null : f.dom;
      out.due = f.grid === 'w' ? firstWeekday(f.wd, base) : firstMonthday(f.dom, base);
    } else if (f.rep !== 'fix' && diff('rep')) out.fix = false;
  }
  // Ueberfaellig und im Formular steht Heute: mit neuer Uhrzeit oder einem Tipp auf Heute gilt auch wirklich heute
  const late = t && dayFor(t) && dayFor(t) < d && f.rep !== 'fix' && f.day === d && out.due === undefined;
  if (late && (f.picked || (f.time && diff('time', 'remind')))) out.due = d;
  if (diff('time')) out.time = f.time || null;
  if (diff('remind')) out.remind = f.remind === '' ? null : f.remind;
  if (f.rep === 'once' && !f.day) { out.time = null; out.remind = null; } // Irgendwann hat keine Uhrzeit
  if (f.rep === 'once' && diff('who')) out.who = f.who;
  return out;
}

let formChanged = () => false;
function buildForm(body, id) {
  formChanged = () => false;
  const t = id ? find(data.tasks, id) : null;
  if (id && !t) { gone(body); return; }
  setTitle(id ? 'Bearbeiten' : 'Neu');
  const f = formOf(t);
  const was = t ? { ...f } : null;
  const wasDay = t && dayFor(t) && dayFor(t) < now().date ? dayFor(t) : null;
  formChanged = () => (was ? Object.keys(was).some((k) => k !== 'more' && was[k] !== f[k]) : !!f.text.trim());
  let note = '';
  const redraw = (fk) => redrawSheet(draw, 'a-' + fk);
  const pick = (key, val, label) => pill(label, f[key] === val, () => { f[key] = val; if (key === 'day') f.picked = true; note = ''; redraw(key + val); }, 'a-' + key + val);

  const save = () => {
    const text = f.text.trim().slice(0, 60);
    if (!text) { note = f.where === 'shop' ? 'Was soll auf die Liste?' : 'Wie heißt die Aufgabe?'; redraw('text'); return; }
    if (f.where === 'shop') {
      // Das Fenster bleibt offen, damit man gleich das Naechste eintippen kann
      write('shop', (l) => { l.push({ t: text, done: false, at: newId(), g: f.store }); });
      f.text = '';
      markClean();
      note = text + ' steht auf der Liste.';
      redraw('text');
      return;
    }
    const d = now().date;
    if (t) { const plan = planOf({ ...f, text }, was, find(data.tasks, id) || t); change(id, (y) => applyPlan(y, plan, d)); } else write('tasks', (l) => { l.push(newTask(newId(), planOf({ ...f, text }, null, null), d)); });
    closeOverlay();
  };

  const stepper = (key, max, less, more, label) => {
    const move = (by, name) => button('x', by < 0 ? '−' : '+', () => { f[key] = Math.max(1, Math.min(max, (f[key] === 'm' ? 30 : f[key]) + by)); redraw(name); }, name, 'a-' + name);
    return box('step', move(-1, less), el('span', 'num', label), move(1, more));
  };

  const domSelect = () => {
    const sel = el('select', 'field small');
    sel.dataset.fk = 'a-dom';
    sel.setAttribute('aria-label', 'Tag im Monat');
    for (let n = 1; n <= 31; n++) { const o = el('option', null, 'am ' + n + '.'); o.value = String(n); sel.append(o); }
    sel.value = String(f.dom);
    sel.addEventListener('change', () => { f.dom = Number(sel.value); });
    return sel;
  };

  function draw(root) {
    const d = now().date;
    const inp = el('input', 'field');
    inp.type = 'text'; inp.value = f.text; inp.maxLength = 60; inp.autocomplete = 'off'; inp.enterKeyHint = 'done';
    inp.dataset.fk = 'a-text';
    if (!id) inp.dataset.first = '';
    inp.placeholder = f.where === 'shop' ? 'Zum Beispiel Milch' : 'Zum Beispiel Bad putzen';
    inp.setAttribute('aria-label', f.where === 'shop' ? 'Artikel' : 'Aufgabe');
    inp.addEventListener('input', () => { f.text = inp.value; });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); save(); } });
    const out = [];
    if (!id) out.push(box('opts', pick('where', 'home', 'Haushalt'), pick('where', 'shop', 'Einkauf')));
    const msg = el('p', 'note', note);
    msg.setAttribute('role', 'status');
    out.push(box('', inp, msg));
    if (f.where === 'shop') {
      out.push(section('Laden', box('opts', ...STORES.map(([v, l]) => pick('store', v, l)))));
    } else {
      const rep = section('Wie oft', box('opts', pick('rep', 'once', 'Einmal'), pick('rep', 'gap', 'Alle paar Tage'), pick('rep', 'fix', 'Fester Tag')));
      if (f.rep === 'gap') rep.append(box('opts', pick('n', 1, 'Jeden Tag'), pick('n', 7, 'Jede Woche'), pick('n', 14, 'Alle 2 Wochen'), pick('n', 28, 'Alle 4 Wochen')), stepper('n', 90, 'Weniger Tage', 'Mehr Tage', f.n === 'm' ? 'Jeden Monat' : f.n === 1 ? 'Jeden Tag' : 'Alle ' + f.n + ' Tage'), el('p', 'muted', f.n === 1 ? 'Steht jeden Tag in der Reihe zum Antippen.' : 'Zählt ab dem Tag, an dem es erledigt wurde.'));
      if (f.rep === 'fix') {
        rep.append(box('opts', pick('grid', 'w', 'Wochentag'), pick('grid', 'm', 'Tag im Monat')));
        rep.append(f.grid === 'w' ? box('set-days', ...[1, 2, 3, 4, 5, 6, 0].map((w) => { const p = pick('wd', w, DAYS[w].slice(0, 2)); p.setAttribute('aria-label', DAYS[w]); return p; })) : domSelect());
        rep.append(el('p', 'muted', 'Bleibt auf diesem Tag, egal wann es erledigt wird.'));
      }
      out.push(rep);
      if (f.rep === 'once' || (f.rep === 'gap' && f.n !== 1)) {
        const date = el('input', 'field small');
        date.type = 'date'; date.value = f.day; date.dataset.fk = 'a-date';
        date.setAttribute('aria-label', 'Anderer Tag');
        date.addEventListener('change', () => { f.day = date.value; redraw('date'); });
        out.push(section(f.rep === 'once' ? 'Wann' : 'Das nächste Mal', box('opts', pick('day', d, 'Heute'), pick('day', addDays(d, 1), 'Morgen'), f.rep === 'once' ? pick('day', '', 'Irgendwann') : null, date), ...(wasDay && f.day === d ? [el('p', 'muted', 'War am ' + shortDate(wasDay, d) + ' dran.')] : [])));
      }
      if (id && f.rep === 'once') out.push(section('Für wen', box('opts', ...WHO.map((w) => pick('who', w, w)))));
      if (f.rep === 'once' && !f.day) { /* Irgendwann: keine Uhrzeit */ } else if (f.more) {
        const time = el('input', 'field small');
        time.type = 'time'; time.value = f.time; time.dataset.fk = 'a-time';
        time.setAttribute('aria-label', 'Uhrzeit');
        const remind = el('select', 'field small');
        remind.dataset.fk = 'a-remind';
        remind.setAttribute('aria-label', 'Erinnerung');
        REMIND_OPTIONS.forEach(([v, l]) => { const o = el('option', null, l); o.value = v === null ? '' : String(v); remind.append(o); });
        remind.value = f.remind;
        remind.disabled = !f.time;
        time.addEventListener('input', () => { f.time = time.value; remind.disabled = !f.time; });
        remind.addEventListener('change', () => { f.remind = remind.value; });
        out.push(section('Uhrzeit und Erinnerung', box('opts', time, remind)));
      } else out.push(button('link', 'Uhrzeit und Erinnerung', () => { f.more = true; redraw('time'); }, null, 'a-more'));
    }
    const go = button('btn save', id ? 'Speichern' : f.where === 'shop' ? 'Auf die Einkaufsliste' : 'Aufgabe anlegen', save, null, 'a-save');
    root.replaceChildren(...out, go);
  }
  draw(body);
}

// ---- Jeden Tag, Erledigt ------------------------------------------------------------------------------------------------
// Zeile im Fenster: Haken, Name oeffnet das Detail, rechts die Person
function personRow(t, fk) {
  const d = now().date;
  const done = doneToday(t, d) || (!isRecurring(t) && t.done);
  const row = el('div', 'row' + (done ? ' done' : ''));
  const name = button('name', null, () => openOverlay('task:' + t.id), t.text + ' öffnen', fk + 'n' + t.id);
  name.append(el('span', null, t.text));
  row.append(check(t.text, done, fk + t.id, () => { drop(t.id); if (done) undoTask(t.id); else { completeTask(t.id); drop(t.id); } }), name);
  if (done) row.append(box('undo', ...whoButtons(t, fk, () => {})));
  return row;
}
const empty = (text) => el('p', 'muted', text);
let olderShown = 30;

export function initTasks() {
  registerSheet('task', { build: buildDetail, live: true });
  registerSheet('edit', { build: buildForm, form: () => formChanged() });
  registerSheet('new', { build: (body) => buildForm(body, ''), form: () => formChanged() });
  registerSheet('dailies', { live: true, build: (body) => { setTitle('Jeden Tag'); const l = lists().daily; body.replaceChildren(l.length ? box('', ...l.map((t) => personRow(t, 'l-'))) : empty('Noch nichts Tägliches angelegt.')); } });
  registerSheet('done', { live: true, build: (body) => { setTitle('Heute erledigt'); const l = lists().done; body.replaceChildren(l.length ? box('', ...l.map((t) => personRow(t, 'l-'))) : empty('Heute ist noch nichts erledigt.')); } });
  registerSheet('older', { live: true, build: (body) => {
    setTitle('Erledigt');
    const all = doneOnce(data.tasks);
    const more = all.length > olderShown ? button('link', 'Ältere zeigen', () => { olderShown += 30; openOverlay('older'); }, null, 'l-more') : null;
    body.replaceChildren(all.length ? box('', ...all.slice(0, olderShown).map((t) => personRow(t, 'l-')), more) : empty('Hier stehen später die erledigten Aufgaben.'));
  } });
}
export { undoTask };
