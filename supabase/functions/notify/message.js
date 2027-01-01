// Reine Hilfen der Edge Function notify (ohne Deno und Netz), damit sie unter Node getestet werden koennen.

const WHO = { rik: 'Rik', melina: 'Melina' };
const DAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// "Milch, Brot und 3 weitere"
export function listText(names) {
  const a = names.filter(Boolean);
  if (a.length <= 3) return a.length === 3 ? a[0] + ', ' + a[1] + ' und ' + a[2] : a.join(' und ');
  return a.slice(0, 2).join(', ') + ' und ' + (a.length - 2) + ' weitere';
}

// meal-2027-01-05-abend -> "Dienstag" bzw. "Dienstag Mittag"
export function mealDay(id) {
  const m = /^meal-(\d{4})-(\d{2})-(\d{2})-(mittag|abend)$/.exec(String(id || ''));
  if (!m) return '';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
  if (Number.isNaN(d.getTime())) return '';
  return DAYS[d.getUTCDay()] + (m[4] === 'mittag' ? ' Mittag' : '');
}

// sender: 'rik' | 'melina' | 'shared'. items: [{l:'shop'|'tasks'|'recipes'|'meal', t?, q?, id?, rid?}]
// names: {rezeptId: name}. Liefert {title, body, tag} oder null.
export function buildMessage(sender, items, names = {}) {
  if (!Array.isArray(items) || !items.length) return null;
  const title = WHO[sender] ? 'Neu von ' + WHO[sender] : 'Neu im Cockpit';
  const by = (l) => items.filter((x) => x && x.l === l);
  const lines = [];
  const shop = by('shop').map((x) => { const t = clean(x.t, 60); const q = clean(x.q, 20); return t && q ? t + ' (' + q + ')' : t; }).filter(Boolean);
  if (shop.length) lines.push('Einkauf: ' + listText(shop));
  const tasks = by('tasks').map((x) => clean(x.t, 60)).filter(Boolean);
  if (tasks.length) lines.push((tasks.length === 1 ? 'Aufgabe: ' : 'Aufgaben: ') + listText(tasks));
  const recipes = by('recipes').map((x) => clean(x.t, 60)).filter(Boolean);
  if (recipes.length) lines.push((recipes.length === 1 ? 'Rezept: ' : 'Rezepte: ') + listText(recipes));
  const meals = by('meal').map((x) => {
    const name = clean(names[x.rid], 60);
    const day = mealDay(x.id);
    if (!name && !day) return '';
    return (name || 'Ein Gericht') + (day ? ' am ' + day : '');
  }).filter(Boolean);
  if (meals.length) lines.push('Essensplan: ' + listText(meals));
  if (!lines.length) return null;
  const kinds = ['shop', 'tasks', 'recipes', 'meal'].filter((l) => by(l).length);
  return { title, body: lines.join('\n'), tag: kinds.length === 1 ? kinds[0] : 'mix' };
}

// Nur Adressen bekannter Push-Dienste (Apple, Google, Mozilla, Microsoft) annehmen.
const HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
const B64U = /^[A-Za-z0-9_-]+={0,2}$/;
export function validSubscription(s) {
  if (!s || typeof s !== 'object') return null;
  const endpoint = String(s.endpoint || '');
  if (endpoint.length > 1000) return null;
  let u;
  try { u = new URL(endpoint); } catch (e) { return null; }
  if (u.protocol !== 'https:' || !HOSTS.some((h) => h.test(u.hostname))) return null;
  const keys = s.keys && typeof s.keys === 'object' ? s.keys : {};
  const p256dh = String(keys.p256dh || '');
  const auth = String(keys.auth || '');
  if (!B64U.test(p256dh) || p256dh.length < 80 || p256dh.length > 100) return null;
  if (!B64U.test(auth) || auth.length < 16 || auth.length > 30) return null;
  return { endpoint, p256dh, auth };
}
