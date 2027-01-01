// Aufgaben-Logik: Arten, Faelligkeit, Verschieben, Verlauf, Erinnerung. Rein, ohne DOM, unter Node testbar.
// Datum immer als 'JJJJ-MM-TT' (Berliner Kalendertag), Uhrzeit als 'HH:MM', jetzt als {date, minutes}.
//
// Seit 4.0 gibt es eine Liste mit drei Arten (kindOf):
//   once   Einmal, ohne every. Ohne due steht sie unter "Irgendwann".
//   gap    Alle paar Tage: zaehlt ab dem Tag der Erledigung.
//   fix    Fester Tag (fix: true): bleibt auf dem Raster, egal wann abgehakt wird.
//   daily  Jeden Tag (every 1): kompakte Reihe in Heute, zaehlt nicht bei offen und erledigt.
//
// Felder in der Liste tasks (alle optional, aeltere Eintraege bleiben ohne Umwandlung gueltig):
//   every  Zahl der Tage oder 'm' (monatlich). Gesetzt = wiederkehrend.
//   due    naechste Faelligkeit
//   fix    fester Tag, dom  Tag im Monat dazu (31 wird am Monatsende gekappt, danach wieder 31)
//   moved  einmalig verschoben auf. Das Raster due bleibt dabei stehen.
//   today  alter "Heute zu tun"-Eintrag. Ohne due heisst das: heute dran.
//   time   optionale Uhrzeit, remind  Minuten vorher (0 = zur Uhrzeit), nur mit time
//   log    Verlauf [{at, by, prev, moved?}], neueste zuerst, hoechstens LOG_MAX. prev und moved fuer Rueckgaengig
//   doneAt, doneBy  wann und von wem eine einmalige Aufgabe erledigt wurde

export const WHO = ['Rik', 'Melina', 'Beide'];
export const LOG_MAX = 20;
export const REMIND_OPTIONS = [[null, 'Keine Erinnerung'], [0, 'Zur Uhrzeit'], [5, '5 Minuten vorher'], [15, '15 Minuten vorher'], [30, '30 Minuten vorher'], [60, '1 Stunde vorher']];
// Erinnerung bleibt so lange "aktiv", wie lange nach der Uhrzeit ein Banner noch Sinn ergibt
export const REMIND_WINDOW_MIN = 60;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isDate = (v) => typeof v === 'string' && DATE_RE.test(v) && !Number.isNaN(Date.parse(v + 'T12:00:00Z'));
export const isTime = (v) => typeof v === 'string' && TIME_RE.test(v);

export function validEvery(v) {
  if (v === 'm') return 'm';
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 365 ? n : null;
}
export const isRecurring = (t) => !!t && validEvery(t.every) !== null;
const validRemind = (v) => (v === null || v === undefined || v === '' ? null : (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 1440 ? Number(v) : null));
const validDom = (v) => (Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 31 ? Number(v) : null);
export function kindOf(t) {
  const e = validEvery(t.every);
  if (e === null) return 'once';
  if (e === 1) return 'daily';
  return t.fix ? 'fix' : 'gap';
}
export const isDaily = (t) => kindOf(t) === 'daily';

// ---- Datum ---------------------------------------------------------------------------------------
const dayNum = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
const fromNum = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
export const addDays = (iso, n) => fromNum(dayNum(iso) + n);
export const dayDiff = (from, to) => dayNum(to) - dayNum(from);
export const weekday = (iso) => new Date(iso + 'T12:00:00Z').getUTCDay(); // 0 = Sonntag
const dayOf = (iso) => Number(iso.slice(8));
// Monat dazu. dom ist der gewuenschte Tag, am Monatsende gekappt (31.01. -> 28.02. -> 31.03.)
export function addMonth(iso, dom) {
  const [y, m, d] = iso.split('-').map(Number);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return ny + '-' + String(nm).padStart(2, '0') + '-' + String(Math.min(dom || d, last)).padStart(2, '0');
}
const toMin = (hm) => +hm.slice(0, 2) * 60 + +hm.slice(3, 5);

// Naechster Termin ab heute (heute zaehlt mit) fuer einen Wochentag oder einen Tag im Monat
export function firstWeekday(wd, today) {
  return addDays(today, (wd - weekday(today) + 7) % 7);
}
export function firstMonthday(dom, today) {
  const [y, m] = today.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const d = today.slice(0, 8) + String(Math.min(dom, last)).padStart(2, '0');
  return d >= today ? d : addMonth(d, dom);
}

