// Die Bereiche rechts (am iPhone: eigene Seiten) und die Leiste unten.
import { data } from './state.js';
import { el, button, icon } from './util.js';
import { berlinNow } from './calendar.js';
import { allEvents, calIndex, calNote, computeCal } from './info.js';
import { lists, taskRow } from './tasksui.js';
import { addDays, dayFor, shortDate, weekday, DAYS, doneOnce } from './tasks.js';
import { mealsOn } from './meals.js';
import { foodView, recipeName } from './mealsui.js';
import { shopView, openItems } from './shopui.js';
import { overflow, MONTHS } from './today.js';
import { registerSheet, openOverlay, setTitle } from './sheet.js';
import { dev, isPhone, isSide } from './device.js';
import { view, go } from './nav.js';

const $ = (id) => document.getElementById(id);
const WEEKS = 5;
const dayName = (d, today) => (d === today ? 'Heute' : d === addDays(today, 1) ? 'Morgen' : shortDate(d, today));
const at = (e) => (e.time ? e.time + ' ' : '') + e.title;
const byTime = (a, b) => (a.time || '').localeCompare(b.time || '');

function card(title, ...kids) {
  const c = el('section', 'card');
  if (title) c.append(el('h2', null, title));
  c.append(...kids);
  return c;
}
function topRow(title, ...kids) {
  const t = el('div', 'top');
  t.append(el('h1', null, title), ...kids.filter(Boolean));
  return t;
}
function eventsByDay(now) {
  const map = {};
  // Aufbereitet (Uhrzeit aus dem Titel geholt, Vergangenes von heute weg)
  computeCal(now).cal.forEach((e) => { (map[e.date] = map[e.date] || []).push(e); });
  return map;
}

