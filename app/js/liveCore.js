// Steuerung von Wetter und Arbeitsweg anhand der Einstellungen (ohne Browserglobals, damit testbar).
// Ohne Wetterort wird nichts fuer das Wetter abgefragt, ohne eingerichteten Arbeitsweg nichts bei der BVG.
// Aendern sich Ort oder Strecke, wird der alte Abruf gestoppt und neu begonnen.
import { createWeather, setWeather } from './weather.js';
import { createCommute, setCommute, isReady, PEOPLE } from './commute.js';
import { weatherCacheKey, commuteCacheKey } from './settings.js';

// deps: settings, fetchImpl, storageFor(key), notify(topic), isVisible(), isNight(), timers {repeat, stopRepeat, nowFn}
export function createLive(deps) {
  const timers = deps.timers || {};
  let weather = null;
  let wKey = null;
  const ways = {}; // Person -> {key, poller, home, who}
  let unsub = null;

  function applyWeather(s) {
    const key = s.weather ? weatherCacheKey(s.weather) : null;
    if (key === wKey) return;
    if (weather) weather.stop();
    weather = null;
    wKey = key;
    if (s.weather) weather = createWeather({ fetchImpl: deps.fetchImpl, loc: s.weather, storage: deps.storageFor(key), onUpdate: () => deps.notify('weather'), ...timers });
    setWeather(weather);
    if (weather) weather.start();
  }
  function applyWays(s) {
    PEOPLE.forEach(([id]) => {
      const who = s.commute[id];
      const home = s.transit;
      const key = isReady(home, who) ? commuteCacheKey(home, who) : null;
      const old = ways[id];
      // Fussweg und Arbeitstage aendern die Strecke nicht: gleicher Abruf, nur neue Werte
      if (old && old.key === key) { Object.assign(old.home, home); Object.assign(old.who, who); old.poller.refreshIfDue(); return; }
      if (!old && !key) return;
      if (old) old.poller.stop();
      delete ways[id];
      if (!key) return;
      const own = { home: { ...home }, who: { ...who } };
      const poller = createCommute({
        ...own, fetchImpl: deps.fetchImpl, storage: deps.storageFor(commuteCacheKey(home, who)), onUpdate: () => deps.notify('commute'),
        mayPoll: () => deps.isVisible() && !deps.isNight(), ...timers // nachts und im Hintergrund kein Abruf
      });
      ways[id] = { key, poller, ...own };
      poller.start();
    });
    setCommute(Object.fromEntries(Object.entries(ways).map(([id, w]) => [id, w.poller])));
  }
  function apply() { const s = deps.settings.get(); applyWeather(s); applyWays(s); }

  return {
    start() { if (unsub) return; apply(); unsub = deps.settings.subscribe(apply); },
    stop() {
      if (unsub) unsub();
      unsub = null;
      if (weather) weather.stop();
      weather = null; wKey = null; setWeather(null);
      Object.keys(ways).forEach((id) => { ways[id].poller.stop(); delete ways[id]; });
      setCommute({});
    },
    // Beim Wiedersichtbarwerden: frische Werte (Mindestabstand und Backoff gelten weiter).
    refresh() { if (weather) weather.refresh(); Object.values(ways).forEach((w) => w.poller.refreshIfDue()); },
    active: () => ({ weather: !!weather, commute: Object.keys(ways) })
  };
}
