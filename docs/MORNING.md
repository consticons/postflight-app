# Morgenbericht Postflight

Stand: Aufgabe 1 von 12. Diese Datei wird in der Nacht weitergeführt.

## Was geht

- Die App startet, sieht aus wie die nächste Seite der Website und lässt sich ohne Konto öffnen.
- „Run the company“ führt den Bestellfall wirklich aus: 19 Schritte, jeder landet im Log, das Netz baut sich daraus auf.
- Der Kern sucht den Fehler, spult zurück und führt neu aus. Alle Werte aus der Spezifikation kommen heraus. Das ist durch Tests belegt, in der App aber noch nicht zu sehen.

## So probierst du es aus

`npm ci`, dann `npm run dev`, dann die angezeigte Adresse öffnen.

## Was noch nicht geht

- Fehler suchen, beheben und neu ausführen in der Oberfläche (Aufgabe 2).
- Selbst einen Fehler einbauen, zweite Firma, eigenes Log, Speichern, Anmelden.
- Auf dem Handy siehst du die Liste der Schritte, noch kein Netz.

## Annahmen

- Nach einem Lauf sind die Schritte grau, nicht blau. Blau heißt richtig, und geprüft ist dann noch nichts.
- Alle weiteren stehen in `docs/DECISIONS.md`.

## Was du entscheiden solltest

Bisher nichts.
