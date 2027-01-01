// Tests fuer den Arbeitsweg (AT 9). Nur fiktive Orte, kein echter Abruf. node tests/commute.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { berlinMs, journeysUrl, sanitizeJourneys, commuteRow, commuteRows, shouldPollCommute, createCommute, isReady } from '../app/js/commute.js';
import { validateSettings } from '../app/js/settings.js';
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const HOME = { stopId: '111', stopName: 'Beispielstr.', walkMinutes: 5 };
const WHO = { toId: '222', toName: 'Ziel', arrive: '09:00', days: [1, 2, 3, 4, 5] };
const DAY = '2026-11-17'; // Dienstag
const ms = (hm, d = DAY) => berlinMs(d, hm);
const iso = (hm) => new Date(ms(hm)).toISOString();
// Verbindung: geplant ab/an, Verspaetung ab/an in Minuten
const way = (dep, arr, { late = 0, cancelled = false } = {}) => ({ legs: [
  { plannedDeparture: iso(dep), departure: cancelled ? null : new Date(ms(dep) + late * 60000).toISOString(), plannedArrival: iso('08:10'), arrival: iso('08:10'), ...(cancelled ? { cancelled: true } : {}) },
  { plannedDeparture: iso('08:15'), departure: iso('08:15'), plannedArrival: iso(arr), arrival: new Date(ms(arr) + late * 60000).toISOString() }
] });
const list = (...j) => sanitizeJourneys({ journeys: j });
const row = (l, hm, stand = '', who = WHO, d = DAY) => commuteRow(HOME, who, l, ms(hm, d), stand);
const response = (status, body) => ({ ok: status < 300, status, json: async () => body });

