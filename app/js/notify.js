// Benachrichtigungen aufs Handy (Web Push) und "Wer nutzt dieses Geraet?".
// Der Server (Edge Function notify) meldet neue Eintraege in Einkauf, Aufgaben, Rezepten und Essensplan
// an alle Geraete mit Abo, ausser an die Person, die den Eintrag gemacht hat.
// Haushaltscode, Schluessel und Abo-Adresse werden nie geloggt und nie angezeigt.
import { BASE_URL, buildHeaders } from './sync.js';
import { getCreds } from './household.js';

const ME_KEY = 'wohnungs-cockpit.me';
const WHO = ['rik', 'melina', 'shared'];
const TIMEOUT_MS = 15000;
const $ = (id) => document.getElementById(id);

// ---- Wer nutzt dieses Geraet (nur auf dem Geraet gespeichert) ----------------------------
export function getMe() {
  try { const v = localStorage.getItem(ME_KEY); return WHO.includes(v) ? v : 'shared'; } catch (e) { return 'shared'; }
}
function setMe(v) {
  if (!WHO.includes(v)) return;
  try { localStorage.setItem(ME_KEY, v); } catch (e) { /* ignorieren */ }
}

// 'ok' | 'install' (iPhone/iPad: erst zum Home-Bildschirm hinzufuegen) | 'none'
export function pushSupport(nav = navigator, win = window) {
  const standalone = (win.matchMedia && win.matchMedia('(display-mode: standalone)').matches) || nav.standalone === true;
  const ios = /iPhone|iPad|iPod/.test(nav.userAgent || '') || (/Macintosh/.test(nav.userAgent || '') && nav.maxTouchPoints > 1);
  if ('serviceWorker' in nav && 'PushManager' in win && 'Notification' in win) return ios && !standalone ? 'install' : 'ok';
  return ios && !standalone ? 'install' : 'none';
}

// Base64url -> Uint8Array (fuer den oeffentlichen VAPID-Schluessel)
export function b64uToBytes(s) {
  const b = String(s).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b + '='.repeat((4 - (b.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

class PushError extends Error { constructor(kind) { super(kind); this.kind = kind; } }

async function call(action, extra) {
  const creds = getCreds();
  if (!creds) throw new PushError('nocreds');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    let res;
    try {
      res = await fetch(BASE_URL + '/functions/v1/notify', {
        method: 'POST', headers: buildHeaders(creds.key), cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
        signal: ctl.signal, body: JSON.stringify({ action, code: creds.code, ...extra })
      });
    } catch (e) { throw new PushError('offline'); }
    let body = null;
    try { body = await res.json(); } catch (e) { /* leer */ }
    if (!res.ok) throw new PushError(res.status === 403 ? 'household' : res.status === 502 ? 'push' : 'server');
    return body || {};
  } finally { clearTimeout(timer); }
}

async function registration() {
  const ready = navigator.serviceWorker.ready;
  const t = new Promise((_, rej) => setTimeout(() => rej(new PushError('nosw')), 10000));
  return Promise.race([ready, t]);
}
async function currentSub() {
  if (pushSupport() !== 'ok') return null;
  try { return await (await registration()).pushManager.getSubscription(); } catch (e) { return null; }
}

async function enable() {
  // Die Rueckfrage des Systems muss direkt aus dem Antippen kommen, deshalb zuerst
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new PushError(perm === 'denied' ? 'denied' : 'dismissed');
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { key } = await call('key');
    if (!key) throw new PushError('server');
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(key) });
  }
  await call('subscribe', { who: getMe(), sub: sub.toJSON() });
  await call('test', { endpoint: sub.endpoint });
}

async function disable() {
  const sub = await currentSub();
  if (!sub) return;
  try { await call('unsubscribe', { endpoint: sub.endpoint }); } catch (e) { /* Server raeumt abgelaufene Abos selbst auf */ }
  try { await sub.unsubscribe(); } catch (e) { /* ignorieren */ }
}

// Beim Trennen vom Haushalt: Abo beenden, solange der Code noch bekannt ist.
export async function stopPush() { try { await disable(); } catch (e) { /* ignorieren */ } }

