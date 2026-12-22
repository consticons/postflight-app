# Konzept und Rechenweg

Hintergrund zu Versprechen, Datenmodell und Demo-Fall. Bei Widerspruch gilt `SPEC.md`.

## 3. Was Film und Website versprechen

Der Ablauf im Film (35 Sekunden, Bilder in `film-bilder/`):

1. „Your agents are at work.“ Agenten arbeiten, alles ist blau, also richtig.
2. „One gets it wrong.“ Ein Schritt wird rot.
3. „The rest build on it.“ Rot breitet sich über Sales, Legal, Finance und Customers aus.
4. „One small mistake. Your whole process breaks.“
5. „Somewhere in here is the mistake.“ Die Firma als Netz aus 145 Stationen und 408 Verbindungen.
6. „Postflight knows who built on what.“
7. „So it walks back.“ Stationen werden geprüft („did its job“) und ausgeschlossen. Ein Zähler läuft von 87 „possible causes“ auf 1.
8. „To the first wrong step.“ Eine Karte zeigt, was der Quote agent getan hat: zwei Punkte „correct“, einer „wrong“.
9. „Fix it once.“ Ein Klick, der Schritt wird blau.
10. „Only what built on it runs again.“ Nur die abhängigen Stationen laufen neu.
11. „Everything is right again.“

Die Zahlen 145, 408 und 87 gehören zum gezeichneten Netz. **In der App müssen alle Zahlen aus echten Daten kommen.**

Jedes Versprechen der Website und was dafür nötig ist:

| Die Website sagt | Dafür nötig | Stufe | Im Kern gezeigt |
|---|---|---|---|
| Record: jeder Schritt wird gespeichert, was er las, entschied und änderte | Log mit Eingaben, Ergebnis, Agent, Zeit | 1 | ja, ohne Zeit und Begründung |
| Einträge kann später niemand ändern | Nur anhängen, jeder Eintrag trägt den Hash des vorigen | 1 | ja, Änderungen fallen auf |
| Connect: jedes Ergebnis kennt seine Herkunft | Graph aus den tatsächlich gelesenen Ergebnissen | 1 | ja |
| Find: jeder Schritt wird gegen seine eigenen Eingaben geprüft, bis einer übrig bleibt | Rückwärtssuche plus Prüfung pro Schritt | 1 mit Regeln, 2 mit KI | ja, mit Regeln |
| Rewind: alles darauf Aufgebaute geht zurück, der Rest bleibt | Neuer Zweig ohne die betroffenen Ergebnisse | 1 | ja |
| Nur Unterschiede werden gespeichert | Gleicher Inhalt wird einmal gespeichert | 1 | ja, pro Ergebnis |
| Run again: nur abhängige Schritte laufen neu | Neu ausführen in Reihenfolge, Unverändertes wiederverwenden | 1 | ja |
| Verschickte E-Mails bleiben verschickt, werden aber aufgelistet | Kennzeichen „verlässt die Firma“ pro Schritt | 1 | ja |
| Ein Mensch bestätigt, bevor sich etwas ändert | Freigabe vor Zurückspulen und vor jedem Versand | 1 | Versand ja, der Rest ist Oberfläche |
| Agenten müssen nicht umgebaut werden, OpenTelemetry genügt | Import vorhandener Traces | 3 | nein |

## 4. So funktioniert es

### Datenmodell

Ein **Schritt** ist eine Arbeit eines Agenten. Er liest Ergebnisse früherer Schritte und schreibt genau ein Ergebnis. Ein Log-Eintrag:

```json
{"seq": 7, "type": "step", "step": "quote", "agent": "Quote agent", "branch": "main",
 "reads": [{"step": "request", "seq": 6, "out": "<hash>"}, {"step": "catalogue", "seq": 1, "out": "<hash>"}],
 "out": "<hash des Ergebnisses>", "external": false, "prev": "<hash des vorigen Eintrags>", "hash": "<eigener hash>"}
```

Die Inhalte liegen getrennt, adressiert über ihren Hash. Für die App kommen dazu: Zeitstempel, Dauer, Anweisung an den Agenten (mit Version), Modell, Kosten und eine kurze Begründung des Agenten.

