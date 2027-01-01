// Tests fuer die Orts-Einstellungen (Validierung, Rundung, Speicher), die Suche und die Steuerung von Wetter und Bus.
//   node tests/settings.test.mjs
// Nur fiktive Orte, kein echter Netzwerkaufruf (Fake-fetch).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateSettings, createSettings, round2, clampWalk, weatherCacheKey, commuteCacheKey } from '../app/js/settings.js';
import { parsePlaces, parseStops, placeSearchUrl, stopSearchUrl, searchPlaces, searchStops, searchErrorText } from '../app/js/places.js';
import { createLive } from '../app/js/liveCore.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const memStorage = (initial) => { const m = { v: initial === undefined ? null : JSON.stringify(initial), clears: 0 }; return { m, load: () => (m.v ? JSON.parse(m.v) : null), save: (x) => { m.v = JSON.stringify(x); return true; }, clear: () => { m.v = null; m.clears++; } }; };
const response = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test('Validierung: Koordinaten werden auf 2 Nachkommastellen gerundet', () => {
  const s = validateSettings({ weather: { name: 'Beispielstadt', latitude: 10.12345, longitude: '20.9876' } });
  assert.deepEqual(s.weather, { name: 'Beispielstadt', latitude: 10.12, longitude: 20.99 });
  assert.equal(round2(-0.004), 0);
});

test('Validierung: ungueltiger Ort faellt weg', () => {
  assert.equal(validateSettings({ weather: { latitude: 'x', longitude: 1 } }).weather, null);
  assert.equal(validateSettings({ weather: { latitude: 95, longitude: 1 } }).weather, null);
  assert.equal(validateSettings({ weather: { latitude: null, longitude: null } }).weather, null);
  assert.equal(validateSettings({ weather: { latitude: 1 } }).weather, null);
});

test('Validierung: stopId nur Ziffern, Namen gekuerzt', () => {
  assert.equal(validateSettings({ transit: { stopId: '12ab' } }).transit.stopId, '');
  assert.equal(validateSettings({ transit: { stopId: '../x' } }).transit.stopId, '');
  const t = validateSettings({ transit: { stopId: ' 123456 ', stopName: 'N'.repeat(200) } }).transit;
  assert.equal(t.stopId, '123456');
  assert.equal(t.stopName.length, 80);
});

test('Validierung: Arbeitsweg und Licht', () => {
  const s = validateSettings({ look: 'dark', commute: { rik: { toId: ' 42 ', toName: 'Z'.repeat(100), arrive: '09:00', days: [5, 1, 9, 'x', 0] }, melina: { toId: 'x', toName: 'weg', arrive: '25:00', days: 'kaputt' }, fremd: {} } });
  assert.equal(s.look, 'dark');
  assert.equal(s.commute.rik.toId, '42'); assert.equal(s.commute.rik.toName.length, 80); assert.equal(s.commute.rik.arrive, '09:00');
  assert.deepEqual(s.commute.rik.days, [1, 5, 0]);
  assert.deepEqual(s.commute.melina, { toId: '', toName: '', arrive: '', days: [1, 2, 3, 4, 5] });
  assert.deepEqual(Object.keys(s.commute), ['rik', 'melina']);
  assert.equal(validateSettings({ look: 'bunt' }).look, 'auto');
});

test('Validierung: Fussweg 1 bis 30', () => {
  assert.equal(clampWalk(0), 1);
  assert.equal(clampWalk(99), 30);
  assert.equal(clampWalk(7.4), 7);
  assert.equal(clampWalk('x'), 5);
  assert.equal(validateSettings({ transit: { walkMinutes: -3 } }).transit.walkMinutes, 1);
  assert.equal(validateSettings({}).transit.walkMinutes, 5);
});

test('Kaputter oder fremder Speicher ergibt neutrale Voreinstellung', () => {
  for (const bad of [null, 'text', 42, [], { weather: 'x', transit: 5 }]) {
    const s = validateSettings(bad);
    assert.equal(s.weather, null);
    assert.equal(s.transit.stopId, '');
    assert.equal(s.commute.rik.arrive, '');
    assert.equal(s.look, 'auto');
  }
});