test('Berliner Zeit mit Sommerzeit', () => {
  assert.equal(new Date(berlinMs('2026-11-17', '09:00')).toISOString(), '2026-11-17T08:00:00.000Z');
  assert.equal(new Date(berlinMs('2026-07-01', '09:00')).toISOString(), '2026-07-01T07:00:00.000Z');
  assert.equal(new Date(berlinMs('2026-03-29', '09:00')).toISOString(), '2026-03-29T07:00:00.000Z');
});
test('Spaeteste puenktliche Verbindung, Losgehen minus Fussweg', () => {
  const r = row(list(way('07:30', '08:31'), way('07:50', '08:51'), way('08:05', '09:04')), '07:20');
  assert.equal(r.go, '7:45'); assert.equal(r.text, 'losgehen, an 8:51'); assert.equal(r.late, false);
});
test('Sichtbar von 90 Minuten vor dem Losgehen bis zum Losgehen', () => {
  const l = list(way('07:50', '08:51'));
  assert.equal(row(l, '06:14'), null); assert.ok(row(l, '06:15')); assert.ok(row(l, '07:44')); assert.equal(row(l, '07:45'), null);
});
test('Nur an Arbeitstagen, ohne Einstellung nichts', () => {
  const l = list(way('07:50', '08:51'));
  assert.equal(row(l, '07:20', '', { ...WHO, days: [1, 3] }), null);
  assert.equal(row(l, '07:20', '', WHO, '2026-11-21'), null, 'Samstag');
  const none = validateSettings(null);
  assert.equal(isReady(none.transit, none.commute.rik), false);
  assert.deepEqual(commuteRows(none, ms('07:20'), { rik: { data: l, stamp: ms('07:20'), failures: 0 } }), []);
});
test('Verspaetung ab 3 Minuten, Losgehzeit rutscht mit', () => {
  const a = row(list(way('07:50', '08:51', { late: 2 })), '07:20'); assert.equal(a.late, false); assert.equal(a.go, '7:47');
  const b = row(list(way('07:50', '08:51', { late: 5 })), '07:20'); assert.equal(b.late, true); assert.equal(b.go, '7:50'); assert.equal(b.text, '5 Min später, an 8:56');
});
test('Ausfall: frueher los, Hinweis bleibt. Faellt alles aus, steht das da', () => {
  const a = row(list(way('07:30', '08:31'), way('07:50', '08:51', { cancelled: true })), '07:10');
  assert.equal(a.go, '7:25'); assert.equal(a.text, '7:45 fällt aus, an 8:31'); assert.equal(a.late, true);
  const b = row(list(way('07:50', '08:51', { cancelled: true })), '07:10'); assert.equal(b.text, 'fällt aus'); assert.equal(b.go, '7:45');
});
test('Ausfall kurz vor knapp: Ersatz ist schon weg, die Meldung bleibt und es wird weiter abgefragt', () => {
  const l = list(way('07:20', '08:21'), way('07:50', '08:51', { cancelled: true }));
  const r = row(l, '07:20'); assert.equal(r.text, 'fällt aus'); assert.equal(r.go, '7:45'); assert.equal(r.late, true);
  assert.equal(shouldPollCommute(HOME, WHO, ms('07:20'), l), true);
  assert.equal(row(l, '07:45'), null, 'nach der Losgehzeit ist Schluss');
  // Ohne Ausfall bleibt die Zeile nach dem Losgehen weg
  assert.equal(row(list(way('07:20', '08:21'), way('07:50', '08:51')), '07:46'), null);
});
test('Ohne Netz steht "Stand 07:10" dabei, alte Daten von gestern erscheinen nie', () => {
  const cfg = validateSettings({ transit: HOME, commute: { rik: WHO } });
  const l = list(way('07:50', '08:51'));
  const r = commuteRows(cfg, ms('07:20'), { rik: { data: l, stamp: ms('07:10'), failures: 2 } });
  assert.equal(r[0].text, 'losgehen, an 8:51, Stand 07:10'); assert.equal(r[0].name, 'Rik');
  assert.equal(row(l, '07:20', '', WHO, '2026-11-18'), null);
});
test('Kaputte Antworten', () => {
  assert.equal(sanitizeJourneys(null), null); assert.equal(sanitizeJourneys({}), null);
  assert.deepEqual(sanitizeJourneys({ journeys: [null, {}, { legs: [] }, { legs: [{ departure: 'nie' }] }] }), []);
  assert.equal(row(null, '07:20'), null); assert.equal(row([], '07:20'), null);
});
test('Abgefragt wird nur im Zeitfenster am Arbeitstag', () => {
  const p = (hm, l, d) => shouldPollCommute(HOME, WHO, ms(hm, d), l);
  assert.equal(p('04:59'), false); assert.equal(p('05:00'), true); assert.equal(p('09:00'), false); assert.equal(p('07:00', null, '2026-11-21'), false);
  const l = list(way('07:50', '08:51'));
  assert.equal(p('06:00', l), false, 'schon bekannt, noch weit weg'); assert.equal(p('06:11', l), true); assert.equal(p('07:50', l), false, 'schon los');
});
test('Abruf: Start, Ziel, Ankunft, keine Kopfzeilen', async () => {
  let seen;
  const c = createCommute({ home: HOME, who: WHO, mayPoll: () => true, fetchImpl: async (url, init) => { seen = { url, init }; return response(200, { journeys: [way('07:50', '08:51')] }); }, storage: { load: () => null, save() {} }, nowFn: () => ms('07:20'), repeat: () => 1, stopRepeat() {} });
  c.start(); await c.refresh();
  const u = new URL(seen.url);
  assert.equal(u.origin + u.pathname, 'https://v6.bvg.transport.rest/journeys');
  assert.equal(u.searchParams.get('from'), '111'); assert.equal(u.searchParams.get('to'), '222'); assert.equal(u.searchParams.get('arrival'), '2026-11-17T08:00:00.000Z');
  assert.equal(seen.init.headers, undefined); assert.equal(c.getState().data.length, 1);
  assert.equal(journeysUrl(HOME, WHO, ms('07:20')), seen.url);
});
test('Nachts und im Hintergrund kein Abruf, Demo nie', async () => {
  let calls = 0;
  const c = createCommute({ home: HOME, who: WHO, mayPoll: () => false, fetchImpl: async () => { calls++; return response(200, { journeys: [] }); }, storage: { load: () => null, save() {} }, nowFn: () => ms('07:20'), repeat: () => 1, stopRepeat() {} });
  c.start(); await c.refreshIfDue();
  assert.equal(calls, 0);
  assert.ok(/if \(!DEMO\) startLive\(\)/.test(readFileSync(new URL('../app/app.js', import.meta.url), 'utf8')));
});
test('Konfiguration im Repo ist neutral', async () => {
  const { TRANSIT } = await import('../app/js/config.js');
  assert.deepEqual(TRANSIT, { stopName: '', stopId: '', walkMinutes: 5 });
});
let passed = 0;
for (const [name, fn] of tests) { try { await fn(); passed++; } catch (e) { console.log('FAIL ' + name + '\n' + e.stack); process.exitCode = 1; } }
console.log(passed + '/' + tests.length + ' Tests bestanden');
