// Einstellungen auf dem Geraet: hell oder dunkel, Wetterort, Haltestelle, Fussweg, Arbeitsweg beider Personen.
// Alles aus Suchergebnissen und Einstellungen wird mit textContent angezeigt.
import { settings, clampWalk } from './settings.js';
import { PEOPLE } from './commute.js';
import { searchPlaces, searchStops, searchErrorText } from './places.js';
import { askConfirm } from './confirm.js';
import { el, button } from './util.js';

const $ = (id) => document.getElementById(id);
const DEBOUNCE_MS = 400;

function debounce(fn, ms) {
  let t = null;
  return (...a) => { if (t !== null) clearTimeout(t); t = setTimeout(() => { t = null; fn(...a); }, ms); };
}

// Suchfeld mit Ergebnisliste. Antworten, die nach einer neueren Eingabe ankommen, werden verworfen.
function wireSearch({ input, results, msg, search, labelOf, onPick }) {
  let seq = 0;
  const run = async () => {
    const text = input.value.trim();
    const mine = ++seq;
    results.replaceChildren();
    if (text.length < 2) { msg.textContent = ''; return; }
    msg.textContent = 'Suche läuft ...';
    try {
      const list = await search(text, (url, init) => fetch(url, init));
      if (mine !== seq) return;
      if (!list.length) { msg.textContent = 'Keine Treffer.'; return; }
      msg.textContent = '';
      results.replaceChildren(...list.map((item) => button('set-result', labelOf(item), () => {
        onPick(item);
        input.value = '';
        results.replaceChildren();
        msg.textContent = '';
        renderSettingsUi(false);
      })));
    } catch (e) {
      if (mine !== seq) return;
      msg.textContent = searchErrorText(e && e.kind);
    }
  };
  input.addEventListener('input', debounce(run, DEBOUNCE_MS));
}

// Je Person: Ziel (Suche), Ankunft und Arbeitstage. Einmal gebaut, danach nur die Werte aufgefrischt.
const WEEKDAYS = [[1, 'Mo'], [2, 'Di'], [3, 'Mi'], [4, 'Do'], [5, 'Fr'], [6, 'Sa'], [0, 'So']];
const ways = [];
function buildWay([id, name]) {
  const box = el('section', 'set-way');
  box.setAttribute('aria-label', 'Arbeitsweg ' + name);
  const current = el('p');
  const label = el('label', 'set-label', 'Arbeitsweg ' + name + ': Haltestelle am Ziel');
  const input = el('input', 'field');
  input.type = 'search';
  input.id = 'cfg-to-' + id;
  input.placeholder = 'Haltestelle suchen';
  input.maxLength = 60;
  input.autocomplete = 'off';
  input.spellcheck = false;
  label.htmlFor = input.id;
  const results = el('div', 'set-results');
  const msg = el('p', 'muted');
  msg.setAttribute('role', 'status');
  const clear = button('link', 'Ziel entfernen', () => { settings.setCommute(id, { toId: '', toName: '' }); renderSettingsUi(false); }, 'Ziel von ' + name + ' entfernen');
  const timeLabel = el('label', 'set-time');
  const time = el('input', 'field small');
  time.type = 'time';
  timeLabel.append(el('span', null, 'Ankommen um'), time);
  time.addEventListener('change', () => { settings.setCommute(id, { arrive: time.value }); renderSettingsUi(false); });
  const days = el('div', 'set-days');
  days.setAttribute('role', 'group');
  days.setAttribute('aria-label', 'Arbeitstage ' + name);
  WEEKDAYS.forEach(([d, text]) => {
    const b = button('pill', text, () => {
      const cur = settings.get().commute[id].days;
      settings.setCommute(id, { days: cur.includes(d) ? cur.filter((x) => x !== d) : cur.concat(d) });
      renderSettingsUi(false);
    });
    b.dataset.day = d;
    days.append(b);
  });
  wireSearch({ input, results, msg, search: searchStops, labelOf: (p) => p.name, onPick: (p) => settings.setCommute(id, { toId: p.id, toName: p.name }) });
  const missing = el('p', 'muted');
  box.append(label, current, input, results, msg, clear, timeLabel, days, missing);
  ways.push((c, full) => {
    // Sagt, was noch fehlt, bevor morgens eine Zeile erscheint
    const need = [!settings.get().transit.stopId && 'die Haltestelle zu Hause', !c.arrive && 'die Uhrzeit', !c.days.length && 'ein Arbeitstag'].filter(Boolean);
    missing.textContent = c.toId && need.length ? 'Es fehlt noch: ' + need.join(', ') + '.' : '';
    current.textContent = c.toId ? 'Ziel: ' + (c.toName || 'gewählt') : 'Noch kein Ziel gewählt';
    clear.hidden = !c.toId;
    days.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', c.days.includes(Number(b.dataset.day)) ? 'true' : 'false'));
    if (full) { time.value = c.arrive; input.value = ''; msg.textContent = ''; results.replaceChildren(); }
  });
  return box;
}

