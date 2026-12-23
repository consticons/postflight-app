# Echte KI-Agenten einschalten

Dauert etwa 15 Minuten, wenn das Supabase-Projekt aus [SETUP_SUPABASE.md](SETUP_SUPABASE.md) steht und die zwei Werte in `.env` eingetragen sind. Ohne diese Schritte läuft Postflight mit festen Regeln weiter.

**Mit einem echten Schlüssel ist noch nie etwas gelaufen.** Geprüft ist alles nur mit nachgemachten Antworten, und die Menüs der Webseiten können etwas anders heißen.

Du brauchst Node.js ab Version 22.18 (<https://nodejs.org>). Öffne die **Eingabeaufforderung** (Windows-Taste, `cmd`, Enter), nicht die PowerShell, denn die blockiert `npx` manchmal. Dann in den Ordner des Repositorys wechseln:

```
cd /d C:\PFAD\ZU\postflight-app
git checkout claude/night
git pull
npm ci
```

## 1. Schlüssel holen (4 Minuten)

1. Auf <https://platform.claude.com> anmelden.
2. Bei der Abrechnung das **automatische Aufladen ausschalten**. Dann ist beim Guthaben sicher Schluss.
3. Einen API-Schlüssel nur für Postflight anlegen und kopieren. Er wird nur einmal angezeigt.

## 2. Schlüssel in Supabase eintragen (2 Minuten)

Im Dashboard des Projekts **Edge Functions**, dann **Secrets**. Name `ANTHROPIC_API_KEY`, Wert der Schlüssel, speichern.

Er gehört nur hierher: nie in `.env`, nie ins Repository, nie in einen Befehl.

## 3. Zähler anlegen (2 Minuten)

Im **Table Editor** nachsehen. Gibt es `ai_calls` schon, weiter mit Schritt 4. Sonst:

1. Im Terminal `type supabase\migrations\20261223010000_ai_calls.sql | clip` eingeben. Das kopiert die Datei.
2. Im Dashboard **SQL Editor** öffnen, mit Strg+V einfügen und **Run** klicken.

Ohne diese Tabelle antwortet die Funktion nicht, damit nie ungezählt Geld ausgegeben wird.

## 4. Funktion hochladen (4 Minuten)

`DEINE-REF` ist der Teil vor `.supabase.co` in der Adresse deines Projekts.

```
npx supabase@3 login
npx supabase@3 functions deploy agent --remote=DEINE-REF --use-api --no-verify-jwt
```

Fragt `npx`, ob es etwas installieren darf, `y` tippen. `login` öffnet den Browser. Die Frage, ob hochgeladen werden soll, mit Ja beantworten. Docker brauchst du nicht.

## 5. Prüfen (3 Minuten)

```
npm run check:ai
```

Das Skript nennt zuerst die höchstmöglichen Kosten und startet erst, wenn du `j` tippst. Dann spielt es die Bestellgeschichte einmal ganz durch, mit etwa 27 Aufrufen, und zeigt, wie viele Ergebnisse stimmen, wie lange es dauert und was es kostet. Bevor es 2 Dollar überschreiten könnte, bricht es ab. Die zweite Firma prüfst du mit `npm run check:ai -- support`, wieder mit höchstens 2 Dollar.

Danach `npm run dev` starten und die angezeigte Adresse öffnen. Vor dem Start stehen jetzt „Fixed rules“ und „Real AI agents“ zur Wahl.

## Wenn etwas nicht klappt

| Meldung | Was hilft |
|---|---|
| nicht erreichbar | `VITE_SUPABASE_URL` in `.env` prüfen, Schritt 4 wiederholen |
| in `.env` fehlen Werte | Die Datei muss im Ordner des Repositorys liegen und genau `.env` heißen, nicht `.env.txt`. Im Editor mit der Codierung „UTF-8“ speichern, nicht „UTF-8 mit BOM“ |
| keinen Schlüssel | Schritt 2, der Name muss genau stimmen |
| zweimal keine brauchbare Antwort | Meist fehlt die Tabelle (Schritt 3), oder der Schlüssel ist falsch oder ohne Guthaben. Der Grund steht unter **Edge Functions**, `agent`, **Logs** |
| Limit erreicht | Morgen wieder. Der Zähler beginnt um Mitternacht UTC neu, bei uns im Winter um 1 Uhr |

## Limits und Kosten

- Pro Tag gehen höchstens **100 Aufrufe** hinaus, je Besucher höchstens 80. Das sind etwa drei Durchläufe. Dein Prüfskript zählt mit. Ändern kannst du das mit den Secrets `AI_CALLS_PER_DAY` und `AI_CALLS_PER_VISITOR`.
- Gerechnet, nicht gemessen: Ein Aufruf kostet höchstens etwa 9 Cent, 100 also höchstens etwa 9 Dollar am Tag (`claude-opus-5-6`, Preise vom Dezember 2026). Wiederholt die Funktion einen Aufruf oder springt ein Ersatzmodell ein, kann es mehr werden. Normalerweise sollte es viel weniger sein, das Prüfskript zeigt es dir.
- Ein anderes Modell trägst du als Secret `AI_MODEL` ein. Vorbereitet ist nur Opus, andere sind nicht geprüft.
- **Ausschalten:** das Secret `ANTHROPIC_API_KEY` löschen.

## Gut zu wissen

- An die KI gehen nur die Schritte der beiden Beispielfirmen, nie eigene Logs.
- Von der Internetadresse eines Besuchers wird nur eine Prüfsumme gespeichert, die jeden Tag anders ist. Wer sich ein WLAN teilt, teilt sich auch das Limit.
- `claude-opus-5-6` verlangt, dass Anthropic Anfragen 30 Tage aufbewahren darf.
