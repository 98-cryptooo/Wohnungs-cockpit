// Tests fuer die Aufgaben-Logik ab 4.0 und die Liste "Beim Gehen". Die Nummern (AT) sind die Abnahmetests der Spec.
//   node tests/tasks.test.mjs
import assert from 'node:assert/strict';
import {
  nextDue, addMonth, addDays, firstWeekday, firstMonthday, newTask, applyPlan, complete, undo, skip, postpone, setDoneBy, doneBy,
  kindOf, dayFor, isDue, doneToday, isMissed, statusText, rhythm, planLists, doneOnce, reminderKey, reminderText, isRecurring, LOG_MAX
} from '../app/js/tasks.js';
import { leaveChecked, leaveReady, toggleLeave, LEAVE_ITEMS } from '../app/js/leave.js';
import { normalizeEntry, createStore, createClock } from '../app/js/core.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const at = (date, hm = '12:00') => ({ date, minutes: +hm.slice(0, 2) * 60 + +hm.slice(3, 5) });
const copy = (x) => JSON.parse(JSON.stringify(x));
const ids = (l) => l.map((t) => t.id);

test('AT 2 Abstand: am 10. erledigt ergibt den 17., am 12. den 19.', () => {
  const t = newTask(1, { text: 'Bad putzen', every: 7 }, '2026-11-03');
  assert.equal(t.due, '2026-11-03');
  complete(t, 'Rik', '2026-11-10');
  assert.equal(t.due, '2026-11-17');
  const u = newTask(2, { text: 'Bad putzen', every: 7 }, '2026-11-03');
  complete(u, 'Rik', '2026-11-12');
  assert.equal(u.due, '2026-11-19');
});

test('AT 3 Fester Tag: Dienstag bleibt Dienstag, egal ob Montag oder Mittwoch abgehakt', () => {
  const mk = () => newTask(1, { text: 'Müll', every: 7, fix: true, due: '2026-11-17' }, '2026-11-10'); // ein Dienstag
  assert.equal(complete(mk(), 'Rik', '2026-11-16').due, '2026-11-24');
  assert.equal(complete(mk(), 'Rik', '2026-11-17').due, '2026-11-24');
  assert.equal(complete(mk(), 'Rik', '2026-11-18').due, '2026-11-24');
});

test('AT 3 Fester Tag stapelt sich nie: nach drei Wochen liegt nur ein Termin vor uns', () => {
  const t = newTask(1, { text: 'Müll', every: 7, fix: true, due: '2026-11-03' }, '2026-11-01');
  complete(t, 'Beide', '2026-11-25');
  assert.equal(t.due, '2026-12-01');
});

test('AT 3 Monatlich am 31.: 28.02., danach wieder 31.03., auch im Schaltjahr', () => {
  const t = newTask(1, { text: 'Miete', every: 'm', fix: true, due: '2026-01-31' }, '2026-01-10');
  assert.equal(t.dom, 31);
  complete(t, 'Rik', '2026-01-31'); assert.equal(t.due, '2026-02-28');
  complete(t, 'Rik', '2026-02-28'); assert.equal(t.due, '2026-03-31');
  assert.equal(addMonth('2028-01-31', 31), '2028-02-29');
  assert.equal(addMonth('2026-12-15'), '2027-01-15');
});

test('Erster Termin fuer festen Tag: heute zaehlt mit', () => {
  assert.equal(firstWeekday(2, '2026-11-17'), '2026-11-17');
  assert.equal(firstWeekday(2, '2026-11-18'), '2026-11-24');
  assert.equal(firstWeekday(0, '2026-11-17'), '2026-11-22');
  assert.equal(firstMonthday(31, '2026-02-10'), '2026-02-28');
  assert.equal(firstMonthday(1, '2026-12-02'), '2027-01-01');
  assert.equal(firstMonthday(31, '2026-02-28'), '2026-02-28');
});

test('Zeitumstellung verschiebt kein Datum', () => {
  assert.equal(addDays('2026-03-28', 1), '2026-03-29');
  assert.equal(addDays('2026-10-24', 1), '2026-10-25');
  assert.equal(nextDue({ every: 7, due: '2026-10-20' }, '2026-10-20'), '2026-10-27');
});

test('AT 4 Kein falsches Rot: 28 Tage, 5 drueber ohne Hinweis, 15 drueber "länger offen"', () => {
  const t = newTask(1, { text: 'Fenster', every: 28, due: '2026-11-01' }, '2026-11-01');
  assert.equal(statusText(t, at('2026-11-06')), '');
  assert.equal(statusText(t, at('2026-11-15')), '', 'genau der halbe Abstand ist noch ruhig');
  assert.equal(statusText(t, at('2026-11-16')), 'länger offen');
  assert.equal(isMissed(t, at('2026-12-30')), false);
});

