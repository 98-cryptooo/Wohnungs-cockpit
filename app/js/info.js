// Termine, Wetter und Licht fuer die Anzeige: im Demo-Modus Beispieldaten, sonst die letzten Antworten oder ihr Cache.
import { DEMO, calendarRaw, demoCommute } from './state.js';
import { buildCalendar, getCalendarState, calendarNote, berlinNow } from './calendar.js';
import { buildWeather, demoWeather, getWeatherState, usableWeather, weatherLine } from './weather.js';
import { commuteRows } from './commute.js';
import { lightFor } from './light.js';
import { settings } from './settings.js';

export const allEvents = (now) => (DEMO ? calendarRaw(now) : getCalendarState().events);
export function computeCal(now) {
  const st = getCalendarState();
  return buildCalendar(allEvents(now), DEMO ? [] : st.calendars, now);
}
export const calNote = () => (DEMO ? '' : calendarNote(getCalendarState()));
// Feste Farbe je Kalender (c0 bis c3)
export const calIndex = (name) => { let h = 0; for (const ch of String(name || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h % 4; };

function rawWeather(now) {
  if (DEMO) return demoWeather(now);
  return settings.get().weather ? usableWeather(getWeatherState(), now.getTime()) : null;
}
export const currentWeather = (now) => buildWeather(rawWeather(now), now);
export const todayWeather = (now) => weatherLine(rawWeather(now), now);

export const commutes = (now) => (DEMO ? demoCommute(berlinNow(now).minutes) : commuteRows(settings.get(), now.getTime()));
export const currentLight = (now) => { const s = settings.get(); return lightFor(berlinNow(now), DEMO ? null : s.weather, DEMO ? 'auto' : s.look); };
