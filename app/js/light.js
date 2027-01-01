// Licht: hell am Tag, dunkel nach Sonnenuntergang. Rechnet den Sonnenstand selbst (kein Abruf, geht auch offline).
// Rein, ohne DOM, unter Node testbar.
import { berlinNow } from './calendar.js';

const RAD = Math.PI / 180;
const FALLBACK = { rise: 7 * 60, set: 19 * 60 }; // ohne Wetterort
const DAWN = 60;  // Minuten vor Sonnenaufgang: Morgenhimmel
const GOLD = 90;  // Minuten vor Sonnenuntergang: Abendlicht

// Sonnenauf- und -untergang als Minuten seit Mitternacht in Berlin, auf wenige Minuten genau.
export function sunTimes(date, loc) {
  if (!loc || !Number.isFinite(loc.latitude) || !Number.isFinite(loc.longitude)) return FALLBACK;
  const [y, m, d] = date.split('-').map(Number);
  const day = Math.round(Date.UTC(y, m - 1, d, 12) / 864e5 - 10957.5); // Tage seit 1.1.2000, 12 Uhr
  const noon = day - loc.longitude / 360;
  const M = (357.5291 + 0.98560028 * noon) % 360;
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD);
  const L = (M + C + 282.9372) % 360; // ekliptikale Laenge der Sonne
  const transit = noon + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * L * RAD);
  const sinDec = Math.sin(L * RAD) * Math.sin(23.4397 * RAD);
  const cosH = (Math.sin(-0.833 * RAD) - Math.sin(loc.latitude * RAD) * sinDec) / (Math.cos(loc.latitude * RAD) * Math.cos(Math.asin(sinDec)));
  if (!(cosH >= -1 && cosH <= 1)) return FALLBACK; // Polartag oder Polarnacht
  const h = Math.acos(cosH) / RAD / 360;
  const min = (t) => berlinNow(new Date((t + 10957.5) * 864e5)).minutes;
  return { rise: min(transit - h), set: min(transit + h) };
}

// now = {date, minutes}. look = 'auto' | 'light' | 'dark'. sky waehlt den Himmel im Fenster Heute.
export function lightFor(now, loc, look) {
  const { rise, set } = sunTimes(now.date, loc);
  const t = now.minutes;
  const sky = t < rise - DAWN || t >= set ? 'night' : t < rise ? 'dawn' : t >= set - GOLD ? 'gold' : 'day';
  const theme = sky === 'night' || sky === 'dawn' ? 'dark' : 'light';
  if (look === 'light' && theme === 'dark') return { theme: 'light', sky: 'day' };
  if (look === 'dark' && theme === 'light') return { theme: 'dark', sky: 'night' };
  return { theme, sky };
}