test('Speichern, Neustart, Aenderungsmeldung, Loeschen', () => {
  const st = memStorage();
  const a = createSettings(st);
  let calls = 0;
  a.subscribe(() => { calls++; });
  a.setWeather({ name: 'Beispielstadt', latitude: 10.1234, longitude: 20.5678 });
  a.setTransit({ stopId: '123456', stopName: 'Beispielstr.', walkMinutes: 8 });
  a.setCommute('rik', { toId: '9', toName: 'Ziel', arrive: '09:00' }); a.setLook('light');
  assert.equal(calls, 4);
  assert.equal(JSON.parse(st.m.v).weather.latitude, 10.12, 'gerundet gespeichert');
  const b = createSettings(st); // Neustart
  assert.equal(b.get().transit.stopName, 'Beispielstr.');
  assert.equal(b.get().transit.walkMinutes, 8);
  assert.equal(b.get().commute.rik.toId, '9');
  assert.equal(b.get().look, 'light');
  assert.equal(b.get().weather.name, 'Beispielstadt', 'andere Angaben bleiben');
  b.clear();
  assert.equal(b.get().weather, null);
  assert.equal(st.m.v, null);
});

test('Einstellungen gehoeren nicht zum Haushalt und bleiben beim Trennen erhalten', () => {
  const hh = readFileSync(new URL('../app/js/household.js', import.meta.url), 'utf8');
  assert.ok(!/cfg/.test(hh.slice(hh.indexOf('export function clearCreds'), hh.indexOf('export function isSkipped'))), 'clearCreds laesst wohnungs-cockpit.cfg in Ruhe');
  const set = readFileSync(new URL('../app/js/settings.js', import.meta.url), 'utf8');
  assert.ok(set.includes("'wohnungs-cockpit.cfg'"));
});

test('Suche: Adressen und Auswertung', async () => {
  const u = new URL(placeSearchUrl('Beispiel stadt'));
  assert.equal(u.origin + u.pathname, 'https://geocoding-api.open-meteo.com/v1/search');
  assert.equal(u.searchParams.get('name'), 'Beispiel stadt');
  assert.equal(u.searchParams.get('count'), '5');
  assert.equal(u.searchParams.get('language'), 'de');
  assert.equal(u.searchParams.get('format'), 'json');
  const s = new URL(stopSearchUrl('Beispiel'));
  assert.equal(s.origin + s.pathname, 'https://v6.bvg.transport.rest/locations');
  assert.equal(s.searchParams.get('results'), '6');
  assert.equal(s.searchParams.get('stops'), 'true');
  assert.equal(s.searchParams.get('addresses'), 'false');
  assert.equal(s.searchParams.get('poi'), 'false');
  const places = parsePlaces({ results: [{ name: 'Beispielstadt', admin1: 'Land', country: 'Staat', latitude: 10.1, longitude: 20.2 }, { name: 'ohne Lage' }, null] });
  assert.equal(places.length, 1);
  assert.equal(places[0].label, 'Beispielstadt, Land, Staat');
  const stops = parseStops([{ type: 'stop', id: '123456', name: 'Beispielstr.' }, { type: 'location', id: '9', name: 'Adresse' }, { type: 'stop', id: 'x<y', name: 'bad' }]);
  assert.deepEqual(stops, [{ id: '123456', name: 'Beispielstr.' }]);
  assert.equal((await searchPlaces('x', async () => response(200, { results: [{ name: 'A', latitude: 1, longitude: 2 }] }))).length, 1);
  assert.equal((await searchStops('x', async () => response(200, [{ type: 'stop', id: '1', name: 'S' }]))).length, 1);
  await assert.rejects(searchStops('x', async () => { throw new TypeError('network'); }), (e) => e.kind === 'offline');
  assert.equal(searchErrorText('offline'), 'Keine Verbindung zum Netz.');
});

