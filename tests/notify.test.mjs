// Tests fuer die Texte und Pruefungen der Edge Function notify (fiktive Eintraege).
//   node tests/notify.test.mjs
import assert from 'node:assert/strict';
import { buildMessage, listText, mealDay, validSubscription } from '../supabase/functions/notify/message.js';
import { b64uToBytes, pushSupport } from '../app/js/notify.js';

let passed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const P256 = 'B' + 'A'.repeat(86);
const AUTH = 'x'.repeat(22);

test('listText: eins, zwei, drei, viele', () => {
  assert.equal(listText(['Milch']), 'Milch');
  assert.equal(listText(['Milch', 'Brot']), 'Milch und Brot');
  assert.equal(listText(['Milch', 'Brot', 'Eier']), 'Milch, Brot und Eier');
  assert.equal(listText(['a', 'b', 'c', 'd', 'e']), 'a, b und 3 weitere');
});

test('Einkauf mit Menge, Titel nach Absender', () => {
  const m = buildMessage('melina', [{ l: 'shop', t: 'Milch', q: '2 l' }, { l: 'shop', t: 'Brot', q: '' }]);
  assert.deepEqual(m, { title: 'Neu von Melina', body: 'Einkauf: Milch (2 l) und Brot', tag: 'shop' });
  assert.equal(buildMessage('rik', [{ l: 'tasks', t: 'Bad putzen' }]).title, 'Neu von Rik');
  assert.equal(buildMessage('shared', [{ l: 'tasks', t: 'Bad putzen' }]).title, 'Neu im Cockpit');
});

test('Gemischt: mehrere Zeilen, Essensplan mit Rezeptname und Wochentag', () => {
  const m = buildMessage('melina', [
    { l: 'tasks', t: 'Paket abholen' }, { l: 'recipes', t: 'Linsensuppe' },
    { l: 'meal', id: 'meal-2027-01-08-abend', rid: 'r1' }, { l: 'meal', id: 'meal-2027-01-09-mittag', rid: 'weg' }
  ], { r1: 'Lasagne' });
  assert.equal(m.body, 'Aufgabe: Paket abholen\nRezept: Linsensuppe\nEssensplan: Lasagne am Freitag und Ein Gericht am Samstag Mittag');
  assert.equal(m.tag, 'mix');
});

test('Nichts Sinnvolles: keine Nachricht', () => {
  assert.equal(buildMessage('melina', []), null);
  assert.equal(buildMessage('melina', [{ l: 'shop', t: '   ' }]), null);
  assert.equal(buildMessage('melina', null), null);
});

test('Steuerzeichen und lange Namen werden bereinigt', () => {
  const m = buildMessage('melina', [{ l: 'shop', t: 'Kaese\n\u0007mit Loch' + 'x'.repeat(100) }]);
  assert.ok(!/[\u0000-\u001f]/.test(m.body.replace('\n', '')));
  assert.ok(m.body.length <= 'Einkauf: '.length + 60);
});

test('mealDay', () => {
  assert.equal(mealDay('meal-2027-01-04-abend'), 'Montag');
  assert.equal(mealDay('meal-2027-01-04-mittag'), 'Montag Mittag');
  assert.equal(mealDay('leave-x'), '');
});

test('validSubscription: nur echte Push-Dienste und gueltige Schluessel', () => {
  const ok = (endpoint) => validSubscription({ endpoint, keys: { p256dh: P256, auth: AUTH } });
  assert.ok(ok('https://web.push.apple.com/QAbc'));
  assert.ok(ok('https://fcm.googleapis.com/fcm/send/abc'));
  assert.ok(ok('https://updates.push.services.mozilla.com/wpush/v2/abc'));
  assert.equal(ok('https://evil.example/push'), null);
  assert.equal(ok('http://web.push.apple.com/x'), null);
  assert.equal(ok('https://push.apple.com.evil.example/x'), null);
  assert.equal(validSubscription({ endpoint: 'https://web.push.apple.com/x', keys: { p256dh: 'kurz', auth: AUTH } }), null);
  assert.equal(validSubscription({ endpoint: 'https://web.push.apple.com/x', keys: { p256dh: P256, auth: 'a b' } }), null);
  assert.equal(validSubscription(null), null);
});

test('b64uToBytes', () => {
  assert.deepEqual([...b64uToBytes('AQID_w')], [1, 2, 3, 255]);
});

test('pushSupport: iPhone im Browser braucht den Home-Bildschirm, als App geht es', () => {
  const ios = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', maxTouchPoints: 5 };
  const win = (standalone, push) => Object.assign({ matchMedia: () => ({ matches: standalone }) }, push ? { PushManager: 1, Notification: 1 } : {});
  assert.equal(pushSupport(ios, win(false, false)), 'install');
  assert.equal(pushSupport({ ...ios, serviceWorker: 1 }, win(true, true)), 'ok');
  assert.equal(pushSupport({ userAgent: 'Firefox', serviceWorker: 1 }, win(false, true)), 'ok');
  assert.equal(pushSupport({ userAgent: 'Alt' }, win(false, false)), 'none');
});

for (const [name, fn] of tests) {
  try { await fn(); passed++; console.log('ok   ' + name); } catch (e) { console.log('FAIL ' + name + '\n' + e.stack); process.exitCode = 1; }
}
console.log(passed + '/' + tests.length + ' Tests bestanden');