**Wichtig:** Verbindungen entstehen aus dem, was ein Schritt tatsächlich gelesen hat, nicht aus einem vorher gezeichneten Ablauf. Der Zugriff auf Daten muss deshalb immer über Postflight laufen.

### Finden: der entscheidende Trick

1. Der Mensch zeigt auf ein Ergebnis, das falsch aussieht, etwa die Lieferung.
2. Alles, worauf dieses Ergebnis aufbaut, ist verdächtig. Alles andere ist sofort ausgeschlossen.
3. Jeder verdächtige Schritt wird **nur gegen seine eigenen Eingaben** geprüft, nicht gegen die Wahrheit. Wer aus falschen Eingaben richtig gerechnet hat, hat seine Arbeit getan („did its job“).
4. Falsch ist ein Schritt, dessen Ergebnis nicht zu seinen Eingaben passt. Der erste davon ist die Ursache.
5. Lässt sich ein Schritt nicht prüfen, heißt er **„not sure“**. Er wird nie stillschweigend entlastet.

Drei Arten der Prüfung, in dieser Reihenfolge:
- **Regel:** „Die Stückzahl im Vertrag muss der im Angebot entsprechen.“ Schnell und verlässlich, aber nur für Felder, die sie wirklich anschaut. Eine Regel muss deshalb jedes Feld prüfen.
- **KI-Prüfer:** Er bekommt Anweisung, Eingaben und Ergebnis des Schritts und sagt, ob das Ergebnis daraus folgt, mit Zitat der Stelle. Er bekommt **nicht** gesagt, dass sich jemand beschwert hat, sonst findet er überall Fehler.
- **Mensch:** Er bestätigt oder widerspricht.

### Zurückspulen und neu ausführen

- Nichts wird gelöscht. Zurückspulen legt einen neuen Zweig an, in dem der falsche Schritt und alle Folgen fehlen. Der alte Verlauf bleibt lesbar.
- Es gibt drei Arten zu beheben: Ergebnis von Hand korrigieren, die Anweisung des Agenten ändern, oder eine Prüfung einbauen, die beim nächsten Mal anhält.
- Danach laufen die Folgeschritte in Reihenfolge neu. Kommt bei einem Schritt dasselbe heraus wie vorher, werden seine Nachfolger wiederverwendet. Das spart Zeit und Modellkosten.
- Schritte, die die Firma verlassen (E-Mail, Versand), warten auf Freigabe. Bereits Verschicktes wird aufgelistet, mit Vorschlag für eine Korrektur-Nachricht.

## 5. Der Demo-Fall

Eine Kundin bestellt per E-Mail **12 boxes**. Im Katalog steht: 10 Stück pro Box. Der Quote agent übersieht die Einheit und schreibt **12 pieces** statt 120. Alle späteren Agenten arbeiten damit richtig weiter: Vertrag, Auftrag, Bonitätsprüfung, Einkauf, Kommissionierung, Versand, Rechnung, Buchhaltung, Bericht. Am Ende beschwert sich die Kundin über eine Box statt zwölf.

Der Fall ist gut, weil der Fehler alltäglich ist, jeder ihn versteht und er sich nur aus den Quellen erkennen lässt.

**Diese Werte liefert der Kern, die App muss sie auch liefern:**

| | Wert |
|---|---|
| Schritte insgesamt | 19 |
| Verdächtig bei Beschwerde über den Versand | 10 |
| Davon entlastet | 9 |
| Ursache | `quote`, Feld `pieces` („expected 120, found 12“) |
| Vom Fehler betroffen, Ursache mitgezählt | 12 |
| Nie berührt | 7 |
| Neu ausgeführt, wenn alles freigegeben ist | 11 |
| Wiederverwendet (Bonität gibt dieselbe Antwort) | 1 |
| Schon verschickt | 2: Auftragsbestätigung und Lieferung |

Stärkster Test: Nach dem Neu-Ausführen steht der neue Zweig bei jedem Schritt genau dort, wo ein Durchlauf ganz ohne Fehler endet.
