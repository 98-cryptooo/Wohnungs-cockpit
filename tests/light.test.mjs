// Tests fuer Sonnenstand und Licht (AT 10). Ohne Abhaengigkeiten: node tests/light.test.mjs
import assert from 'node:assert/strict';
import { sunTimes, lightFor } from '../app/js/light.js';
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const min = (hm) => +hm.slice(0, 2) * 60 + +hm.slice(3);
const near = (a, hm, tol = 4) => assert.ok(Math.abs(a - min(hm)) <= tol, Math.floor(a / 60) + ':' + (a % 60) + ' statt ' + hm);
const LOC = { latitude: 51.5, longitude: 10.5 }; // geografische Mitte Deutschlands
const at = (date, hm) => ({ date, minutes: min(hm) });

test('Sonnenzeiten stimmen auf wenige Minuten, Sommer und Winter', () => {
  const s = sunTimes('2026-06-21', LOC); near(s.rise, '05:03', 6); near(s.set, '21:38', 6);
  const w = sunTimes('2026-12-21', LOC); near(w.rise, '08:18', 6); near(w.set, '16:14', 6);
});
test('Wechsel genau bei Auf- und Untergang', () => {
  const { rise, set } = sunTimes('2026-11-17', LOC);
  const t = (m) => lightFor({ date: '2026-11-17', minutes: m }, LOC, 'auto');
  assert.deepEqual(t(rise - 61), { theme: 'dark', sky: 'night' });
  assert.deepEqual(t(rise - 1), { theme: 'dark', sky: 'dawn' });
  assert.deepEqual(t(rise), { theme: 'light', sky: 'day' });
  assert.deepEqual(t(set - 1), { theme: 'light', sky: 'gold' });
  assert.deepEqual(t(set), { theme: 'dark', sky: 'night' });
});
test('Ohne Wetterort 7 und 19 Uhr, auch bei Polarnacht', () => {
  for (const loc of [null, {}, { latitude: 80, longitude: 15 }]) {
    assert.equal(lightFor(at('2026-12-21', '06:59'), loc, 'auto').theme, 'dark');
    assert.equal(lightFor(at('2026-12-21', '07:00'), loc, 'auto').theme, 'light');
    assert.equal(lightFor(at('2026-12-21', '18:59'), loc, 'auto').theme, 'light');
    assert.equal(lightFor(at('2026-12-21', '19:00'), loc, 'auto').theme, 'dark');
  }
});
test('Festgelegt auf hell oder dunkel, Himmel passt zur Schrift', () => {
  for (let m = 0; m < 1440; m += 10) {
    const l = lightFor({ date: '2026-11-17', minutes: m }, LOC, 'light'); assert.equal(l.theme, 'light'); assert.ok(['day', 'gold'].includes(l.sky));
    const d = lightFor({ date: '2026-11-17', minutes: m }, LOC, 'dark'); assert.equal(d.theme, 'dark'); assert.ok(['night', 'dawn'].includes(d.sky));
  }
});
let ok = 0;
for (const [name, fn] of tests) { try { fn(); ok++; } catch (e) { console.error('FEHLER: ' + name + '\n  ' + e.message); } }
console.log(ok + '/' + tests.length + ' Tests bestanden');
if (ok !== tests.length) process.exit(1);
