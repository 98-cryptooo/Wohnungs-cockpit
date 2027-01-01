// Arbeitsweg: morgens eine Zeile pro Person, wann man losgehen muss. Verbindungen von der BVG (v6.bvg.transport.rest).
// Reine Logik plus duenne Netzwerkschicht, unter Node testbar. Ziel und Ankunftszeit stehen nur in den
// Einstellungen auf dem Geraet (settings.js), nie im Repo.
import { MAX_AGE } from './config.js';
import { berlinNow } from './calendar.js';
import { createPoller, getJson, usableData, standText, pad } from './poll.js';
import { weekday } from './tasks.js';

export const COMMUTE_TIMEOUT_MS = 15000;
export const COMMUTE_INTERVAL_MS = 2 * 60 * 1000;
export const COMMUTE_MIN_GAP_MS = 60 * 1000;
export const SHOW_BEFORE_MIN = 90;   // ab so viele Minuten vor dem Losgehen sichtbar
const SEARCH_BEFORE_MIN = 240;       // ab so viele Minuten vor der Ankunft wird gesucht
const LATE_MIN = 3;                  // Verspaetung ab hier zeigen
export const BVG_BASE = 'https://v6.bvg.transport.rest';
const MIN = 60000;
const toMin = (hm) => +hm.slice(0, 2) * 60 + +hm.slice(3, 5);

// Berliner Datum und Uhrzeit als Zeitpunkt in ms (Sommerzeit beachtet)
export function berlinMs(date, hm) {
  const want = Date.parse(date + 'T' + hm + ':00Z');
  const wall = (ms) => { const b = berlinNow(new Date(ms)); return Date.parse(b.date + 'T00:00:00Z') + b.minutes * MIN; };
  let t = want - (wall(want) - want);
  t -= wall(t) - want;
  return t;
}
const clock = (ms) => { const m = berlinNow(new Date(ms)).minutes; return Math.floor(m / 60) + ':' + pad(m % 60); };

// Arbeitstag und vollstaendig eingerichtet?
export const isWorkday = (who, date) => who.days.includes(weekday(date));
export const isReady = (home, who) => !!(home.stopId && who && who.toId && who.arrive && who.days.length);

// Soll jetzt abgefragt werden? list = bisherige Daten (oder null)
export function shouldPollCommute(home, who, nowMs, list) {
  if (!isReady(home, who)) return false;
  const b = berlinNow(new Date(nowMs));
  if (!isWorkday(who, b.date)) return false;
  const until = toMin(who.arrive) - b.minutes;
  if (until <= 0 || until > SEARCH_BEFORE_MIN) return false;
  const best = pick(list, berlinMs(b.date, who.arrive), home.walkMinutes, nowMs);
  // Weit vor dem Losgehen reicht der erste Abruf, danach live bis zum Losgehen
  return !best || (nowMs >= best.goMs - (SHOW_BEFORE_MIN + 5) * MIN && nowMs < best.goMs + MIN);
}

export function journeysUrl(home, who, nowMs) {
  const arrive = berlinMs(berlinNow(new Date(nowMs)).date, who.arrive);
  const p = new URLSearchParams({ from: home.stopId, to: who.toId, arrival: new Date(arrive).toISOString(), results: '4', stopovers: 'false', remarks: 'false', language: 'de' });
  return BVG_BASE + '/journeys?' + p.toString();
}

// Antwort pruefen und verschlanken: [{dep, arr, planDep, planArr, cancelled}] in ms. null = unbrauchbar.
export function sanitizeJourneys(raw) {
  if (!raw || !Array.isArray(raw.journeys)) return null;
  const out = [];
  raw.journeys.slice(0, 8).forEach((j) => {
    const legs = j && Array.isArray(j.legs) ? j.legs.filter((l) => l && typeof l === 'object') : [];
    if (!legs.length) return;
    const a = legs[0];
    const z = legs[legs.length - 1];
    const planDep = Date.parse(a.plannedDeparture || a.departure || '');
    const planArr = Date.parse(z.plannedArrival || z.arrival || '');
    if (!Number.isFinite(planDep) || !Number.isFinite(planArr)) return;
    const real = (v, plan) => { const t = Date.parse(v || ''); return Number.isFinite(t) ? t : plan; };
    // reachable === false: Anschluss wird verpasst, das zaehlt wie ein Ausfall
    out.push({ dep: real(a.departure, planDep), arr: real(z.arrival, planArr), planDep, planArr, cancelled: legs.some((l) => l.cancelled === true || l.reachable === false) });
  });
  return out;
}
export function sanitizeCached(list) {
  if (!Array.isArray(list)) return null;
  return list.filter((j) => j && ['dep', 'arr', 'planDep', 'planArr'].every((k) => Number.isFinite(j[k])))
    .map((j) => ({ dep: j.dep, arr: j.arr, planDep: j.planDep, planArr: j.planArr, cancelled: j.cancelled === true }));
}

