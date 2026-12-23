# Morgenbericht Postflight

Stand: Aufgaben 2, 3, 4, 5, 6, 7, 8 und 9 sind fertig. Aufgabe 10 (echte KI-Agenten) ist gebaut, aber noch nie mit einer echten KI gelaufen. Diese Datei wird in der Nacht weitergeführt.

## Was geht

- **Die ganze Geschichte mit dem Bestellfall läuft durch**, am Rechner und in Handygröße: Firma laufen lassen, „This looks wrong“, Suche, Karte des Schritts, Vorschau, zurückspulen, Anweisung ändern, neu ausführen, Versand freigeben, vorher und nachher vergleichen.
- Die Suche zählt wirklich herunter, von 10 möglichen Ursachen auf eine. Die Karte zeigt die Stelle in der E-Mail („12 boxes“) und im Katalog („pieces per box 10“).
- Alle Zahlen aus der Spezifikation werden berechnet: 19 Schritte, 12 gehen zurück, 7 bleiben, 2 waren schon verschickt, 11 laufen neu, 1 wird wiederverwendet.
- Nichts geht zurück und nichts verlässt die Firma ohne deine Bestätigung.
- Du kannst auch jedes andere Ergebnis beanstanden. Auf Quellen wie den Katalog geht das nicht, und die App sagt warum.
- **Selbst einen Fehler einbauen** (Aufgabe 3): Die Startseite führt jetzt direkt dorthin. Die Firma läuft fehlerfrei, du änderst das Ergebnis eines beliebigen Schritts mit Regel, und die Suche findet ihn, ohne dass sie deine Änderung kennt. Automatisch geprüft für jedes Feld aller 26 Schritte mit Regel, in beiden Firmen.
- **Zweite Firma** (Aufgabe 7): Vor dem Start wählst du „Orders“ oder „Support“. Im Kundendienst gibt ein Kunde eine Lampe zurück und bekommt einen Gutschein statt Geld, weil ein Agent die 30 Tage ab Bestellung statt ab Lieferung zählt. Die ganze Geschichte läuft durch, und du kannst auch dort jeden Schritt mit Regel selbst kaputt machen.
- **Die große Karte** (Aufgabe 4): Abteilungen als Flächen, Agenten als Kästchen, ihre Dateien als kleine Punkte. Jede Linie steht für etwas, das ein Schritt wirklich gelesen hat. Ein Klick öffnet die Karte daneben, der Weg zurück zur Ursache ist eine dicke weiße Linie. Auf dem Handy steht die Karte über den Details. Eigene Logs erscheinen auf derselben Karte, ohne Abteilungen.
- **Zwei Wege zu beheben** (Aufgabe 5): die Anweisung des Agenten ändern oder eine Prüfung einbauen. Die Prüfung hält das falsche Ergebnis an, bevor es jemand liest, und der Agent versucht es noch einmal. Beides läuft bis „Everything is right again“, auch bei deinen eigenen Fehlern. Automatisch geprüft für alle 26 Schritte mit Regel, in beiden Firmen.
- **Eigenes Log laden** (Aufgabe 8): Startseite, „Load your own log“, dann „Open the example“ oder eine eigene Datei. Du siehst, worauf jedes Ergebnis aufbaut und ob die Prüfsummen passen. Ohne Regeln steht überall „not sure“, und neu ausführen geht bei fremden Logs nicht. Beides sagt die App. Das Log bleibt nach dem Neuladen da, bis du ein anderes lädst. Mit einem Log aus einem echten fremden System ist es nicht geprüft.
- **Log und Neuladen** (Aufgabe 6): Der Knopf „Log“ zeigt jeden Eintrag mit allem, was gelesen und geschrieben wurde. „Check that nothing was changed“ rechnet alle Prüfsummen nach und nennt den ersten Eintrag, der nicht passt. Nach dem Neuladen geht es dort weiter, wo du warst, auch bei eigenen Fehlern. „Start over“ löscht den Stand und beginnt neu. Gespeichert wird nur in deinem Browser. Lädst du mitten in einer Suche oder Ausführung neu, bist du wieder davor.
- **Läufe speichern und Konten** (Aufgabe 9): „Save“ legt eine Kopie des Laufs ab, die Liste „Saved runs“ steht vor dem Start neben der Firma. Ohne Konto liegt sie in deinem Browser. Anmeldung, Bestätigung per E-Mail, neues Passwort und Abmelden sind gebaut und mit einem lokalen Supabase geprüft, aber noch nie mit einem echten Projekt. Solange die zwei Supabase-Werte fehlen, siehst du davon nichts. Der Weg dorthin steht in `docs/SETUP_SUPABASE.md`.
- **Echte KI-Agenten, vorbereitet** (Aufgabe 10): Mit einem Schlüssel von Anthropic kann ein KI-Modell die Agenten spielen, in beiden Firmen. Der Schlüssel liegt nur auf dem Server, und es gibt Tageslimits. Fällt die KI aus, irrt sie sich oder ist das Limit erreicht, sagt die App das und bietet einen Weg weiter an, zum Beispiel die feste Regel. Geprüft ist das nur mit erfundenen Antworten. Ohne Schlüssel siehst du davon nichts. Der Weg dorthin steht in `docs/SETUP_KI.md`.