// ---- Faelligkeit -----------------------------------------------------------------------------------
// Tag, an dem die Aufgabe dran ist: verschoben geht vor Raster. null = ohne Datum.
// Verschoben liegt immer nach dem Raster. Sonst hat ein Geraet mit 3.12 inzwischen abgehakt und moved stehen lassen.
export const dayFor = (t) => (isDate(t.moved) && !(isDate(t.due) && t.moved <= t.due) ? t.moved : isDate(t.due) ? t.due : null);
// Wie dayFor, aber feste Tage und Taegliches ruecken beim Lesen weiter: dienstags vergessen, naechsten Dienstag wieder normal dran
export function curDay(t, today) {
  const d = dayFor(t);
  const k = kindOf(t);
  if (!d || d >= today || (k !== 'fix' && k !== 'daily')) return d;
  const e = validEvery(t.every);
  let r = isDate(t.due) ? t.due : d;
  const dom = validDom(t.dom) || dayOf(r);
  for (;;) { const n = e === 'm' ? addMonth(r, dom) : addDays(r, e); if (n > today) break; r = n; }
  return r > d ? r : d;
}

// Naechstes Mal, wenn die Aufgabe an diesem Tag erledigt oder ausgelassen wird
export function nextDue(t, today) {
  const e = validEvery(t.every);
  if (e === null) return null;
  if (kindOf(t) !== 'fix') return e === 'm' ? addMonth(today) : addDays(today, e);
  let d = isDate(t.due) ? t.due : today;
  const dom = validDom(t.dom) || dayOf(d);
  do { d = e === 'm' ? addMonth(d, dom) : addDays(d, e); } while (d <= today);
  return d;
}

// Offen und heute (oder schon laenger) dran
export function isDue(t, today) {
  if (t.note || (!isRecurring(t) && t.done)) return false;
  const d = dayFor(t);
  return d ? d <= today : !!t.today;
}
export function doneToday(t, today) {
  if (!isRecurring(t)) return !!t.done && t.doneAt === today;
  return !!(Array.isArray(t.log) && t.log[0] && t.log[0].at === today) && !isDue(t, today);
}
export const doneBy = (t) => (isRecurring(t) ? (t.log && t.log[0] ? t.log[0].by : null) : t.doneBy) || 'Beide';
// Tag, an dem eine eben erledigte Aufgabe dran war (damit ihre Zeile kurz an der alten Stelle bleibt)
export function dayBefore(t) {
  if (!isRecurring(t)) return dayFor(t);
  const l = Array.isArray(t.log) ? t.log[0] : null;
  return l ? (isDate(l.moved) ? l.moved : isDate(l.prev) ? l.prev : null) : dayFor(t);
}

// ---- Aenderungen (arbeiten auf der Kopie, die write() hereinreicht) -------------------------------
export function newTask(id, input, today) {
  const t = { id, text: String(input.text || '').trim().slice(0, 60), who: 'Beide', done: false };
  applyPlan(t, input, today);
  return t;
}

// Plan setzen oder aendern. Nur Felder, die in input vorkommen (nicht undefined), werden angefasst.
// So ueberschreibt ein Dialog keine Aenderung, die inzwischen von einem anderen Geraet kam.
// Leeres Datum: wiederkehrend = heute, einmalig = Irgendwann. Uhrzeit ohne Datum: Datum = heute.
export function applyPlan(t, input, today) {
  if (input.text !== undefined) { const s = String(input.text).trim().slice(0, 60); if (s) t.text = s; }
  if (input.every !== undefined) { const e = validEvery(input.every); if (e !== null) t.every = e; else delete t.every; }
  if (input.fix !== undefined) { if (input.fix) t.fix = true; else delete t.fix; }
  if (input.dom !== undefined) { const d = validDom(input.dom); if (d !== null) t.dom = d; else delete t.dom; }
  if (input.who !== undefined && WHO.includes(input.who)) t.who = input.who;
  const rec = isRecurring(t);
  if (input.due !== undefined) {
    if (isDate(input.due)) t.due = input.due; else if (rec) t.due = today; else delete t.due;
    delete t.moved;
    delete t.today;
  }
  if (input.time !== undefined) { if (isTime(input.time)) t.time = input.time; else delete t.time; }
  if (input.remind !== undefined) { const r = validRemind(input.remind); if (r !== null) t.remind = r; else delete t.remind; }
  if (rec && !isDate(t.due)) t.due = today;
  if (isTime(t.time) && !isDate(t.due)) t.due = today;
  if (!isDate(t.due)) delete t.time;
  if (!isTime(t.time)) delete t.remind;
  if (kindOf(t) !== 'fix') { delete t.fix; delete t.dom; }
  if (t.every !== 'm') delete t.dom; else if (t.fix && !validDom(t.dom)) t.dom = dayOf(t.due);
  if (rec) { t.done = false; delete t.doneAt; delete t.doneBy; delete t.today; } else delete t.moved;
  return t;
}