// Beim Start: vorhandenes Abo erneut melden (die Adresse kann sich aendern, der Server kann es entfernt haben)
export async function refreshPush() {
  if (!getCreds() || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const sub = await currentSub();
  if (sub) { try { await call('subscribe', { who: getMe(), sub: sub.toJSON() }); } catch (e) { /* naechstes Mal */ } }
}

function errorText(kind) {
  if (kind === 'denied') return 'Benachrichtigungen sind für das Cockpit gesperrt. In den Einstellungen des Handys unter Mitteilungen beim Cockpit erlauben und dann noch einmal tippen.';
  if (kind === 'dismissed') return 'Die Frage wurde nicht beantwortet. Bitte noch einmal tippen und "Erlauben" wählen.';
  if (kind === 'offline') return 'Keine Verbindung zum Netz. Bitte später noch einmal versuchen.';
  if (kind === 'nocreds' || kind === 'household') return 'Zuerst das Cockpit mit dem Haushalt verbinden.';
  if (kind === 'nosw') return 'Die App ist noch nicht fertig geladen. Bitte die App einmal schließen, neu öffnen und noch einmal tippen.';
  if (kind === 'push') return 'Eingeschaltet, aber die Probe kam nicht an. Bitte ausschalten und noch einmal einschalten.';
  return 'Das hat nicht geklappt. Bitte später noch einmal versuchen.';
}

// ---- Einstellungen ------------------------------------------------------------------------
let busy = false;
export async function renderNotifyUi() {
  const me = getMe();
  document.querySelectorAll('#push-me [data-me]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.me === me ? 'true' : 'false'));
  const support = pushSupport();
  const connected = !!getCreds();
  const sub = support === 'ok' ? await currentSub() : null;
  const on = !!sub && Notification.permission === 'granted';
  let text;
  if (!connected) text = 'Erst möglich, wenn das Cockpit mit dem Haushalt verbunden ist.';
  else if (support === 'install') text = 'Auf dem iPhone geht das nur in der App vom Home-Bildschirm: in Safari auf Teilen tippen, dann "Zum Home-Bildschirm", die App von dort öffnen und hier einschalten.';
  else if (support === 'none') text = 'Dieser Browser kann keine Benachrichtigungen empfangen.';
  else if (on) text = 'Eingeschaltet. Dieses Gerät meldet sich, wenn ' + (me === 'shared' ? 'jemand' : 'jemand anderes') + ' etwas einträgt.';
  else text = 'Ausgeschaltet.';
  $('push-state').textContent = text;
  const can = connected && support === 'ok';
  $('push-on').hidden = !can || on;
  $('push-test').hidden = !can || !on;
  $('push-off').hidden = !can || !on;
  ['push-on', 'push-test', 'push-off'].forEach((id) => { $(id).disabled = busy; });
}

async function run(fn, okText) {
  if (busy) return;
  busy = true;
  $('push-msg').textContent = 'Einen Moment ...';
  // fn() sofort starten: iOS zeigt die Erlaubnis-Frage nur direkt nach dem Antippen, ohne await davor
  const job = fn();
  renderNotifyUi();
  try { await job; $('push-msg').textContent = okText; } catch (e) { $('push-msg').textContent = errorText(e && e.kind); }
  busy = false;
  await renderNotifyUi();
}

export function initNotifyUi() {
  $('push-me').addEventListener('click', (e) => {
    const b = e.target.closest('[data-me]');
    if (!b) return;
    setMe(b.dataset.me);
    $('push-msg').textContent = '';
    renderNotifyUi();
    refreshPush(); // Abo unter dem neuen Namen melden
  });
  $('push-on').addEventListener('click', () => run(enable, 'Eingeschaltet. Gleich kommt eine Probe-Nachricht.'));
  $('push-test').addEventListener('click', () => run(async () => {
    const sub = await currentSub();
    if (!sub) throw new PushError('server');
    await call('test', { endpoint: sub.endpoint });
  }, 'Probe gesendet.'));
  $('push-off').addEventListener('click', () => run(disable, 'Ausgeschaltet.'));
}
