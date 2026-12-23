# Konten einschalten: vom leeren Supabase-Projekt bis zur Anmeldung

Ohne diese Schritte läuft Postflight weiter, nur ohne Anmeldung. Läufe werden dann im Browser gespeichert.

Geprüft ist alles mit einem lokalen Supabase, samt E-Mails und Links. **Mit einem echten Projekt bei supabase.com ist noch nichts gelaufen.** Die Menüs dort können inzwischen etwas anders heißen.

## 1. Projekt anlegen

1. Auf <https://supabase.com/dashboard> anmelden und **New project** wählen.
2. Einen Namen eingeben, zum Beispiel `postflight`.
3. Ein Datenbank-Passwort erzeugen und im Passwortmanager speichern. Die App braucht es nie.
4. Als Region eine in der EU wählen, zum Beispiel Frankfurt.
5. **Create new project** klicken und warten, bis das Projekt fertig ist.

## 2. Tabelle anlegen

Am einfachsten im Browser:

1. Links **SQL Editor** öffnen und eine neue Abfrage beginnen.
2. Den ganzen Inhalt von `supabase/migrations/20261223020000_saved_runs.sql` hineinkopieren.
3. **Run** klicken. Es darf kein Fehler erscheinen.
4. Dasselbe mit `supabase/migrations/20261223110000_delete_account.sql`. Damit kann jeder sein eigenes Konto löschen. Fragt Supabase wegen einer gefährlichen Anweisung („delete“) nach, bestätigen.
5. Links **Table Editor** öffnen. Dort steht jetzt `saved_runs`. Es darf kein Hinweis erscheinen, dass Row Level Security ausgeschaltet ist.

Oder im Terminal, im Ordner des Repositorys. Das spielt alle Dateien aus `supabase/migrations/` ein:

```
npx supabase@3 login
npx supabase@3 link
npx supabase@3 db push --remote
```

Ohne `--remote` geht der Befehl seit Version 3 an eine Datenbank auf deinem Rechner, nicht an dein Projekt. Vor dem Ändern fragt er nach. Die Vorgabe ist Nein, also mit `y` bestätigen.

Nimm nur einen der beiden Wege. Nach dem Weg über den Browser weiß `db push` nichts von der Tabelle und meldet, dass es sie schon gibt.

## 3. Anmeldung einstellen

Links **Authentication** öffnen.

1. Unter **Sign In / Providers**: **Email** ist eingeschaltet und **Confirm email** auch.
2. Beim Anbieter **Email**: Mindestlänge des Passworts auf **8** stellen. Die App verlangt 8 Zeichen.
3. Unter **URL Configuration**:
   - **Site URL**: die Adresse, unter der die App liegt, mit `/` am Ende, zum Beispiel `https://example.com/postflight/`. Hast du noch keine, trag für heute `http://localhost:5173/` ein und ändere es später.
   - **Redirect URLs**: dieselbe Adresse noch einmal. Zum Ausprobieren am eigenen Rechner zusätzlich `http://localhost:5173/`.

Stimmt die Adresse nicht genau, führen die Links in den E-Mails an die falsche Stelle.

## 4. E-Mails verschicken

Supabase verschickt E-Mails ohne eigenen Mailserver nur zum Ausprobieren: zwei pro Stunde und nur an Adressen aus deinem Supabase-Team (Stand Dezember 2026). Eine Registrierung und ein neues Passwort brauchen das schon auf.

Bevor andere sich anmelden, brauchst du einen eigenen Versanddienst. Dessen Zugangsdaten trägst du unter **Authentication**, **Emails**, **SMTP Settings** ein. Danach sind 30 E-Mails pro Stunde erlaubt, die Zahl lässt sich unter **Rate Limits** ändern. Welcher Dienst es wird, ist deine Entscheidung.

## 5. Die zwei Werte in die App eintragen

1. Im Projekt oben **Connect** öffnen, oder **Project Settings** und dort **API Keys**.
2. Zwei Werte kopieren: die Projekt-URL (`https://….supabase.co`) und den **Publishable key** (`sb_publishable_…`).
3. Im Repository `.env.example` nach `.env` kopieren und eintragen:

```
VITE_SUPABASE_URL=https://DEIN-PROJEKT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_…
```

Diese zwei Werte sind im Browser sichtbar, das ist so vorgesehen. Was jemand sehen darf, entscheidet die Datenbank. Der **Secret key** (`sb_secret_…`) darf nie hier stehen. Trägst du ihn aus Versehen ein, bricht der Build mit einer Meldung ab.

`.env` wird nicht ins Repository übernommen. Baut später ein Dienst die App, müssen die zwei Werte dort eingetragen werden.

## 6. Ausprobieren

1. `npm ci`, dann `npm run dev`, dann die angezeigte Adresse öffnen.
2. Auf der Startseite stehen jetzt **Create account** und **Sign in**.
3. **Create account** klicken und deine Adresse eingeben. Es muss die Adresse sein, mit der du bei Supabase angemeldet bist.
4. Den Link in der E-Mail öffnen. Du landest angemeldet bei „Pick a company.“.
5. **Run the company**, dann **Save**. Es erscheint „Saved in your account.“
6. In Supabase im **Table Editor** steht jetzt eine Zeile in `saved_runs`.
7. Abmelden, dann **Forgot your password?** ausprobieren.

## Wenn etwas nicht geht

| Was du siehst | Woran es liegt |
|---|---|
| Kein „Sign in“ auf der Startseite | Einer der zwei Werte fehlt, oder die App wurde danach nicht neu gestartet oder gebaut. |
| „We cannot send an email to this address yet.“ | Ohne eigenen Versanddienst gehen E-Mails nur an dein Team, siehe Schritt 4. |
| „Too many emails for now.“ | Das Limit für E-Mails ist erreicht. Später noch einmal versuchen. |
| Der Link führt auf eine falsche Seite | **Site URL** oder **Redirect URLs** stimmen nicht, siehe Schritt 3. |
| „This link does not work any more.“ | Der Link ist zu alt oder wurde schon benutzt. Manche Mailprogramme öffnen Links vorab. |
| „Not saved.“ | Die Tabelle fehlt, siehe Schritt 2, oder es gibt keine Verbindung. |

## Gut zu wissen

- Jeder sieht nur seine eigenen Läufe. Das prüft die Datenbank selbst, nicht nur die App.
- Ein Konto fasst 100 Läufe mit je höchstens 1 MB. Beide Grenzen stehen in der SQL-Datei.
- Eigene Logs (`Load your own log`) werden nie ins Konto geladen.
- Jeder kann sein Konto in der App selbst löschen (auf die eigene E-Mail-Adresse klicken, „Delete account“), mit Passwort. Du kannst es in Supabase unter **Authentication**, **Users**. Die Läufe werden dabei mitgelöscht.
- Sobald fremde Menschen Konten anlegen, brauchst du eine Datenschutzerklärung.
