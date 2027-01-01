// Das Fenster Heute: Tag, Wetter, Arbeitsweg, naechster Termin, faellige Aufgaben, Jeden Tag, Essen, Beim Gehen.
import { data, write } from './state.js';
import { el, button, icon } from './util.js';
import { berlinNow } from './calendar.js';
import { computeCal, todayWeather, commutes } from './info.js';
import { lists, taskRow, check, completeTask, undoTask } from './tasksui.js';
import { DAYS, weekday, doneToday } from './tasks.js';
import { LEAVE_ITEMS, leaveChecked, leaveReady, toggleLeave } from './leave.js';
import { mealsOn, mealServings } from './meals.js';
import { cookRecipe } from './cook.js';
import { registerSheet, openOverlay, closeOverlay, setTitle } from './sheet.js';
import { isSide } from './device.js';
import { go } from './nav.js';

const $ = (id) => document.getElementById(id);
export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const COOK_FROM = 11 * 60;
const LUNCH_UNTIL = 14 * 60;
const MAX_ROWS = 6; // untereinander (iPhone, iPad hochkant)
let hidden = [];
// Faelliges, das links keinen Platz hatte. Der Bereich Haushalt zeigt es.
export const overflow = () => hidden;

function linkNext(text, fn, fk) {
  const b = button('link', text, fn, null, fk);
  b.append(icon('next'));
  return b;
}

function renderNow(now, b) {
  const ways = commutes(now).map((w, i) => {
    const row = el('div', 'way-row');
    const who = el('span', 'who ' + w.name[0], w.name[0]);
    who.setAttribute('role', 'img');
    who.setAttribute('aria-label', w.name);
    row.append(who, el('span', 'big num' + (i ? '' : ' lit'), w.go), el('span', w.late ? 'late' : null, w.text));
    return row;
  });
  const next = computeCal(now).next;
  const out = [];
  if (ways.length) { const box = el('div', 'way'); box.append(...ways); out.push(box); }
  if (next) {
    const isToday = next.date === b.date;
    const when = [isToday ? '' : next.diff === 1 ? 'Morgen' : next.diff < 7 ? DAYS[weekday(next.date)] : 'am ' + Number(next.date.slice(8)) + '.' + Number(next.date.slice(5, 7)) + '.', next.time].filter(Boolean).join(' ') || 'Heute';
    const p = el('p', 'big' + (ways.length || !isToday ? ' small' : ''));
    p.append(el('span', 'at num' + (isToday && !ways.length ? ' lit' : ''), when), next.title);
    out.push(p);
  }
  $('now').hidden = !out.length;
  $('now').replaceChildren(...out);
}

function renderTodo() {
  const L = lists();
  const n = L.done.length;
  $('todo-h').textContent = L.open ? L.open + (L.open === 1 ? ' Aufgabe offen' : ' Aufgaben offen') : n ? 'Alles erledigt' : 'Heute ist nichts dran';
  $('todo-done').replaceChildren(...(n ? [linkNext(n + ' erledigt', () => openOverlay('done'), 'done')] : []));
  const root = $('todo');
  root.classList.remove('tight');
  const draw = (k) => {
    hidden = L.today.slice(k);
    root.replaceChildren(...L.today.slice(0, k).map((t) => taskRow(t, 't-')));
    if (hidden.length) { const m = linkNext(hidden.length + ' weitere', () => go('home'), 'more'); m.className = 'more'; root.append(m); }
  };
  let k = isSide() ? L.today.length : Math.min(L.today.length, MAX_ROWS);
  draw(k);
  // Nebeneinander wird nie gescrollt: so viele Zeilen, wie passen
  const full = () => root.scrollHeight > root.clientHeight + 1;
  if (isSide() && root.clientHeight && full()) root.classList.add('tight'); // erst kleinere Zeilen, dann weniger
  if (isSide() && root.clientHeight) while (k > 0 && full()) draw(--k);
}

function renderDaily(today) {
  const days = lists().daily;
  $('daily-sec').hidden = !days.length;
  if (!days.length) return;
  const any = days.some((t) => doneToday(t, today));
  $('daily-more').replaceChildren(linkNext(any ? 'Wer war es?' : 'Alle', () => openOverlay('dailies'), 'dailies'));
  $('daily').replaceChildren(...days.map((t) => {
    const ok = doneToday(t, today);
    const b = button('pill', null, () => { if (ok) undoTask(t.id); else completeTask(t.id); }, null, 'y-' + t.id);
    const i = el('i');
    i.append(icon('check'));
    b.append(i, el('span', null, t.text));
    b.setAttribute('role', 'checkbox');
    b.setAttribute('aria-checked', ok ? 'true' : 'false');
    return b;
  }));
}

function renderEvening(b, nowMs) {
  const m = mealsOn(data.cats, b.date);
  const slot = m.mittag && b.minutes < LUNCH_UNTIL ? 'mittag' : 'abend';
  const entry = m[slot];
  const rec = entry ? data.recipes.find((r) => String(r.id) === String(entry.rid)) : null;
  const early = b.minutes < COOK_FROM;
  const label = slot === 'mittag' ? 'Heute Mittag' : 'Heute Abend';
  const p = button('meal', null, () => openOverlay('meal:' + b.date + ':' + slot), label + ': ' + (rec ? rec.name + '. Ändern' : 'Gericht wählen'), 'e-meal');
  p.append(el('span', null, label), el('b', null, rec ? rec.name : 'Gericht wählen'));
  const out = [p];
  if (rec && !early) out.push(button('btn' + (b.minutes < 16 * 60 ? ' soft' : ''), 'Kochen', () => cookRecipe(rec.id, mealServings(entry, rec)), 'Kochen: ' + rec.name, 'e-cook'));
  const leave = button('btn soft leave', null, () => openOverlay('leave'), null, 'e-leave');
  const ready = leaveReady(data.cats, nowMs);
  leave.append(icon(ready ? 'check' : 'door'), 'Beim Gehen');
  if (ready) leave.setAttribute('aria-label', 'Beim Gehen, alles erledigt');
  out.push(leave);
  $('evening').classList.toggle('early', !(rec && !early));
  $('evening').replaceChildren(...out);
}

export function renderToday(now) {
  const b = berlinNow(now);
  const [, m, d] = b.date.split('-').map(Number);
  $('date').textContent = DAYS[weekday(b.date)];
  const w = todayWeather(now);
  $('weather').textContent = d + '. ' + MONTHS[m - 1] + (w ? ', ' + w : '');
  renderNow(now, b);
  renderDaily(b.date);
  renderEvening(b, now.getTime());
  renderTodo(); // zuletzt: bekommt den Platz, der uebrig ist
}

function buildLeave(body, arg, now) {
  setTitle('Beim Gehen');
  const on = leaveChecked(data.cats, now.getTime());
  const list = el('div');
  LEAVE_ITEMS.forEach(([id, label]) => {
    const flip = () => write('cats', (l) => toggleLeave(l, id, now.getTime()));
    const row = el('div', 'row' + (on.has(id) ? ' done' : ''));
    const name = button('name', null, flip);
    name.tabIndex = -1;
    name.setAttribute('aria-hidden', 'true');
    name.append(el('span', null, label));
    row.append(check(label, on.has(id), 'g-' + id, flip), name);
    list.append(row);
  });
  body.replaceChildren(list, button('btn', 'Fertig', closeOverlay, null, 'g-ok'));
}
export function initToday() { registerSheet('leave', { build: buildLeave, live: true }); }
