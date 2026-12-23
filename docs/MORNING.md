# Morgenbericht Postflight

Stand: 23. Dezember 2026, 16:48 Uhr, Branch `claude/night`. Alle 12 Aufgaben sind gebaut, geprüft und zusammengeführt.

**Das Wichtigste:** Die ganze Geschichte läuft in beiden Firmen durch, am Rechner und in Handygröße. Es ist nichts veröffentlicht, und `main` ist unberührt.

## So probierst du es aus

`npm ci`, dann `npm run dev`, dann die angezeigte Adresse öffnen.

1. **Eigener Fehler (der wichtigste Weg):** „Try it without an account“, „Run the company“, einen Schritt öffnen, einen Wert ändern, „Run with this mistake“. Dann „Open …“ und „This looks wrong“. Postflight findet deinen Schritt, ohne dass die Suche deine Änderung kennt.
2. Danach „See what gets undone“, „Rewind …“, einen der zwei Wege zum Beheben wählen und den Versand freigeben. Am Ende steht „Everything is right again“.
3. **Geführtes Beispiel:** auf der Startseite „See an example first“.

## Was geht

- **Zwei Firmen.** „Orders“: Jemand bestellt 12 Schachteln, ein Agent schreibt 12 Stück statt 120. „Support“: Ein Kunde bekommt einen Gutschein statt Geld, weil ein Agent die 30 Tage ab Bestellung statt ab Lieferung zählt.
- **Suche.** Sie prüft Schritt für Schritt und zählt wirklich herunter. Die Karte des Schritts zeigt die Stelle in der Quelle, die nicht passt.
- **Fehler in jedem Schritt mit Regel** werden gefunden und behoben. Das ist automatisch getestet, für jedes Feld aller 26 Schritte. Sind mehrere Werte falsch, nennt die Karte alle. Quellen wie den Katalog kann man nicht prüfen, und die App sagt das.
- **Zwei Wege zu beheben:** die Anweisung des Agenten ändern oder eine Prüfung einbauen. Nur was darauf aufbaut, läuft neu.
- **Nichts geht zurück und nichts verlässt die Firma ohne dein Ja.** In der Demo wird ohnehin nichts wirklich verschickt.
- **Alle Zahlen aus der Spezifikation** kommen heraus und sind berechnet: 19 Schritte, 10 Verdächtige, 12 betroffen, 7 unberührt, 11 neu gelaufen, 1 wiederverwendet, 2 schon verschickt.
- **Log** mit Prüfung, ob jemand etwas verändert hat. Nach dem Neuladen geht es dort weiter, wo du warst.
- **Eigenes Log laden.** Bei großen Logs (über 60 Schritte) zeigt die Karte den geöffneten Schritt und das, worauf er aufbaut. Ohne Regeln steht überall „not sure“, und neu ausführen geht damit nicht. Beides sagt die App.
- **Läufe speichern** und umbenennen, ohne Konto in deinem Browser.
- **Große Bildschirme:** Ab 1800 Pixel Breite wachsen Text, Knöpfe und das Feld neben der Karte mit, wie auf deiner Website.
- **Karte:** Man sieht jetzt auf einen Blick, was los ist: Ringe um die Ursache, eine dicke weiße Linie zurück zu ihr, rote Linien zu allem, was darauf aufbaut, und Zeichen in den Kästchen. Eine Zeile darunter erklärt die Farben. Nach dem Neuladen steht dieselbe Karte da.
- **Erster Besuch:** Zwei Durchläufe wie von Erstnutzern haben unklare Stellen gezeigt. Die App sagt jetzt deutlicher, was als Nächstes zu tun ist, und nach deinem Fehler stehen die geänderten Ergebnisse ganz oben. Getestet haben das Claude-Agenten, keine Menschen.
- **Handy:** Nach einem Lauf ist der nächste Knopf ohne Scrollen zu sehen. Die Namen auf der Karte sind jetzt etwa 13 statt 10 bis 11 Pixel groß.

## Gebaut, aber noch nicht eingeschaltet