test('Nur eine verpasste Uhrzeit ist rot', () => {
  const t = newTask(1, { text: 'Paket', due: '2026-11-22', time: '14:00' }, '2026-11-22');
  assert.equal(isMissed(t, at('2026-11-22', '13:59')), false);
  assert.equal(statusText(t, at('2026-11-22', '13:59')), 'bis 14:00 Uhr');
  assert.equal(isMissed(t, at('2026-11-22', '14:00')), true);
  assert.equal(statusText(t, at('2026-11-22', '14:00')), 'war bis 14:00 Uhr');
  const u = newTask(2, { text: 'Brief', due: '2026-11-16' }, '2026-11-16'); // Montag
  assert.equal(isMissed(u, at('2026-11-19')), false);
  assert.equal(statusText(u, at('2026-11-17')), 'seit gestern');
  assert.equal(statusText(u, at('2026-11-19')), 'seit Montag');
  complete(t, 'Rik', '2026-11-22');
  assert.equal(isMissed(t, at('2026-11-23')), false);
});

test('AT 5 Zaehler: fuenf faellig, drei erledigt, auch wiederkehrende, auch nach dem Neuladen', () => {
  const now = at('2026-11-22');
  let l = [
    newTask(1, { text: 'A', every: 7 }, now.date), newTask(2, { text: 'B', every: 7, fix: true }, now.date),
    newTask(3, { text: 'C', due: now.date }, now.date), newTask(4, { text: 'D', every: 4 }, now.date), newTask(5, { text: 'E', due: '2026-11-20' }, now.date),
    newTask(6, { text: 'Katzen', every: 1 }, now.date)
  ];
  assert.equal(planLists(l, now).open, 5);
  [0, 1, 2, 5].forEach((i) => complete(l[i], 'Rik', now.date));
  l = copy(l);
  const p = planLists(l, now);
  assert.equal(p.open, 2);
  assert.equal(p.done.length, 3, 'taegliche zaehlen nicht mit');
});

test('AT 6 Rueckgaengig stellt die alte Faelligkeit wieder her, auch verschoben', () => {
  const t = newTask(1, { text: 'Bad', every: 7 }, '2026-11-01');
  const before = copy(t);
  complete(t, 'Rik', '2026-11-04');
  undo(t);
  assert.deepEqual(t, before);
  const f = newTask(2, { text: 'Müll', every: 7, fix: true, due: '2026-11-17' }, '2026-11-10');
  postpone(f, '2026-11-17');
  const moved = copy(f);
  complete(f, 'Rik', '2026-11-18');
  undo(f);
  assert.deepEqual(f, moved);
  const o = newTask(3, { text: 'Paket', due: '2026-11-01' }, '2026-11-01');
  const once = copy(o);
  complete(o, 'Rik', '2026-11-02'); undo(o);
  assert.deepEqual(o, once);
});

test('AT 6 Ohne Auswahl gilt Beide, Person laesst sich nachtraeglich setzen', () => {
  const t = newTask(1, { text: 'X', every: 7 }, '2026-11-01');
  complete(t, undefined, '2026-11-01');
  assert.equal(doneBy(t), 'Beide');
  setDoneBy(t, 'Melina');
  assert.equal(t.log[0].by, 'Melina');
  setDoneBy(t, 'Jemand');
  assert.equal(doneBy(t), 'Beide');
  const o = newTask(2, { text: 'Y' }, '2026-11-01');
  complete(o, 'Rik', '2026-11-01');
  assert.equal(o.doneBy, 'Rik');
});

test('AT 6 Eben Abgehaktes bleibt kurz an seiner Stelle und steht nirgends doppelt', () => {
  const now = at('2026-11-22');
  const l = [newTask(1, { text: 'A', every: 7, due: '2026-11-20' }, now.date), newTask(2, { text: 'B', every: 7, due: '2026-11-21' }, now.date), newTask(3, { text: 'C', every: 7, due: '2026-11-25' }, now.date)];
  complete(l[0], 'Beide', now.date);
  complete(l[2], 'Beide', now.date); // vorgezogen
  const p = planLists(l, now, new Set(['1', '3']));
  assert.deepEqual(ids(p.today), [1, 2]);
  assert.deepEqual(ids(p.next), [3]);
  const q = planLists(l, now);
  assert.deepEqual(ids(q.today), [2]);
  assert.deepEqual(ids(q.next), [], 'heute Erledigtes steht erst morgen wieder unter Als Nächstes');
});