// Ein Tipp: erledigt. Wiederkehrend kommt in den Verlauf und springt zum naechsten Mal.
export function complete(t, by, today) {
  const who = WHO.includes(by) ? by : 'Beide';
  if (!isRecurring(t)) { t.done = true; t.doneAt = today; t.doneBy = who; return t; }
  const log = Array.isArray(t.log) ? t.log.filter((x) => x && isDate(x.at)) : [];
  const entry = { at: today, by: who, prev: isDate(t.due) ? t.due : null };
  if (isDate(t.moved)) entry.moved = t.moved;
  log.unshift(entry);
  t.log = log.slice(0, LOG_MAX);
  t.done = false;
  t.due = nextDue(t, today);
  delete t.moved;
  return t;
}
// Zum naechsten Mal springen, ohne Eintrag im Verlauf. Kommt sie erst noch, zaehlt der Abstand ab diesem Tag.
export function skip(t, today) {
  if (!isRecurring(t)) return t;
  const d = dayFor(t);
  t.due = nextDue(t, kindOf(t) === 'gap' && d && d > today ? d : today);
  delete t.moved;
  return t;
}
// Auf morgen (oder einen Tag spaeter, wenn sie erst noch kommt). Feste Tage nur einmalig, ihr Raster bleibt.
export function postpone(t, today) {
  const cur = dayFor(t);
  const d = addDays(cur && cur > today ? cur : today, 1);
  if (kindOf(t) === 'fix') t.moved = d;
  else { t.due = d; delete t.moved; }
  delete t.today;
  return t;
}
export function undo(t) {
  if (!isRecurring(t)) { t.done = false; delete t.doneAt; delete t.doneBy; return t; }
  if (!Array.isArray(t.log) || !t.log.length) return t;
  const last = t.log.shift();
  if (isDate(last.prev)) t.due = last.prev;
  if (isDate(last.moved)) t.moved = last.moved; else delete t.moved;
  if (!t.log.length) delete t.log;
  return t;
}
export function setDoneBy(t, by) {
  const who = WHO.includes(by) ? by : 'Beide';
  if (!isRecurring(t)) { if (t.done) t.doneBy = who; } else if (Array.isArray(t.log) && t.log[0]) t.log[0].by = who;
  return t;
}

// ---- Anzeige ------------------------------------------------------------------------------------
export const DAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
// "Di 5.", in einem anderen Monat als heute "Di 5.2."
export function shortDate(iso, today) {
  return DAYS[weekday(iso)].slice(0, 2) + ' ' + dayOf(iso) + '.' + (today && iso.slice(0, 7) === today.slice(0, 7) ? '' : Number(iso.slice(5, 7)) + '.');
}
export function rhythm(t) {
  const k = kindOf(t);
  if (k === 'once') return dayFor(t) || t.today ? 'Einmal' : 'Irgendwann';
  if (k === 'daily') return 'Jeden Tag';
  const e = validEvery(t.every);
  const due = isDate(t.due) ? t.due : null;
  if (k === 'fix') {
    if (e === 'm') return 'Jeden Monat am ' + (validDom(t.dom) || (due ? dayOf(due) : 1)) + '.';
    if (e === 7 && due) return 'Jeden ' + DAYS[weekday(due)];
    return e % 7 === 0 && due ? 'Alle ' + e / 7 + ' Wochen am ' + DAYS[weekday(due)] : 'Alle ' + e + ' Tage, fester Tag';
  }
  return e === 'm' ? 'Jeden Monat, ab Erledigung' : 'Alle ' + e + ' Tage';
}

