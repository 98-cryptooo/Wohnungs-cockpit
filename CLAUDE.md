# Wohnungs-Cockpit

Haushalts-Cockpit für zwei Personen. Hauptgerät iPad Air quer (links Heute ohne Scrollen, rechts der gewählte Bereich), dazu iPad hoch, iPhone und Mac. Tags hell, abends dunkel (`app/js/light.js`). Das Gerät steht als `data-dev` (phone, padp, pad, mac, macw) an `#stage` (`app/js/device.js`), die Größen dazu in `app/styles.css`.

Persönliche Angaben (Namen, Ort, Konten, Absprachen) stehen in `CLAUDE.local.md`. Diese Datei ist nicht im Repo.

## Arbeitsweise
- Antworten und Texte auf Deutsch. Keine Gedankenstriche (– oder —) in Texten, die der Nutzer liest, auch nicht in der App.
- Der Nutzer kennt sich mit Backend und Datenbanken wenig aus: jeden Schritt, den er selbst machen muss, genau und einfach erklären.
- Vor größeren Features kurz nachfragen (grill-me), Spec mit Abnahmetests schreiben, Ja abholen, bauen, dann gegen die Spec prüfen.
- Nach jeder Änderung eine Zeile in `docs/HANDOFF.md` unter Revisionen ergänzen (neueste oben).
- Jede Änderung bekommt eine Versionsnummer (x.y, nächste Nummer). Dieselbe Nummer steht in `docs/HANDOFF.md`, im Feld `#app-version` in `app/index.html` und als Git-Tag `vX.Y` auf dem Commit. Die Service-Worker-Version `VERSION` in `app/sw.js` wird ebenfalls hochgezählt.
- Vor dem Merge: Code-Review-Agent und Frontend-/Design-Agent drüberschauen lassen.
- Commit und Push nur auf einen Branch, Merge macht der Nutzer über einen Pull Request.
- Das Repo ist öffentlich. Nie Haushaltscode, Schlüssel, Kalender-Links, Orte, Namen oder echte Termine committen. Der Pre-Commit-Schutz in `.githooks/` fängt Geheimnisse ab (`git config core.hooksPath .githooks`).

## Stand
- Seit 4.0 gelten `docs/SPEC-4.0.md` und `design/cockpit-4.0-prototyp.html`. `design/cockpit-entwurf.dc.html` ist der alte Entwurf bis 3.12.
- Ausprobieren ohne echte Daten: `?demo=1&zeit=07:10&night=aus`, mit `&touch=1` wie auf iPad und iPhone.
- Die App liegt in `app/` (PWA, statisch, ohne Build). Tests: `node tests/<name>.test.mjs`.

## Backend: Supabase-Projekt "Haushalt"
- Tabellen `hh_households`, `hh_items`, `hh_calendars`, `hh_rate` sind für anon gesperrt (RLS ohne Policies, revoke).
- Tabellen `hh_push_subs`, `hh_config`, `hh_notify` (Benachrichtigungen, seit 3.12) ebenso gesperrt.
- Zugriff nur über RPC `hh_pull`, `hh_push`, `hh_push_from` (mit Absender rik, melina oder shared und Geräte-Kennung, nutzt das Cockpit) und `hh_now` mit dem Haushaltscode. Erlaubte Listen: shop, recipes, tasks, cats, inbox-rik, inbox-melina.
- Abgleich pro Eintrag, Zeitstempel `ts`, die neuere Änderung gewinnt, Löschmarken statt Löschen.
- Edge Function `calendar` (verify_jwt aus, prüft selbst den Haushaltscode): POST `{code, days}` liefert die Termine der abonnierten Kalender mit Wiederholungen. Quelle in `supabase/functions/calendar`.
- Haushaltscode und Kalender-Links nie ins Repo schreiben. Der Code wird einmal auf dem Gerät eingegeben (Maske oder `#join`-Link) und liegt nur in dessen localStorage. Vorlage für lokale Werte: `.env.example`.
- Edge Function `notify` (verify_jwt aus, prüft selbst den Haushaltscode): Web Push. Aktionen key, subscribe, unsubscribe, test; fanout kommt von `hh_push_from` über pg_net bei neuen Einträgen in shop, tasks, recipes und Essensplan. Nicht an die Person, die eingetragen hat. Quelle in `supabase/functions/notify`, Texte in `message.js`.

## Ortsangaben
Wetterort, Haltestelle zu Hause, Fußweg sowie Ziel, Ankunftszeit und Arbeitstage beider Personen stehen nie im Repo, sondern in den Geräte-Einstellungen der App (localStorage).

## Datenformat
- `shop`: `{t, done, at, doneAt?, q?, g?, u?, r?}`. t = Name, q = Menge, g = Gruppe, u = Rezept-Link, r = Rezept-ID.
- `recipes`: `{name, url, steps[], servings, yieldText, time, image, ingredients[{q,t}], status: list|today|saved, at, fav?, cat?}`. fav und cat nur im Cockpit gesetzt, die Partner-App behält sie.
- `tasks` (nur Cockpit, die Partner-App gleicht diese Liste nicht ab): `{id, text, who, done, today?, note?, every?, due?, time?, remind?, log?[{at, by, prev}], doneAt?, fix?, dom?, moved?, doneBy?}`. every = Tage oder 'm', gesetzt = wiederkehrend, 1 = Jeden Tag. fix = fester Tag, dom = Tag im Monat, moved = einmalig verschoben auf, doneBy = wer Einmaliges erledigt hat. Logik in `app/js/tasks.js`.
- `cats` (nur Cockpit): Zustände `leave-*`, `rec-*` und Essensplan `{id: 'meal-JJJJ-MM-TT-mittag|abend', rid}`. Logik in `app/js/meals.js`.
- Gruppierung im Cockpit: Allgemein und Rezepte zu Lebensmittelmarkt (Rezepte als Untergruppe), Drogerie zu Drogerie, alles andere zu Andere.

## Aufbau
- Heute (`today.js`): Tag und Wetter, Arbeitsweg morgens (`commute.js`), nächster Termin, fällige Aufgaben, Jeden Tag, Abendessen mit Kochen, Beim Gehen.
- Bereiche (`views.js`): Übersicht (nächste Tage, Einkauf), Kalender (fünf Wochen und Tagesfenster), Haushalt (Als Nächstes, Irgendwann), Essen (`mealsui.js`), Einkauf (`shopui.js`, nach Laden und Rezept).
- Fenster laufen alle über `sheet.js` (`registerSheet`, `openOverlay`), am iPhone als Bogen von unten.
- Aufgaben: Einmal, Alle paar Tage (zählt ab Erledigung), Fester Tag. Ein Tipp hakt ab, 6 Sekunden Person oder Rückgängig. Logik `tasks.js`, Anzeige `tasksui.js`.
- Dazu Kochmodus mit Timer und Portionen, Rezeptsammlung mit Import (r.jina.ai, Tesseract), Erinnerungen als Banner mit Ton, Nachtuhr 22 bis 6 Uhr. Nach 5 Minuten ohne Berührung geht die App zurück zu Heute und Übersicht.