- **Konten.** Anmeldung, Bestätigung per E-Mail, neues Passwort, Speichern im Konto und das Löschen des Kontos sind mit einem lokalen Supabase geprüft, nie mit einem echten Projekt. Anleitung: `docs/SETUP_SUPABASE.md`.
- **Echte KI-Agenten.** Nur mit erfundenen Antworten geprüft, auch mit Ausfällen, Limits und sehr langsamen Antworten. Es ist noch nie eine echte KI gelaufen. `docs/SETUP_KI.md` führt in etwa 15 Minuten dorthin, mit Windows-Befehlen. Danach prüft `npm run check:ai` die hochgeladene Funktion und kostet höchstens 2 Dollar je Start.

Solange die Zugangsdaten fehlen, siehst du von beidem nichts.

## Was nicht geht

- Eigene Logs im Konto speichern.
- Eine aufgezeichnete Vorführung mit echter KI gibt es nicht.
- Bei quer gehaltenem Handy muss man zu „Change it and run again“ und „Approve“ scrollen. Das ist Absicht, damit man vorher liest, was passiert.
- Einzelne Linien auf der Karte kreuzen noch ein Wort. Sie sind dort unterbrochen, damit man es lesen kann.
- Eigene Logs mit langen Ketten liegen auf der Karte noch kreuz und quer, und bei 60 Schritten dauert die Karte einige Sekunden.
- Lädst du mitten in einer Suche oder einem Lauf neu, bist du wieder davor.
- Bei zwei offenen Tabs auf derselben Firma gilt, was zuletzt gemacht wurde.
- Alles Weitere steht in `docs/STATUS.md` unter „Open“.

## Nicht geprüft

- ein echtes Handy, andere Browser als Chromium, Vorleseprogramme, Geschwindigkeit und wie flüssig die Bewegungen sind
- ein echtes Supabase-Projekt
- echte KI: ob sie die Anweisungen befolgt, wie oft sie sich irrt, wie lange ein Lauf dauert, was er kostet
- ein Log aus einem echten fremden System

Automatisch bestehen 255 Tests ohne Browser und 126 im Browser, vor allem in den Größen 1440 × 900 und 390 × 844, dazu einige auf sehr kleinen und sehr großen Bildschirmen. Jede Aufgabe hat zusätzlich jemand geprüft, der sie nicht gebaut hat. Das waren andere Claude-Threads, kein Mensch. Einzelne letzte Korrekturen hat nur der Autor geprüft, sie stehen in `docs/STATUS.md`.

## Annahmen

- Verdächtige Schritte sind weiß, nicht rot wie im Film. Rot heißt laut Spezifikation „falsch“, und das ist vor der Prüfung noch offen.
- Zuerst wird zurückgespult, dann behoben.
- Vor dem ersten Lauf zeigt die Karte schon blass, wer in der Firma arbeitet. Die Linien kommen erst aus dem Log.
- Am Handy fehlt das kleine Zeichen in den Kästchen, damit die Schrift größer sein kann. Geht es nur um einen Schritt, zeigt die Karte einen Ausschnitt.
- Es wandern keine Punkte dauernd über die Linien wie im Film.
- Limits für die KI: 80 Anfragen pro Besucher und 100 für alle zusammen pro Tag.
- Alle weiteren stehen in `docs/DECISIONS.md`.

## Worüber du nachdenken solltest

1. **Aussehen:** Probier es zuerst auf deinem eigenen Handy. Gefällt dir die Karte, und sollen Verdächtige doch rot sein wie im Film? Das wäre eine kleine Änderung.
2. **Konten jetzt schon?** Dann brauchst du ein Supabase-Projekt, für fremde Nutzer einen Versanddienst für E-Mails und eine Datenschutzerklärung.
3. **Echte KI-Agenten?** Dann brauchst du einen Schlüssel von Anthropic. Setz dort zuerst eine Ausgabengrenze. Mit den eingestellten Limits sind es höchstens etwa 9 Dollar am Tag. Das ist gerechnet, nicht gemessen, und Wiederholungen können es erhöhen.
4. **Testversion veröffentlichen?** Die fertige App läuft lokal unter dem späteren Unterpfad `/postflight-app/` ohne Fehler. Der Ablauf „Publish test version“ passt dazu, ist aber noch nie gelaufen. Du müsstest zuerst im Repository unter „Settings“, „Pages“ als Quelle „GitHub Actions“ wählen und den Ablauf dann unter „Actions“ von Hand starten. Danach kann jeder mit dem Link die App öffnen. Konten und KI sind in dieser Version nicht dabei.