const VIEWS = {
  start(now, today) {
    const ev = eventsByDay(now);
    const next = lists().next;
    const max = isPhone() ? 3 : dev() === 'macw' ? 8 : 5;
    const rows = [];
    for (let i = 1; i <= 41 && rows.length < max; i++) {
      const d = addDays(today, i);
      const es = ev[d] || [];
      const home = next.filter((t) => dayFor(t) === d);
      const m = mealsOn(data.cats, d);
      const food = [m.mittag, m.abend].map((x) => x && recipeName(x.rid)).filter(Boolean);
      if (!es.length && !home.length && !food.length) continue;
      const box = el('div');
      if (es.length) box.append(el('strong', 'num', es.map(at).join(', ')));
      const extra = el('div', 'extra');
      if (food.length) { const s = el('span'); s.append(icon('food'), food.join(', ')); extra.append(s); }
      if (home.length) { const s = el('span'); s.append(icon('home'), home.map((t) => t.text).join(', ')); extra.append(s); }
      if (extra.childNodes.length) box.append(extra);
      const row = button('dayrow', null, () => openOverlay('day:' + d), null, 'v-' + d);
      row.append(el('b', 'num', dayName(d, today)), box);
      rows.push(row);
    }
    const out = [card('Nächste Tage', ...(rows.length ? rows : [el('p', 'muted', 'In den nächsten Wochen steht nichts an.')]))];
    if (isPhone()) return out;
    const open = openItems();
    const most = dev() === 'macw' ? 14 : dev() === 'mac' ? 9 : 8;
    const shown = open.length > most ? open.slice(0, most - 1) : open;
    const b = button('card open-card', null, () => go('shop'), 'Einkauf öffnen, ' + open.length + ' offen', 'v-shop');
    const ttl = el('span', 'ttl', 'Einkauf');
    ttl.append(el('span', 'num', open.length ? String(open.length) : ''), icon('next'));
    const items = el('span', 'items');
    items.append(...shown.map((x) => el('span', null, x.t)));
    if (open.length > shown.length) items.append(el('span', 'muted', open.length - shown.length + ' weitere'));
    if (!open.length) items.append(el('span', 'muted', 'Nichts offen'));
    b.append(ttl, items);
    out.push(b);
    return out;
  },

  cal(now, today) {
    const ev = eventsByDay(now);
    const first = addDays(today, -((weekday(today) + 6) % 7)); // Montag dieser Woche
    const last = addDays(first, WEEKS * 7 - 1);
    const g = el('div', 'month');
    g.append(...['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((w) => el('span', null, w)));
    for (let i = 0; i < WEEKS * 7; i++) {
      const d = addDays(first, i);
      const es = (ev[d] || []).slice().sort(byTime);
      const [, m, n] = d.split('-').map(Number);
      const b = button('day num' + (d === today ? ' today' : d < today ? ' past' : ''), null, () => openOverlay('day:' + d),
        DAYS[weekday(d)] + ', ' + n + '. ' + MONTHS[m - 1] + (es.length ? ', ' + es.map(at).join(', ') : ''), 'c-' + d);
      const dots = el('span', 'dots');
      dots.append(...es.slice(0, 3).map((e) => el('i', 'c' + calIndex(e.cal))));
      b.append(el('b', null, n === 1 && d !== today ? n + '.' + m + '.' : String(n)), dots, ...es.slice(0, es.length > 3 ? 2 : 3).map((e) => el('p', 'c' + calIndex(e.cal), at(e))));
      if (es.length > 3) b.append(el('p', 'muted', es.length - 2 + ' weitere'));
      g.append(b);
    }
    const a = Number(first.slice(5, 7));
    const z = Number(last.slice(5, 7));
    const out = [card(MONTHS[a - 1] + (a === z ? '' : ' und ' + MONTHS[z - 1]), g)];
    const note = calNote();
    if (note) out[0].append(el('p', 'muted', note));
    const up = computeCal(now).cal.slice(0, 14);
    const names = new Set(allEvents(now).map((e) => e.cal).filter(Boolean));
    const list = el('div', 'list2');
    list.append(...up.map((e) => {
      const row = el('div');
      const t = el('span', 'num ev');
      if (names.size > 1) t.append(el('i', 'bar c' + calIndex(e.cal)));
      t.append(el('span', null, at(e)));
      row.append(el('b', 'num', dayName(e.date, today)), t);
      return row;
    }));
    out.push(card('Nächste Termine', up.length ? list : el('p', 'muted', 'Keine Termine.')));
    return out;
  },

  home() {
    const L = lists();
    const sec = (title, list) => (list.length ? [card(title, ...list.map((t) => taskRow(t, 'h-')))] : []);
    const cards = [...sec(isSide() ? 'Auch heute dran' : 'Jetzt dran', isSide() ? overflow() : L.today), ...sec('Als Nächstes', L.next), ...sec('Irgendwann', L.someday)];
    const older = doneOnce(data.tasks).length ? button('link', 'Erledigte ansehen', () => openOverlay('older'), null, 'h-older') : null;
    if (!cards.length) cards.push(el('p', 'empty', 'Nichts geplant. Mit dem Plus kommt eine Aufgabe dazu.'));
    const box = el('div', isSide() ? 'stack' : 'halves' + (cards.length < 2 ? ' one' : ''));
    box.append(...cards);
    return [topRow('Haushalt', older), box];
  },

  food: (now, today) => foodView(today, topRow, dayName),
  shop: () => shopView(topRow)
};

// Ein Tag: Termine mit Kalender, Essen, Aufgaben
function buildDay(body, d, now) {
  const today = berlinNow(now).date;
  const [, m, n] = d.split('-').map(Number);
  setTitle(DAYS[weekday(d)] + ', ' + n + '. ' + MONTHS[m - 1]);
  const out = [];
  const es = (eventsByDay(now)[d] || []).slice().sort(byTime);
  const part = (title, kids) => { const s = el('section'); s.append(el('h3', null, title), ...kids); out.push(s); };
  if (es.length) {
    part('Termine', es.map((e) => {
      const r = el('div', 'evrow');
      const t = el('div');
      t.append(el('strong', null, e.title));
      if (e.cal) t.append(el('small', null, e.cal));
      r.append(el('i', 'bar c' + calIndex(e.cal)), el('span', 'num', e.time || 'Ganztägig'), t);
      return r;
    }));
  }
  const tasks = lists()[d === today ? 'today' : 'next'].filter((t) => d === today || dayFor(t) === d);
  if (tasks.length) part('Haushalt', tasks.map((t) => { const r = el('div', 'row plain'); const b = button('name', null, () => openOverlay('task:' + t.id), null, 'dt-' + t.id); b.append(el('span', null, t.text)); r.append(b, icon('next')); return r; }));
  if (d >= today) {
    const meals = mealsOn(data.cats, d);
    part('Essen', ['mittag', 'abend'].filter((s) => s === 'abend' || meals[s]).map((s) => {
      const name = meals[s] && recipeName(meals[s].rid);
      const r = el('div', 'row plain');
      const b = button('name', null, () => openOverlay('meal:' + d + ':' + s), null, 'dm-' + s);
      b.append(el('span', null, name || 'Gericht wählen'));
      r.append(b);
      if (meals.mittag) r.append(el('span', 'hint muted', s === 'mittag' ? 'Mittag' : 'Abend'));
      r.append(icon('next'));
      return r;
    }));
  }
  if (!out.length) out.push(el('p', 'muted', 'Dieser Tag ist vorbei.'));
  body.replaceChildren(...out);
}

export const TABS = [['start', 'Übersicht'], ['cal', 'Kalender'], ['home', 'Haushalt'], ['food', 'Essen'], ['shop', 'Einkauf']];

export function renderView(now) {
  const v = $('view');
  const app = $('app');
  const keep = [v.scrollTop, app.scrollTop];
  app.dataset.view = view();
  v.className = 'view ' + view();
  v.replaceChildren(...VIEWS[view()](now, berlinNow(now).date));
  [v.scrollTop, app.scrollTop] = keep;
  TABS.forEach(([id]) => {
    const b = $('tab-' + id);
    if (view() === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  $('tab-start').lastChild.textContent = isSide() ? 'Übersicht' : 'Heute';
}

export function initViews(onNew) {
  registerSheet('day', { build: buildDay, live: true });
  $('dock').replaceChildren(...TABS.map(([id, label]) => {
    const b = button('tab', null, () => go(id));
    b.id = 'tab-' + id;
    b.append(icon(id), el('span', null, label));
    return b;
  }));
  const plus = button('plus', null, onNew, 'Neu anlegen');
  plus.id = 'btn-new';
  plus.append(icon('plus'));
  $('dock').append(plus);
}