// ---- Steuerung ----------------------------------------------------------------------------
const MORNING = Date.parse('2026-11-17T06:30:00Z'); // Di 7:30 Berlin
const WAY = { transit: { stopId: '111', stopName: 'Beispielstr.', walkMinutes: 5 }, commute: { rik: { toId: '222', toName: 'Ziel', arrive: '09:00', days: [1, 2, 3, 4, 5] } } };
function liveSetup(initial, nowMs = MORNING) {
  const settings = createSettings(memStorage(initial));
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(String(url));
    if (url.includes('open-meteo')) return response(200, { current: { temperature_2m: 5, apparent_temperature: 3, weather_code: 3 }, daily: { time: [], weather_code: [], temperature_2m_max: [] } });
    return response(200, { journeys: [] });
  };
  const live = createLive({ settings, fetchImpl, storageFor: () => ({ load: () => null, save() {} }), notify() {}, isVisible: () => true, isNight: () => false, timers: { repeat: () => 1, stopRepeat() {}, nowFn: () => nowMs } });
  return { settings, urls, live };
}
const settle = () => new Promise((r) => setTimeout(r, 20));
const ways = (urls) => urls.filter((u) => u.includes('/journeys'));

test('Kaltstart ohne Konfiguration macht keinen Abruf', async () => {
  const { live, urls } = liveSetup();
  live.start(); await settle();
  assert.deepEqual(urls, []);
  assert.deepEqual(live.active(), { weather: false, commute: [] });
  live.stop();
});

test('Mit Konfiguration: Wetter sofort, Arbeitsweg nur morgens', async () => {
  const cfg = { weather: { name: 'Beispielstadt', latitude: 10.1234, longitude: 20.5678 }, ...WAY };
  const a = liveSetup(cfg);
  a.live.start(); await settle();
  assert.ok(a.urls.some((u) => u.includes('latitude=10.12') && u.includes('longitude=20.57')));
  assert.equal(ways(a.urls).length, 1);
  assert.deepEqual(a.live.active(), { weather: true, commute: ['rik'] });
  a.live.stop();
  const b = liveSetup(cfg, Date.parse('2026-11-17T12:00:00Z'));
  b.live.start(); await settle(); b.live.refresh(); await settle();
  assert.equal(ways(b.urls).length, 0, 'mittags kein Abruf, auch nicht beim Zurueckkehren');
  b.live.stop();
});

test('Aenderung loest sofort einen Neuabruf aus, Loeschen stoppt alles', async () => {
  const { live, urls, settings } = liveSetup(WAY);
  live.start(); await settle();
  settings.setWeather({ name: 'Beispielstadt', latitude: 10.12, longitude: 20.34 }); await settle();
  assert.equal(urls.filter((u) => u.includes('open-meteo')).length, 1);
  assert.equal(ways(urls).length, 1, 'Wetterort aendert den Arbeitsweg nicht');
  settings.setCommute('rik', { arrive: '10:00' }); await settle();
  assert.equal(ways(urls).length, 2);
  settings.setLook('dark'); await settle();
  assert.equal(urls.length, 3);
  for (const walkMinutes of [6, 7, 8]) { settings.setTransit({ walkMinutes }); await settle(); }
  assert.equal(urls.length, 3, 'Fussweg rechnet nur neu, ohne Abruf');
  settings.clear(); await settle();
  assert.deepEqual(live.active(), { weather: false, commute: [] });
});

test('Cache-Schluessel folgen Ort und Strecke', () => {
  const k = (h, t, a) => commuteCacheKey({ stopId: h }, { toId: t, arrive: a });
  assert.equal(new Set([k('1', '2', '09:00'), k('2', '2', '09:00'), k('1', '3', '09:00'), k('1', '2', '09:30')]).size, 4);
  assert.ok(weatherCacheKey({ latitude: 10.12, longitude: 20.34 }).endsWith('10.12_20.34'));
});

let passed = 0;
for (const [name, fn] of tests) {
  try { await fn(); passed++; console.log('ok   ' + name); } catch (e) { console.log('FAIL ' + name + '\n' + e.stack); process.exitCode = 1; }
}
console.log(passed + '/' + tests.length + ' Tests bestanden');