test('AT 7 Morgen und Auslassen aendern nur das Datum, nie den Verlauf', () => {
  const t = newTask(1, { text: 'Bad', every: 7, due: '2026-11-20' }, '2026-11-20');
  complete(t, 'Rik', '2026-11-20');
  const log = copy(t.log);
  postpone(t, '2026-11-27'); assert.equal(t.due, '2026-11-28');
  skip(t, '2026-11-28'); assert.equal(t.due, '2026-12-05');
  assert.deepEqual(t.log, log);
  postpone(t, '2026-11-28'); assert.equal(t.due, '2026-12-06', 'noch nicht dran: einen Tag spaeter');
});

test('AT 7 Muell auf Mittwoch verschoben und dort erledigt: naechstes Mal wieder Dienstag', () => {
  const t = newTask(1, { text: 'Müll', every: 7, fix: true, due: '2026-11-17' }, '2026-11-10');
  postpone(t, '2026-11-17');
  assert.equal(t.due, '2026-11-17');
  assert.equal(dayFor(t), '2026-11-18');
  assert.equal(isDue(t, '2026-11-17'), false);
  assert.equal(isDue(t, '2026-11-18'), true);
  complete(t, 'Rik', '2026-11-18');
  assert.equal(t.due, '2026-11-24');
  assert.equal(t.moved, undefined);
  postpone(t, '2026-11-24'); skip(t, '2026-11-25');
  assert.equal(dayFor(t), '2026-12-01');
});

test('AT 1 Jede Aufgabe steht in genau einer Liste', () => {
  const now = at('2026-11-22');
  const l = [
    newTask(1, { text: 'gestern', every: 7, due: '2026-11-21' }, now.date), newTask(2, { text: 'morgen', every: 7, due: '2026-11-23' }, now.date),
    newTask(3, { text: 'irgendwann' }, now.date), newTask(4, { text: 'täglich', every: 1 }, now.date), newTask(5, { text: 'heute', due: now.date, time: '18:00' }, now.date),
    { id: 6, text: 'alt', who: 'Beide', done: false, today: true }, { id: 7, text: 'fertig', done: true }, { id: 8, text: 'Notiz', note: true, due: now.date }
  ];
  const p = planLists(l, now);
  assert.deepEqual(ids(p.today), [5, 1, 6], 'mit Uhrzeit zuerst, dann am laengsten offen');
  assert.deepEqual(ids(p.next), [2]);
  assert.deepEqual(ids(p.someday), [3]);
  assert.deepEqual(ids(p.daily), [4]);
});

test('AT 11 Alter Zustand aus 3.12 laeuft ohne Umwandlung', () => {
  const old = [
    { id: 1, text: 'Bad putzen', who: 'Rik', done: true },
    { id: 2, text: 'Notiz', who: 'Beide', done: false, note: true },
    { id: 3, text: 'Post', who: 'Melina', done: false, today: true },
    { id: 4, text: 'Staub', who: 'Beide', done: false, every: 7, due: '2026-11-20', log: [{ at: '2026-11-13', by: 'Rik', prev: '2026-11-12' }] },
    { id: 5, text: 'Kleinkram', who: 'Beide', done: false }
  ];
  const store = createStore({ initial: { tasks: old }, persist: () => {}, clock: createClock(() => 1000), gen: () => 5 });
  assert.deepEqual(store.data.tasks, old);
  const p = planLists(store.data.tasks, at('2026-11-22'));
  assert.deepEqual(ids(p.today).sort(), [3, 4]);
  assert.deepEqual(ids(p.someday), [5]);
  assert.deepEqual(old.map(kindOf), ['once', 'once', 'once', 'gap', 'once']);
  const t = copy(old[3]); complete(t, 'Rik', '2026-11-22'); undo(t); assert.deepEqual(t, old[3]);
  const e = copy(old[2]); complete(e, 'Rik', '2026-11-22');
  assert.equal(doneToday(e, '2026-11-22'), true);
  assert.deepEqual(ids(planLists([e], at('2026-11-22'), new Set(['3'])).today), [3]);
  assert.deepEqual(ids(planLists([e], at('2026-11-23')).today), []);
});

test('Ein Datum in der Zukunft wirkt auch beim alten Heute-Eintrag', () => {
  const t = { id: 1, text: 'Post', who: 'Beide', done: false, today: true, due: '2026-12-15' };
  assert.equal(isDue(t, '2026-11-22'), false);
  assert.equal(isDue(t, '2026-12-15'), true);
});

