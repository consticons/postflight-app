# Echte KI-Agenten einschalten

Ohne diese Schritte läuft Postflight mit festen Regeln weiter. **Mit einem echten Schlüssel ist noch nie etwas gelaufen**, geprüft ist alles nur mit nachgemachten Antworten. Plane beim ersten Mal also Zeit zum Ausprobieren ein.

Voraussetzung: Das Supabase-Projekt für Postflight gibt es schon, und die App kennt `VITE_SUPABASE_URL` und `VITE_SUPABASE_PUBLISHABLE_KEY`.

## 1. Schlüssel holen und Ausgaben begrenzen

1. Auf <https://platform.claude.com> anmelden.
2. Dort ein monatliches Ausgabenlimit einstellen. Das ist die wichtigste Sicherung, denn jeder Besucher löst Aufrufe aus, die du bezahlst.
3. Einen API-Schlüssel anlegen, am besten nur für Postflight. Er wird nur einmal angezeigt.

Der Schlüssel gehört nur zu Supabase, nie in dieses Repository und nie in eine Variable, die mit `VITE_` beginnt. Alles mit `VITE_` landet im Browser.

## 2. In Supabase eintragen

Im Dashboard des Projekts unter **Edge Functions**, dann **Secrets**:

| Name | Wert |
|---|---|
| `ANTHROPIC_API_KEY` | der Schlüssel |
| `AI_CALLS_PER_VISITOR` | freiwillig, Aufrufe pro Besucher und Tag, sonst 80 |
| `AI_CALLS_PER_DAY` | freiwillig, Aufrufe aller Besucher pro Tag, sonst 300 |
| `AI_MODEL` | freiwillig, sonst `claude-opus-5-6` |

## 3. Datenbank und Funktion hochladen

Im Ordner des Repositorys:

```
npx supabase login
npx supabase link
npx supabase db push
npx supabase functions deploy agent
```

`db push` legt die Tabelle für die Limits an. Ohne sie antwortet die Funktion nicht, damit nie ungezählt Geld ausgegeben wird.

## 4. Prüfen

1. `https://DEIN-PROJEKT.supabase.co/functions/v1/agent` im Browser öffnen. Dort muss `{"ready":true}` stehen.
2. In der App steht vor dem Start jetzt „Fixed rules“ und „Real AI agents“ zur Wahl.
3. „Real AI agents“ wählen, die Firma laufen lassen und die Geschichte bis zum Ende durchgehen.
4. In Supabase unter **Table Editor**, `ai_calls`, zählt die Zahl mit.

## Kosten

Ein Durchlauf mit eigenem Fehler braucht ungefähr 40 Aufrufe. Was ein Aufruf wirklich kostet, ist nicht gemessen. Gerechnet mit den Preisen vom Dezember 2026 (4 Dollar je Million Token hinein, 20 Dollar heraus) und der größten erlaubten Antwort sind es höchstens etwa 9 Cent, mit 300 Aufrufen also höchstens etwa 27 Dollar am Tag. Wiederholt die Funktion einen Aufruf oder springt ein Ersatzmodell ein, kann es mehr werden. Normalerweise sollte es deutlich weniger sein.

## Ausschalten

Das Secret `ANTHROPIC_API_KEY` löschen. Die App bietet dann nur noch die festen Regeln an.

## Gut zu wissen

- Gesendet werden nur die Schritte der beiden Beispielfirmen. Eigene Logs gehen nie an die KI.
- Von der Internetadresse eines Besuchers wird nur eine Prüfsumme gespeichert, die jeden Tag anders ist. Beim nächsten Aufruf nach einer Woche wird sie gelöscht. Wer sich ein Büro oder WLAN teilt, teilt sich auch das Limit.
- `claude-opus-5-6` verlangt, dass Anthropic Anfragen 30 Tage aufbewahren darf.
