// Geraete-Einstellungen: hell oder dunkel, Wetterort, Haltestelle, Fussweg, Arbeitsweg beider Personen.
// Nur auf dem Geraet (localStorage 'wohnungs-cockpit.cfg'), nie im Repo und nicht beim Haushaltscode.
// Bleiben beim Trennen vom Haushalt erhalten. Alles wird beim Lesen geprueft (der Speicher ist unvertraut).
import { TRANSIT } from './config.js';

export const SETTINGS_KEY = 'wohnungs-cockpit.cfg';
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

// Koordinaten nur grob: zwei Nachkommastellen (Raster etwa 1 km)
export const round2 = (n) => Math.round(Number(n) * 100) / 100 + 0; // + 0 vermeidet "-0"

export function clampWalk(v) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return TRANSIT.walkMinutes;
  return Math.min(30, Math.max(1, n));
}

const PERSONS = ['rik', 'melina'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const stopId = (v) => { const id = String(v == null ? '' : v).trim(); return /^\d{1,20}$/.test(id) ? id : ''; };
const noCommute = () => ({ toId: '', toName: '', arrive: '', days: [1, 2, 3, 4, 5] }); // 0 = Sonntag
export const LOOKS = ['auto', 'light', 'dark'];

// Beliebige Eingabe in eine gueltige Einstellung umwandeln. Nie ein Wurf.
export function validateSettings(raw) {
  const out = { look: 'auto', weather: null, transit: { stopId: '', stopName: '', walkMinutes: TRANSIT.walkMinutes }, commute: { rik: noCommute(), melina: noCommute() } };
  if (!isObj(raw)) return out;
  const w = raw.weather;
  if (isObj(w)) {
    const lat = Number(w.latitude);
    const lon = Number(w.longitude);
    if (w.latitude !== null && w.longitude !== null && w.latitude !== '' && w.longitude !== '' &&
        Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      out.weather = { name: cut(w.name, 80), latitude: round2(lat), longitude: round2(lon) };
    }
  }
  const t = raw.transit;
  if (isObj(t)) {
    out.transit.stopId = stopId(t.stopId);
    if (out.transit.stopId) out.transit.stopName = cut(t.stopName, 80);
    out.transit.walkMinutes = clampWalk(t.walkMinutes == null ? TRANSIT.walkMinutes : t.walkMinutes);
  }
  if (LOOKS.includes(raw.look)) out.look = raw.look;
  PERSONS.forEach((p) => {
    const c = isObj(raw.commute) ? raw.commute[p] : null;
    if (!isObj(c)) return;
    const o = out.commute[p];
    o.toId = stopId(c.toId);
    if (o.toId) o.toName = cut(c.toName, 80);
    if (TIME_RE.test(c.arrive)) o.arrive = c.arrive;
    if (Array.isArray(c.days)) o.days = [1, 2, 3, 4, 5, 6, 0].filter((d) => c.days.includes(d));
  });
  return out;
}

// Cache-Schluessel enthalten Ort bzw. Strecke, damit nach einer Aenderung keine alten Werte erscheinen.
export const weatherCacheKey = (loc) => 'wohnungs-cockpit.weather.' + loc.latitude + '_' + loc.longitude;
export const commuteCacheKey = (home, c) => 'wohnungs-cockpit.commute.' + [home.stopId, c.toId, c.arrive.replace(':', '')].join('_');

function browserStorage() {
  return {
    load() { try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null'); } catch (e) { return null; } },
    save(x) { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(x)); return true; } catch (e) { return false; } },
    clear() { try { localStorage.removeItem(SETTINGS_KEY); } catch (e) { /* ignorieren */ }
      // Alte Cache-Staende mit Ortsbezug ebenfalls entfernen
      try {
        const del = [];
        for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && (k.indexOf('wohnungs-cockpit.weather') === 0 || k.indexOf('wohnungs-cockpit.transit') === 0 || k.indexOf('wohnungs-cockpit.commute') === 0)) del.push(k); }
        del.forEach((k) => localStorage.removeItem(k));
      } catch (e) { /* ignorieren */ } }
  };
}

// storage: {load(), save(x), clear()}. Liefert {get, setLook, setWeather, setTransit, setCommute, clear, subscribe}.
export function createSettings(storage) {
  let cur = validateSettings(storage.load());
  const listeners = new Set();
  const notify = () => listeners.forEach((fn) => { try { fn(cur); } catch (e) { /* darf nichts blockieren */ } });
  const commit = (next) => { cur = validateSettings(next); storage.save(cur); notify(); };
  return {
    get: () => cur,
    setLook: (look) => commit(Object.assign({}, cur, { look })),
    setWeather: (loc) => commit(Object.assign({}, cur, { weather: loc })),
    setTransit: (patch) => commit(Object.assign({}, cur, { transit: Object.assign({}, cur.transit, patch) })),
    setCommute: (who, patch) => commit(Object.assign({}, cur, { commute: Object.assign({}, cur.commute, { [who]: Object.assign({}, cur.commute[who], patch) }) })),
    clear: () => { storage.clear(); cur = validateSettings(null); notify(); },
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }
  };
}

export const settings = createSettings(browserStorage());
