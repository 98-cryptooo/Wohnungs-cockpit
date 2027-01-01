# Spec: Cockpit 4.0 (neues Design, neue Aufgaben-Logik)

Stand: 01.01.2027. Wartet auf Freigabe. Die App steht bei 3.12, deshalb heißt der große Umbau 4.0 und nicht 2.0.
Klickbarer Entwurf: `design/cockpit-4.0-prototyp.html` (erfundene Daten).

## Ziel
Ein Blick auf das iPad beantwortet drei Fragen: Was ist heute? Was muss gemacht werden? Was kommt als Nächstes? Jede Sache steht nur an einer Stelle.

## Entschieden
- Uhr-Kachel weg, Bus-Abfahrten weg.
- Tags hell, ab Sonnenuntergang dunkel.
- Arbeitsweg: morgens live, eine Zeile pro Person.
- Abhaken mit einem Tipp, Person danach freiwillig.

## Was an der alten Logik nicht stimmt
| Befund | Beispiel | Stelle |
| --- | --- | --- |
| Fälliges steht doppelt | "Bad putzen" in Heute und in Diese Woche, beide zählen es | `render.js` renderTasks, `tasks.js` isForToday |
| Tägliches fehlt in Heute | Katzenklo überfällig, Heute sagt "Noch nichts für heute" | `tasks.js` isForToday |
| "Diese Woche" ist keine Woche | Auch Fälliges in drei Wochen steht darin | `render.js` renderTasks |
| Zähler stimmt nicht | Drei Putzaufgaben erledigt, Anzeige bleibt 0/0 | `render.js` renderTasks |
| Feste Tage wandern | Müll am Montagabend abgehakt, ab dann ist Montag fällig | `tasks.js` nextDue |
| Alles wird gleich rot | Fenster putzen wirkt so dringend wie ein Paket | `tasks.js` taskState |
| Kein Verschieben | Nur falsch abhaken oder Datum ändern | fehlt |
| Ein Datum in der Zukunft wirkt nicht | Heute-Eintrag auf den 15. gelegt, bleibt trotzdem in Heute | `tasks.js` isForToday |
| Checkliste bleibt grün | Gestern abgehakt, heute meldet sie "alles erledigt", obwohl der Ofen an sein kann | `render.js` renderLeaveButton |

## Neue Logik: drei Arten statt zwei Listen
"Heute zu tun" und "Diese Woche" entfallen. Es gibt einen Bereich **Haushalt**, und was davon heute zählt, erscheint von selbst links in **Heute**.

| Art | Beispiel | Wann in Heute | Nach dem Abhaken | Wenn es liegen bleibt |
| --- | --- | --- | --- | --- |
| **Einmal** | Paket abholen | ab dem Datum. Ohne Datum nur unter "Irgendwann" | erledigt, im Verlauf | "seit Montag". Rot nur, wenn eine Uhrzeit verpasst ist |
| **Alle paar Tage** | Bad putzen, alle 7 Tage | ab dem Tag, an dem es dran ist | zählt ab heute neu | kein Hinweis, die Aufgabe steht einfach da. Erst nach dem halben Abstand "länger offen". Nie rot |
| **Fester Tag** | Müll jeden Dienstag, Miete am 1. | am festen Tag | nächster fester Tag, egal wann abgehakt | bleibt bis zum nächsten Termin, stapelt sich nie |

Dazu:
- **Jeden Tag** (Abstand 1) steht in Heute als kompakte Reihe zum Antippen, nicht als lange Zeilen. Ein zweiter Tipp nimmt es zurück. Wer es war, lässt sich danach über "Wer war es?" wählen.
- **Morgen** verschiebt um einen Tag. **Auslassen** springt zum nächsten Mal. Beides ohne Eintrag im Verlauf. Bei festen Tagen gilt Morgen nur einmalig: Der Dienstag bleibt ein Dienstag.
- **Haushalt** zeigt Als Nächstes und Irgendwann. Am iPhone und iPad hochkant zusätzlich Jetzt dran, weil Heute dort nicht daneben steht.
- **Beim Gehen** (bisher Wohnung verlassen): Haken verfallen 60 Minuten nach dem letzten Antippen.