// Beste Verbindung: die spaeteste, die nach Plan puenktlich ankommt und faehrt.
// out = ausgefallene Verbindung, die eigentlich besser gewesen waere.
function pick(list, arriveMs, walkMin, nowMs) {
  if (!Array.isArray(list)) return null;
  const ok = list.filter((j) => j.planArr <= arriveMs && arriveMs - j.planArr < 6 * 60 * MIN).sort((a, b) => b.planDep - a.planDep);
  if (!ok.length) return null;
  let runs = ok.find((j) => !j.cancelled) || null;
  // Faellt die beste aus und der Ersatz ist schon weg, bleibt die Meldung "faellt aus" stehen
  if (runs && ok[0].cancelled && nowMs >= runs.dep - walkMin * MIN) runs = null;
  const best = runs || ok[0];
  return { j: best, out: ok[0].cancelled && runs ? ok[0] : null, none: !runs, goMs: (runs ? best.dep : best.planDep) - walkMin * MIN };
}

// Zeile fuer die Anzeige oder null: {go: '7:42', text, late}. late = Verspaetung oder Ausfall (rot).
export function commuteRow(home, who, list, nowMs, stand) {
  if (!isReady(home, who)) return null;
  const date = berlinNow(new Date(nowMs)).date;
  if (!isWorkday(who, date)) return null;
  const b = pick(list, berlinMs(date, who.arrive), home.walkMinutes, nowMs);
  if (!b || nowMs >= b.goMs || nowMs < b.goMs - SHOW_BEFORE_MIN * MIN) return null;
  const tail = stand ? ', ' + stand : '';
  if (b.none) return { go: clock(b.goMs), goMs: b.goMs, text: 'fällt aus' + tail, late: true };
  const an = 'an ' + clock(b.j.arr);
  const delay = Math.round((b.j.dep - b.j.planDep) / MIN);
  const text = b.out ? clock(b.out.planDep - home.walkMinutes * MIN) + ' fällt aus, ' + an : delay >= LATE_MIN ? delay + ' Min später, ' + an : 'losgehen, ' + an;
  return { go: clock(b.goMs), goMs: b.goMs, text: text + tail, late: !!b.out || delay >= LATE_MIN };
}

export function createCommute(opts) {
  const now = opts.nowFn || Date.now;
  const poller = createPoller({
    fetchData: async () => {
      const list = sanitizeJourneys(await getJson(journeysUrl(opts.home, opts.who, now()), opts.fetchImpl, opts.timeoutMs || COMMUTE_TIMEOUT_MS));
      if (!list) throw { kind: 'error' };
      return list;
    },
    sanitize: sanitizeCached, gateStart: true,
    shouldPoll: () => opts.mayPoll() && shouldPollCommute(opts.home, opts.who, now(), poller.getState().data),
    storage: opts.storage, nowFn: opts.nowFn, onUpdate: opts.onUpdate, repeat: opts.repeat, stopRepeat: opts.stopRepeat,
    intervalMs: COMMUTE_INTERVAL_MS, minGapMs: COMMUTE_MIN_GAP_MS, maxAgeMs: MAX_AGE.commuteMs
  });
  return poller;
}

// ---- Gemeinsamer Zugriff fuer die Anzeige -----------------------------------------------------------
export const PEOPLE = [['rik', 'Rik'], ['melina', 'Melina']];
let current = {};
export function setCommute(map) { current = map; }
// Zeilen beider Personen, frueheste zuerst
export function commuteRows(cfg, nowMs, states) {
  return PEOPLE.map(([id, name]) => {
    const st = states ? states[id] : current[id] && current[id].getState();
    if (!st) return null;
    const row = commuteRow(cfg.transit, cfg.commute[id], usableData(st, nowMs, MAX_AGE.commuteMs), nowMs, st.failures > 0 || nowMs - st.stamp > 15 * MIN ? standText(st.stamp) : '');
    return row && Object.assign(row, { name });
  }).filter(Boolean).sort((a, b) => a.goMs - b.goMs);
}