// Nur eine verpasste Uhrzeit ist rot, und nur bei einmaligen Aufgaben
export function isMissed(t, now) {
  if (isRecurring(t) || t.done || !isTime(t.time)) return false;
  const d = dayFor(t);
  return !!d && (d < now.date || (d === now.date && now.minutes >= toMin(t.time)));
}
// Kurzer Hinweis: leer heisst "einfach heute dran"
export function statusText(t, now) {
  const d = curDay(t, now.date);
  if (!d) return '';
  const late = dayDiff(d, now.date);
  const at = isTime(t.time) ? t.time + ' Uhr' : '';
  if (late < 0) return late === -1 ? 'morgen' : late > -7 ? DAYS[weekday(d)] : shortDate(d, now.date);
  if (late === 0 && at) return (isRecurring(t) ? 'um ' : isMissed(t, now) ? 'war bis ' : 'bis ') + at;
  if (late === 0) return '';
  if (kindOf(t) === 'gap') return late > Math.max(2, (t.every === 'm' ? 30 : t.every) / 2) ? 'länger offen' : '';
  return late === 1 ? 'seit gestern' : late < 7 ? 'seit ' + DAYS[weekday(d)] : 'seit ' + shortDate(d, now.date);
}

// Alles, was Heute und Haushalt zeigen. fresh = Menge von IDs, die gerade erst abgehakt wurden:
// ihre Zeile bleibt noch kurz an der alten Stelle (fuer Person und Rueckgaengig).
// Jede Aufgabe steht in genau einer der Listen today, next, someday, daily (oder ist erledigt).
export function planLists(tasks, now, fresh = new Set()) {
  const T = now.date;
  const all = tasks.filter((t) => !t.note);
  const real = all.filter((t) => !isDaily(t));
  const isFresh = (t) => fresh.has(String(t.id)) && doneToday(t, T);
  const key = (t) => (isFresh(t) ? dayBefore(t) : dayFor(t)) || T;
  const byDay = (a, b) => key(a).localeCompare(key(b)) || String(a.time || '99').localeCompare(String(b.time || '99'));
  const was = (t) => dayBefore(t);
  const today = real.filter((t) => isDue(t, T) || (isFresh(t) && (was(t) ? was(t) <= T : !!t.today)));
  const rest = real.filter((t) => !isDue(t, T) && (isFresh(t) || (!(t.done && !isRecurring(t)) && !doneToday(t, T))));
  return {
    today: today.sort((a, b) => (isTime(b.time) ? 1 : 0) - (isTime(a.time) ? 1 : 0) || byDay(a, b)),
    next: rest.filter((t) => key(t) > T && (isFresh(t) ? was(t) : dayFor(t))).sort(byDay),
    someday: rest.filter((t) => !(isFresh(t) ? was(t) : dayFor(t)) && !t.today),
    daily: all.filter(isDaily),
    open: real.filter((t) => isDue(t, T)).length,
    done: real.filter((t) => doneToday(t, T))
  };
}

// Erledigte einmalige Aufgaben, neueste zuerst
export function doneOnce(list) {
  return list.filter((t) => !t.note && !isRecurring(t) && t.done)
    .map((t, i) => ({ t, i }))
    .sort((a, b) => String(b.t.doneAt || '').localeCompare(String(a.t.doneAt || '')) || b.i - a.i)
    .map((x) => x.t);
}

// ---- Erinnerung ---------------------------------------------------------------------------------
// Liefert einen Schluessel, wenn die Erinnerung jetzt angezeigt werden soll, sonst null.
// Faellig ab (Uhrzeit minus Vorlauf) bis REMIND_WINDOW_MIN nach der Uhrzeit. Erledigtes erinnert nie.
export function reminderKey(t, now) {
  if (t.note || (!isRecurring(t) && t.done)) return null;
  const d = curDay(t, now.date);
  if (!d || !isTime(t.time)) return null;
  const r = validRemind(t.remind);
  if (r === null) return null;
  const at = dayNum(d) * 1440 + toMin(t.time);
  const cur = dayNum(now.date) * 1440 + now.minutes;
  if (cur < at - r || cur >= at + REMIND_WINDOW_MIN) return null;
  return String(t.id) + '|' + d + '|' + t.time;
}
export function reminderText(t, now) {
  const at = dayNum(curDay(t, now.date)) * 1440 + toMin(t.time);
  const left = at - (dayNum(now.date) * 1440 + now.minutes);
  if (left > 0) return 'In ' + left + (left === 1 ? ' Minute' : ' Minuten') + ': ' + t.text;
  return 'Jetzt: ' + t.text;
}