## Aufbau
Links **Heute**, rechts der gewählte Bereich: Übersicht, Kalender, Haushalt, Essen, Einkauf. Was links steht, steht rechts nicht noch einmal. Die Übersicht hat genau zwei Flächen: Nächste Tage und Einkauf (nur lesen, antippen öffnet die Liste).

| Gerät | Aufteilung | Größen |
| --- | --- | --- |
| iPad quer (Touch, ab 1000 breit) | zwei Spalten, 46 zu 54 | Aufgaben 30, rechts 22, lesbar im Vorbeigehen |
| iPad hochkant (Touch, hochkant) | Heute oben, darunter zwei Flächen nebeneinander | wie iPad quer |
| iPhone (unter 600 breit) | eine Spalte, Leiste unten, Heute passt auf eine Seite | Aufgaben 20, Abstand für Notch und Home-Balken |
| Mac (Maus, 1000 bis 1599) | zwei Spalten, Heute höchstens 480 breit | Aufgaben 20, dichter, weil man näher sitzt |
| Mac groß (Maus, ab 1600) | drei Spalten, Termine stehen im Monatsraster | wie Mac |

Mac zusätzlich: Reaktion beim Überfahren mit der Maus, Taste N für Neu, 1 bis 5 für die Bereiche, Escape schließt. Neu und Aufgabendetail öffnen am iPad und Mac als Fenster, am iPhone als ziehbarer Bogen von unten.
In Heute steht neben einer Aufgabe nur eine Uhrzeit. Hinweise wie "länger offen" stehen im Detail. Erledigtes verschwindet nach 6 Sekunden aus der Liste und steht unter "1 erledigt".
Kochen erscheint ab 11 Uhr. Es entfallen: einklappbare Kacheln, automatisches Einklappen, Vergrößern-Knöpfe.

## Design-Entscheidungen (Maßstab: Skill apple-design)
| Thema | Entscheidung | Regel |
| --- | --- | --- |
| Federn | Standard damping 1.0, response 0.35. Nur nach einem Wisch 0.8 und 0.3 | 4 |
| Schrift | Systemschrift, feste Stufen je Gerät (siehe Aufbau) | Der Wochentag ist immer das Größte |
| Abstände | 4, 8, 12, 16, 24, 32, 48, in rem | 15 |
| Material | Glas nur für die Leiste. Fenster und Bögen sind deckend, weil man darin liest und tippt. Rechts höchstens wenige ruhige Flächen, die zeigen, was zusammengehört | 12 |
| Farbe | Nachtblau und helles Kaltgrau, Sonnengelb nur für "jetzt". Das Fenster Heute folgt dem Sonnenstand | 16 |
| Hierarchie | 1. Tag und nächster Termin, 2. offene Aufgaben, 3. nächste Tage, 4. Einkauf | 16 |
| Druck | Reaktion beim Runterdrücken, scale 0.97, 100 ms. Auslösen beim Loslassen | 1, 10 |
| Zugänglichkeit | Weniger Bewegung, weniger Transparenz und mehr Kontrast werden einzeln bedient | 14 |