test('AT 11 Neue Felder ueberstehen den Sync', () => {
  const t = newTask(1, { text: 'Miete', every: 'm', fix: true, due: '2026-11-30', time: '09:00', remind: 15 }, '2026-11-22');
  postpone(t, '2026-11-30');
  const n = normalizeEntry('tasks', copy(t), () => 0);
  assert.equal(n.fix, true); assert.equal(n.dom, 30); assert.equal(n.moved, '2026-12-01'); assert.equal(n.remind, 15);
  const c = normalizeEntry('cats', { id: 'leave-ofen', done: true, doneAt: 1234567890123 }, () => 0);
  assert.equal(c.doneAt, 1234567890123);
});

test('Verlauf: neueste oben, hoechstens 20, weit unter der Servergrenze', () => {
  const t = newTask(1, { text: 'x'.repeat(60), every: 7, fix: true }, '2026-01-01');
  for (let i = 0; i < 50; i++) { postpone(t, t.due); complete(t, 'Melina', t.moved); }
  assert.equal(t.log.length, LOG_MAX);
  assert.ok(t.log[0].at > t.log[1].at);
  assert.ok(new TextEncoder().encode(JSON.stringify(t)).length < 3000);
});

test('Plan aendern: Art wechseln raeumt alte Felder weg', () => {
  const t = newTask(1, { text: 'Müll', every: 7, fix: true, due: '2026-11-17' }, '2026-11-10');
  postpone(t, '2026-11-17');
  applyPlan(t, { every: 5, fix: false }, '2026-11-18');
  assert.equal(kindOf(t), 'gap'); assert.equal(t.fix, undefined);
  applyPlan(t, { every: '', due: '' }, '2026-11-18');
  assert.equal(isRecurring(t), false); assert.equal(t.due, undefined); assert.equal(t.moved, undefined);
  const d = { id: 2, text: 'Alt', who: 'Rik', done: true, doneAt: '2026-11-01', doneBy: 'Rik' };
  applyPlan(d, { every: 7 }, '2026-11-22');
  assert.equal(d.done, false); assert.equal(d.doneAt, undefined); assert.equal(d.who, 'Rik');
});

test('Dialog schickt nur Geaendertes: Erledigung vom anderen Geraet bleibt', () => {
  const t = newTask(1, { text: 'Bad', every: 7, due: '2026-11-20' }, '2026-11-20');
  complete(t, 'Melina', '2026-11-22');
  applyPlan(t, { text: 'Bad putzen' }, '2026-11-22');
  assert.equal(t.due, '2026-11-29'); assert.equal(t.log.length, 1);
});

test('Ungueltige Eingaben werden verworfen, Uhrzeit ohne Datum heisst heute', () => {
  const t = newTask(1, { text: '  ', every: 0, due: '2026-13-40', time: '25:00' }, '2026-11-22');
  assert.equal(isRecurring(t), false); assert.equal(t.due, undefined); assert.equal(t.time, undefined);
  assert.equal(newTask(2, { text: 'x'.repeat(80) }, '2026-11-22').text.length, 60);
  const u = newTask(3, { text: 'Anruf', time: '18:00', remind: 15 }, '2026-11-22');
  assert.equal(u.due, '2026-11-22'); assert.equal(u.remind, 15);
  assert.equal(newTask(4, { text: 'X', due: '2026-11-22', remind: 5 }, '2026-11-22').remind, undefined);
});

test('Rhythmus in Worten', () => {
  const r = (x) => rhythm(newTask(1, { text: 'x', ...x }, '2026-11-17'));
  assert.equal(r({}), 'Irgendwann'); assert.equal(r({ due: '2026-11-17' }), 'Einmal'); assert.equal(r({ every: 1 }), 'Jeden Tag');
  assert.equal(r({ every: 7 }), 'Alle 7 Tage'); assert.equal(r({ every: 7, fix: true }), 'Jeden Dienstag');
  assert.equal(r({ every: 'm', fix: true, due: '2026-12-01' }), 'Jeden Monat am 1.');
  assert.equal(r({ every: 14, fix: true }), 'Alle 2 Wochen am Dienstag');
});