// full = auch die Eingabefelder neu fuellen (beim Oeffnen und nach dem Loeschen)
export function renderSettingsUi(full = true) {
  const s = settings.get();
  $('cfg-weather-current').textContent = 'Aktuell: ' + (s.weather ? (s.weather.name || 'gewählt') : 'nicht gewählt');
  $('cfg-stop-current').textContent = 'Aktuell: ' + (s.transit.stopId ? (s.transit.stopName || 'gewählt') : 'nicht gewählt');
  $('cfg-walk-value').textContent = s.transit.walkMinutes + ' Min';
  if (full) {
    $('cfg-weather-q').value = '';
    $('cfg-stop-q').value = '';
    ['cfg-weather-results', 'cfg-stop-results'].forEach((id) => $(id).replaceChildren());
    ['cfg-weather-msg', 'cfg-stop-msg'].forEach((id) => { $(id).textContent = ''; });
  }
  $('cfg-look').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.look === s.look ? 'true' : 'false'));
  PEOPLE.forEach(([id], i) => ways[i](s.commute[id], full));
}

export function initSettingsUi() {
  wireSearch({
    input: $('cfg-weather-q'), results: $('cfg-weather-results'), msg: $('cfg-weather-msg'),
    search: searchPlaces, labelOf: (p) => p.label,
    onPick: (p) => settings.setWeather({ name: p.name, latitude: p.latitude, longitude: p.longitude })
  });
  wireSearch({
    input: $('cfg-stop-q'), results: $('cfg-stop-results'), msg: $('cfg-stop-msg'),
    search: searchStops, labelOf: (p) => p.name,
    onPick: (p) => settings.setTransit({ stopId: p.id, stopName: p.name })
  });
  $('cfg-look').replaceChildren(...[['auto', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']].map(([v, text]) => {
    const b = button('pill', text, () => { settings.setLook(v); renderSettingsUi(false); });
    b.dataset.look = v;
    return b;
  }));
  $('cfg-ways').replaceChildren(...PEOPLE.map(buildWay));
  const walk = (d) => { settings.setTransit({ walkMinutes: clampWalk(settings.get().transit.walkMinutes + d) }); renderSettingsUi(false); };
  $('cfg-walk-less').addEventListener('click', () => walk(-1));
  $('cfg-walk-more').addEventListener('click', () => walk(1));
  $('cfg-clear').addEventListener('click', async () => {
    const ok = await askConfirm('Orts-Einstellungen löschen? Wetterort, Haltestelle, Arbeitswege und die Wahl von hell oder dunkel werden auf diesem Gerät entfernt. Der Haushalt bleibt unverändert.', 'Löschen');
    if (!ok) return;
    settings.clear();
    renderSettingsUi(true);
  });
}
