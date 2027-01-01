// Neutrale Voreinstellungen ohne Ortsangaben. Wetterort, Haltestelle, Arbeitsweg und Fussweg stehen NICHT im Repo,
// sondern in den Einstellungen auf dem Geraet (localStorage, siehe settings.js).
export const WEATHER = {
  timezone: 'Europe/Berlin'
};

export const TRANSIT = { stopName: '', stopId: '', walkMinutes: 5 };

// Aeltere Daten werden verworfen (Zustand "nicht verfuegbar")
export const MAX_AGE = { weatherMs: 3 * 60 * 60 * 1000, commuteMs: 4 * 60 * 60 * 1000 };