test('Erinnerung: 5 Minuten vorher bis 60 Minuten danach, folgt dem verschobenen Tag', () => {
  const t = newTask(7, { text: 'Paket', due: '2026-11-22', time: '14:00', remind: 5 }, '2026-11-22');
  assert.equal(reminderKey(t, at('2026-11-22', '13:54')), null);
  assert.equal(reminderKey(t, at('2026-11-22', '13:55')), '7|2026-11-22|14:00');
  assert.equal(reminderText(t, at('2026-11-22', '13:55')), 'In 5 Minuten: Paket');
  assert.equal(reminderText(t, at('2026-11-22', '14:00')), 'Jetzt: Paket');
  assert.equal(reminderKey(t, at('2026-11-22', '15:00')), null);
  complete(t, 'Beide', '2026-11-22');
  assert.equal(reminderKey(t, at('2026-11-22', '13:58')), null);
  const f = newTask(8, { text: 'Müll', every: 7, fix: true, due: '2026-11-17', time: '08:00', remind: 0 }, '2026-11-10');
  postpone(f, '2026-11-17');
  assert.equal(reminderKey(f, at('2026-11-17', '08:00')), null);
  assert.equal(reminderKey(f, at('2026-11-18', '08:00')), '8|2026-11-18|08:00');
});

test('Erledigt-Liste: neueste zuerst, ohne Notizen und Wiederkehrende', () => {
  assert.deepEqual(ids(doneOnce([
    { id: 1, text: 'A', done: true, doneAt: '2026-11-01' }, { id: 2, text: 'B', done: true, doneAt: '2026-11-20' },
    { id: 3, text: 'C', done: false, every: 7, due: '2026-11-01' }, { id: 4, text: 'N', done: true, note: true }
  ])), [2, 1]);
});

test('Auslassen bei kuenftigen Aufgaben zaehlt ab ihrem Tag, Erledigen weiter ab heute', () => {
  const t = { id: 1, text: 'x', every: 28, due: '2027-01-24' };
  assert.equal(skip(copy(t), '2027-01-04').due, '2027-02-21');
  assert.equal(complete(copy(t), 'Rik', '2027-01-04').due, '2027-02-01');
  assert.equal(skip({ id: 1, text: 'x', every: 3, due: '2027-01-02' }, '2027-01-04').due, '2027-01-07');
});
test('Fester Tag vergessen: am naechsten Dienstag wieder normal dran und mit Erinnerung', () => {
  const t = { id: 1, text: 'Müll', every: 7, fix: true, due: '2027-01-05', time: '20:00', remind: 0 };
  const before = copy(t);
  assert.equal(statusText(t, at('2027-01-08')), 'seit Dienstag');
  assert.equal(statusText(t, at('2027-01-12')), 'um 20:00 Uhr');
  assert.ok(reminderKey(t, at('2027-01-12', '20:01')));
  assert.deepEqual(t, before, 'nur gelesen');
  assert.equal(complete(t, 'Rik', '2027-01-12').due, '2027-01-19');
});
test('Geraet mit 3.12 hakt eine verschobene feste Aufgabe ab: moved gilt danach nicht mehr', () => {
  assert.equal(isDue({ id: 1, text: 'x', every: 7, fix: true, due: '2027-01-13', moved: '2027-01-06' }, '2027-01-07'), false);
});
test('AT 8 Beim Gehen: 61 Minuten nach dem letzten Haken leer, alte Haken ohne Zeit zaehlen nicht', () => {
  const min = 60000; const t0 = 1e12;
  let l = [{ id: 'leave-ofen', done: true }, { id: 'rec-5', done: true }];
  assert.equal(leaveChecked(l, t0).size, 0, 'Haken aus 3.12');
  LEAVE_ITEMS.forEach(([id], i) => { l = toggleLeave(l, id, t0 + i * min); });
  const last = t0 + (LEAVE_ITEMS.length - 1) * min;
  assert.equal(leaveReady(copy(l), last + 59 * min), true);
  assert.equal(leaveChecked(copy(l), last + 61 * min).size, 0);
  l = toggleLeave(l, 'licht', last + 61 * min);
  assert.deepEqual([...leaveChecked(l, last + 61 * min)], ['licht'], 'neuer Haken holt alte nicht zurueck');
  l = toggleLeave(l, 'licht', last + 62 * min);
  assert.equal(leaveChecked(l, last + 62 * min).size, 0);
  assert.equal(l.find((c) => c.id === 'rec-5').done, true);
});

let ok = 0;
for (const [name, fn] of tests) {
  try { fn(); ok++; } catch (e) { console.error('FEHLER: ' + name + '\n  ' + e.message); }
}
console.log(ok + '/' + tests.length + ' Tests bestanden');
if (ok !== tests.length) process.exit(1);