## Muss, mit Abnahmetest
1. **Nichts doppelt.** Jede fällige Aufgabe steht in Heute genau einmal und nicht zusätzlich in den nächsten Tagen.
2. **Abstand.** Alle 7 Tage, am 10. erledigt: nächstes Mal am 17. Am 12. erledigt: am 19.
3. **Fester Tag.** Jeden Dienstag, am Montag oder Mittwoch abgehakt: nächstes Mal ist der nächste Dienstag nach dem abgehakten Termin. Monatlich am 31.: 28.02., danach wieder 31.03.
4. **Kein falsches Rot.** Alle 28 Tage, 5 Tage drüber: kein Hinweis. 15 Tage drüber: "länger offen", nicht rot.
5. **Zähler.** Fünf fällig, drei erledigt: "2 offen, 3 erledigt", auch bei wiederkehrenden. Stimmt nach dem Neuladen noch.
6. **Ein Tipp.** Abhaken wirkt sofort. 6 Sekunden lang Person oder Rückgängig. Rückgängig stellt die alte Fälligkeit wieder her. Ohne Auswahl gilt Beide. Zwei Aufgaben kurz nacheinander: Beide behalten ihre 6 Sekunden. Danach geht es noch im Detail.
7. **Morgen und Auslassen** ändern nur das Datum, der Verlauf bleibt gleich. Müll jeden Dienstag auf Mittwoch verschoben und dort erledigt: nächstes Mal ist wieder Dienstag.
8. **Beim Gehen** ist 61 Minuten nach dem letzten Haken wieder leer, auch auf dem zweiten Gerät.
9. **Arbeitsweg.** Nur an gewählten Arbeitstagen, von 90 Minuten vor bis zur Losgehzeit. Ausfall und Verspätung ab 3 Minuten sichtbar. Ohne Einstellung erscheint nichts. Ohne Netz steht "Stand 07:10" dabei.
10. **Licht.** Wechsel nach Sonnenauf- und -untergang am Wetterort. Ohne Wetterort 7 und 19 Uhr. In den Einstellungen auf hell oder dunkel festlegbar.
11. **Daten.** Alle Aufgaben, Verläufe, Rezepte, Essenspläne und Einkäufe sind nach dem Update unverändert da. Der bisherige Zustand lässt sich ohne Umwandlung öffnen.
12. **Layout.** Heute passt ohne Scrollen auf 1366 × 1024, 1180 × 820, 1440 × 780 und 1920 × 1000, auch mit 20 Aufgaben. Nichts ist abgeschnitten auf 1024 × 1366, 393 × 852 und 375 × 667. Tippflächen auf iPad und iPhone mindestens 44.
13. **Kontrast** mindestens 4,5 zu 1, über alle Tageszeiten des Fensters.
14. **Alles Bisherige geht noch:** Kochmodus, Rezept-Import, Portionen, Erinnerungen, Abgleich, Offline und die Benachrichtigungen aus 3.12.

## Daten (keine Änderung am Server)
Neue optionale Felder in `tasks`: `fix` (fester Tag), `dom` (Tag im Monat), `moved` (einmalig verschoben auf), `doneBy` (wer Einmaliges erledigt hat). `who` bleibt. In `cats` bekommen die Einträge `leave-*` das Feld `doneAt`. `today: true` ohne Datum bedeutet weiter "heute dran".
Ziel und Ankunftszeit des Arbeitswegs liegen nur auf dem Gerät, nie im Repo.
**Wichtig:** iPad und Handys müssen danach einmal neu geladen werden. Ein Gerät mit altem Stand rechnet feste Tage noch falsch.

## Bauplan
| Version | Inhalt | Wer baut | Prüfung |
| --- | --- | --- | --- |
| 4.0-a | Aufgaben-Logik mit Tests, rückwärts kompatibel | Sonnet | Tests 2 bis 8 und 11 |
| 4.0-b | Neuer Aufbau: Heute, Bereiche, Leiste, Bögen, Licht | Opus | Tests 1, 10, 12, 13 |
| 4.0-c | Arbeitsweg mit Einstellungen und Tests | Sonnet | Test 9 |
| 4.0-d | Kochmodus, Rezepte, Einstellungen im neuen Design | Sonnet | Test 14 |
| Abnahme | Code-Review-Agent und Design-Agent, höchstens 2 Runden | getrennt vom Bau | alle 14 Tests |
Alles auf einem eigenen Branch. Die jetzige Version bleibt bis zum Zusammenführen online.

## Annahmen, bitte korrigieren
| Annahme | Risiko |
| --- | --- |
| Der Ruhezustand nach 5 Minuten zeigt Heute statt des Kalenders über fünf Wochen. Dieser Kalender bleibt im Bereich Kalender | mittel |
| Die Nachtuhr von 22 bis 6 Uhr bleibt | niedrig |
| Tägliche Dinge zählen nicht bei offen und erledigt mit | niedrig |
| Keine festen Zuständigkeiten beim Putzen, wie in der Spec vom November | niedrig |

## Nicht dabei
Termine anlegen, Änderungen an der Partner-App, Punkte und Statistiken.