## So probierst du es aus

`npm ci`, dann `npm run dev`, dann die angezeigte Adresse öffnen. **Eigener Fehler:** „Try it without an account“, „Run the company“, einen Schritt öffnen, einen Wert ändern, „Run with this mistake“, dann „Open …“ und „This looks wrong“. Danach „See what goes back“, „Rewind …“ und einen der zwei Wege wählen.

**Geführte Geschichte:** „See an example first“, „Run the company“, „Open Shipping“, „This looks wrong“, dann der weiße Knopf unten rechts. Bei „Fix it once.“ wählst du einen der zwei Wege, danach gibst du den Versand frei.

## Was noch nicht geht

- Anmelden geht erst, wenn du ein Supabase-Projekt anlegst (`docs/SETUP_SUPABASE.md`).
- Ein Konto in der App selbst löschen.
- Echte KI-Agenten gehen erst mit einem Supabase-Projekt und einem Schlüssel von Anthropic.
- Eine aufgezeichnete Vorführung mit echter KI gibt es nicht, weil noch keine gelaufen ist.

## Nicht geprüft

Andere Browser als Chromium, ein echtes Handy, Vorleseprogramme und die Geschwindigkeit. Bei den KI-Agenten: ob das Modell die Anweisungen befolgt, wie oft es sich irrt, wie lange ein Lauf dauert und was er wirklich kostet.

## Annahmen

- Verdächtige Schritte sind weiß, nicht rot wie im Film. Rot heißt laut Spezifikation „falsch“, und das ist vor der Prüfung noch offen.
- Zuerst wird zurückgespult, dann behoben, wie es in der Spezifikation steht.
- Die Finance agent-Schritte stehen als drei Kästchen auf der Karte, weil jeder für sich richtig oder falsch sein kann.
- Es wandern keine Punkte dauernd über die Linien wie im Film.
- Nach einer angehaltenen Ausgabe klappt der zweite Versuch in der Demo immer, weil die Agenten festen Regeln folgen. Ein echtes KI-Modell kann auch beim zweiten Mal falsch liegen. Dann kannst du es noch einmal versuchen lassen oder die feste Regel nehmen.
- Limits für die KI: 80 Anfragen pro Besucher und 300 für alle zusammen pro Tag.
- Alle weiteren stehen in `docs/DECISIONS.md`.

## Was du entscheiden solltest

- Willst du echte KI-Agenten? Dann brauchst du einen Schlüssel von Anthropic. Setz dort zuerst eine Ausgabengrenze. Mit den eingestellten Limits sind es höchstens etwa 27 Dollar am Tag. Das ist gerechnet, nicht gemessen, und Wiederholungen können es erhöhen.
- Willst du Konten jetzt schon? Dann brauchst du ein Supabase-Projekt, für fremde Nutzer einen Versanddienst für E-Mails und eine Datenschutzerklärung.
- Ist die Schrift auf der Karte am Handy groß genug? Sie ist dort nur 10 bis 11 Pixel groß, damit die ganze Firma zu sehen ist. Die Liste darunter ist normal lesbar.
- Sollen Verdächtige doch rot sein wie im Film? Das ist eine kleine Änderung in `src/app/story.css`.
