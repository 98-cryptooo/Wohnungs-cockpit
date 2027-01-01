// Einstieg: verdrahtet Zustand, Anzeige, Uhr, Licht, Wake Lock und Service Worker.
import './js/household.js'; // zuerst: entfernt #join aus der Adresse, bevor irgendetwas anderes laeuft
import { subscribe, ui, DEMO, data, write, syncActive, nowDate } from './js/state.js';
import { keepFocus } from './js/util.js';
import { initDevice } from './js/device.js';
import { currentLight } from './js/info.js';
import { initSheet, renderOverlay, hideOverlay, closeOverlay, dismissOverlay, isEditing } from './js/sheet.js';
import { initTasks, openNew, setFreshListener } from './js/tasksui.js';
import { initToday, renderToday } from './js/today.js';
import { initViews, renderView, TABS } from './js/views.js';
import { view, go } from './js/nav.js';
import { initMeals } from './js/mealsui.js';
import { initRecipes } from './js/recipesui.js';
import { renderCook, initCook, updateTimerView, isCookOpen, closeCook } from './js/cook.js';
import { isNight, renderNight, peek } from './js/night.js';
import { initConfirm, isConfirmOpen } from './js/confirm.js';
import { initWakeLock } from './js/wake.js';
import { initStandby, standbyTick } from './js/standby.js';
import { initSetup, boot, syncSoon } from './js/setup.js';
import { settings } from './js/settings.js';
import { startLive, refreshLive } from './js/live.js';
import { initReminders, checkReminders } from './js/reminders.js';
import { isStaleMeal } from './js/meals.js';
import { berlinNow } from './js/calendar.js';

const $ = (id) => document.getElementById(id);

function applyLight(now) {
  const { theme, sky } = currentLight(now);
  const root = document.documentElement;
  if (root.dataset.theme !== theme) {
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#0c1524' : '#e3e9ee';
  }
  document.querySelectorAll('.sky').forEach((s) => s.classList.toggle('on', s.dataset.sky === sky));
}

function draw() {
  const now = nowDate();
  const night = isNight(now);
  $('night').hidden = !night;
  $('day').hidden = night;
  applyLight(now);
  if (night) {
    hideOverlay();
    $('cook').hidden = true;
    renderNight(now);
    return;
  }
  keepFocus(() => {
    renderToday(now);
    renderView(now);
    // Hintergrund nicht bedienbar, solange etwas davor liegt
    const front = isCookOpen() || !$('setup').hidden || !$('settings').hidden;
    if (!isConfirmOpen()) $('day').inert = front || !!ui.open;
    renderOverlay(now);
    renderCook();
  });
}

// Waehrend ein Finger liegt, wird nicht neu gezeichnet: sonst ginge der Tipp auf einen ausgetauschten Knopf verloren.
// Gezeichnet wird nach dem Klick. Kommt keiner (gezogen, abgebrochen, Menue), gibt spaetestens die Zeit wieder frei.
let pressed = null; // {x, y} solange gedrueckt
let waiting = false;
let free = null;
function render() { if (pressed) waiting = true; else draw(); }
function release() { clearTimeout(free); pressed = null; if (waiting) { waiting = false; draw(); } }
function releaseIn(ms) { clearTimeout(free); free = setTimeout(release, ms); }
const on = (ev, fn) => document.addEventListener(ev, fn, { capture: true, passive: true });
on('pointerdown', (e) => { if (e.button !== 0) return; pressed = { x: e.clientX, y: e.clientY }; releaseIn(3000); });
on('pointerup', (e) => { if (pressed) releaseIn(Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 10 ? 0 : 300); });
on('pointercancel', () => { if (pressed) releaseIn(0); });
on('click', () => { pressed = null; releaseIn(0); });
window.addEventListener('blur', release);

let lastMinute = -1;
let lastNight = null;
function onTick(force) {
  const now = nowDate();
  const night = isNight(now);
  if (ui.timers.length && !night) updateTimerView();
  standbyTick(night || isCookOpen() || isEditing() || isConfirmOpen() || !$('setup').hidden || !$('settings').hidden, () => { closeOverlay(); go('start'); });
  const key = now.getHours() * 60 + now.getMinutes();
  if (!force && key === lastMinute && night === lastNight) return;
  lastMinute = key;
  lastNight = night;
  render();
  checkReminders(now);
  purge();
}

// Notizen gibt es seit 3.1 nicht mehr. Auf Wunsch endgueltig loeschen (Loeschmarken, damit sie ueberall verschwinden).
// Nur wenn der Sync laeuft, sonst blieben die Loeschmarken auf dem Geraet und der Server behielte die Notizen.
function purge() {
  if (DEMO || !syncActive()) return;
  if (data.tasks.some((x) => x.note)) write('tasks', (l) => l.filter((x) => !x.note));
  // Essensplan: Tage, die mehr als 30 Tage vorbei sind, aufraeumen (sonst waechst die Liste um rund 700 Eintraege im Jahr)
  const today = berlinNow(nowDate()).date;
  if (data.cats.some((c) => isStaleMeal(c, today))) write('cats', (l) => l.filter((c) => !isStaleMeal(c, today)));
}

subscribe((topic) => {
  if (topic === 'tasks') { purge(); checkReminders(nowDate()); }
  render();
});
settings.subscribe(render);

document.addEventListener('keydown', (e) => {
  if (isConfirmOpen()) return;
  if (e.key === 'Escape') {
    if (ui.open) dismissOverlay();
    else if (isCookOpen()) closeCook();
    return;
  }
  // Mac: N legt an, 1 bis 5 wechselt den Bereich
  if (e.metaKey || e.ctrlKey || e.altKey || $('day').inert || $('day').hidden) return;
  if (e.target.closest && e.target.closest('input, textarea, select')) return;
  if (e.key === 'n' || e.key === 'N') { e.preventDefault(); create(); }
  const t = TABS[Number(e.key) - 1];
  if (t) go(t[0]);
});
const create = () => openNew(view() === 'shop' ? 'shop' : 'home');

initDevice(render);
initSheet();
initTasks();
setFreshListener(render);
initToday();
initViews(create);
initMeals();
initRecipes();
initCook();
initConfirm();
initSetup();
initStandby();
initReminders();
$('night').addEventListener('click', () => { peek(); onTick(true); });
onTick(true);
setTimeout(() => $('stage').classList.remove('first'), 100);
setInterval(() => onTick(false), 1000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { onTick(true); syncSoon(); refreshLive(); } });
initWakeLock();
boot();
if (!DEMO) startLive(); // im Demo-Modus nie ein Abruf fuer Wetter oder Arbeitsweg

if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  // Neue Version aktiv: einmal neu laden, aber nie mitten im Kochen oder beim Eintippen.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    const tryReload = () => {
      if (isCookOpen() || isEditing() || !$('settings').hidden || !$('setup').hidden) { setTimeout(tryReload, 30000); return; }
      reloaded = true;
      location.reload();
    };
    tryReload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      const check = () => { reg.update().catch(() => { /* offline: egal */ }); };
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
      setInterval(check, 6 * 60 * 60 * 1000);
    }).catch(() => { /* ohne Service Worker laeuft die App weiter, nur nicht offline */ });
  });
}
