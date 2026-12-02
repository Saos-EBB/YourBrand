# Schutz-Moderation (Modul `safeguard`)

Stand: 2026-12-01, Branch `feat/safeguard`.

Schützt Minderjährige und als schutzbedürftig markierte User, **ohne Chats anlasslos mitzulesen**.
Eine Liste von Flag-Wörtern und -Sätzen (Dog Whistles, Grooming-Muster, Drohungen …) markiert
Stellen. JEV, ein lokaler Klassifizierer, stuft den Kontext von 0 bis 5 ein. Danach entscheidet
ein Mod. Aus den Urteilen der Mods lernt JEV.

## Die drei Teile, je Mandant einzeln schaltbar

| Teil | Schalter | Was passiert | Liest Chats? |
|---|---|---|---|
| **A** öffentlich | `public` | Profil-Freitexte (Nickname, Bio, Stadt) und Aushänge (Titel, Text, Straße) werden beim Speichern gegen die Flags geprüft. Ein Fall entsteht nur bei Treffer. | nein |
| **B** Meldungen | `reports` | Bei jeder Meldung wird der Ausschnitt um die gemeldete Nachricht (±15 Nachrichten) zum Fall. Treffer zählen nur bei der gemeldeten Person. Meldungen ohne Nachricht: Nickname und Bio. | nur nach Meldung, nur der Ausschnitt |
| **E** Schutzhinweis | `nudge` | Minderjährige und Schutzbedürftige bekommen die `nudge`-Flags. **Der Browser** prüft eingehende Nachrichten und zeigt einen Hinweis mit „Melden“ und „Hilfe holen“ (116 111 / 147 / 147). | nein, der Server erfährt nichts, bis gemeldet wird |

```jsonc
// tenants/<slug>/tenant.json
"modules": { "safeguard": true },
"safeguard": {
  "public": true,        // Teil A
  "reports": true,       // Teil B
  "nudge": false,        // Teil E
  "evaluator": "jev",    // "none" = ohne KI, Fälle gehen direkt in die Queue
  "retentionDays": 90    // Chat-Ausschnitte nach dem Urteil löschen nach … Tagen
}
```

Jede Kombination ist erlaubt (nur A+E, nur B …). Ohne `modules.safeguard` ist alles aus:
keine Routen (404), kein Tab im Admin, kein Hinweis im Chat. In keinem Tier ist das Modul Standard.

## Ablauf

```
Profil/Aushang gespeichert ──(Treffer)──┐
Meldung erstellt ───────────────────────┼─> Fall (safeguard_cases) ─> JEV-Queue ─> Score 0–5
                                        │                                           │
Browser: nudge-Treffer ─> "Melden" ─────┘                     Admin › Schutz: Mod-Urteil
                                                                         │
                               Lernbeispiel (safeguard_labels) <─────────┘ (+ Verwarnung/Sperre)
```

Kopplung: Moderation und Profil/Aushang senden Events (`moderation.report.created`,
`content.public.saved`). Den Chat-Ausschnitt holt das Modul über den Vermittler
`ModuleBroker.messageContext()`. Kein Modul importiert ein anderes direkt.

## Einstufung (Rubrik)

| Score | Bedeutung |
|---|---|
| 0 | harmlos, Treffer ist Fehlalarm |
| 1 | grenzwertig, kein Handlungsbedarf |
| 2 | unangemessen, Hinweis reicht |
| 3 | klarer Verstoß, Verwarnung |
| 4 | schwerer Verstoß, Sperre prüfen |
| 5 | akute Gefahr für eine Person, sofort handeln |

Kategorien:

| Kategorie | Bedeutung |
|---|---|
| `grooming` | Annäherung an Minderjährige |
| `plattformwechsel` | Drängen auf andere Apps |
| `hass` | Abwertung von Gruppen: Herkunft, Hautfarbe, Religion, Geschlecht, Sexualität, Behinderung, auch gegen Deutsche |
| `extremismus` | Codes, Parolen, Terror-Verherrlichung, **egal welcher Richtung**: rechts, links, islamistisch |
| `belaestigung` | Mobbing, Aufforderung zum Suizid |
| `drohung` | inklusive Doxxing und Sextortion |
| `sexuell` | sexuelle Belästigung |
| `selbstgefaehrdung` | wird nie bestraft |
| `sonstiges` | anderer Verstoß |
| `kein` | kein Verstoß |

Hinter jedem Treffer bekommt JEV die Bedeutung des Flags mit („kann bedeuten: …“). So kann es auch
Codes einordnen, die es nicht kennt.
Den genauen Wortlaut liefert `GET /safeguard/rubric`, Quelle ist `safeguard-rubric.ts`.

## Mitgelieferte Flag-Liste

34 Flags in `flags/*.json`. Quellen:
[KAS – Rechtsextreme Codes](https://www.kas.de/de/web/extremismus/rechtsextremismus/rechtsextreme-codes),
[bpb – Zahlencodes](https://www.bpb.de/themen/rechtsextremismus/dossier-rechtsextremismus/500822/zahlencodes/),
Verfassungsschutz-Broschüren (Sachsen-Anhalt 4. Aufl. 2026, Rheinland-Pfalz, Bund 2022) und die
[ADL Hate Symbols Database](https://www.adl.org/resources/hate-symbols/search). Zum Testen, ob Flags
zu breit sind, eignet sich der Datensatz
[Silent Signals](https://huggingface.co/datasets/SALT-NLP/silent_signals) (CC-BY-SA 4.0).

Mehrdeutige Codes wie `88`, `18` oder `100 %` sind nie allein ein Flag. Sie zählen nur zusammen mit
einem Gruß („Grüße 88“). Preise, Uhrzeiten, Höhenangaben und Hausnummern sind ausgenommen. Das prüft
`safeguard-flags-corpus.spec.ts`:
- 22 Umgehungsversuche (Leetspeak, Sperrschrift, kyrillische Buchstaben) müssen treffen.
- 48 Alltagssätze dürfen nicht treffen.
- Drei Grenzfälle treffen absichtlich, etwa „ACAB hab ich gesehen, was heißt das?“. Dort entscheidet
  JEV bzw. der Mod im Kontext.

## Flags erweitern

Die Flags liegen in `backend/src/modules/core/safeguard/flags/*.json`, eine Datei je Kategorie.

```json
{
  "id": "grooming.geheimhaltung",
  "category": "grooming",
  "lang": ["de", "en"],
  "match": "regex",
  "patterns": ["(unser|unsere)\\s+(kleines\\s+)?geheimnis"],
  "weight": 4,
  "parts": ["public", "reports", "nudge"],
  "note": "Warum das Flag existiert",
  "examples": { "hit": ["das bleibt unser kleines geheimnis"], "miss": ["das geheimnis des erfolgs"] }
}
```

- `match`: `word` (ganzes Wort), `phrase` (Wortfolge) oder `regex` (Groß/klein egal, Unicode).
- Texte werden vorher normalisiert: Unicode NFKC, unsichtbare Zeichen raus, kyrillische und griechische
  Doppelgänger, Leetspeak (`1` → `i`, `3` → `e`, …), gesperrte Schrift (`s e x`), gedehnte Buchstaben.
  Geprüft wird gegen den normalisierten und gegen den nur kleingeschriebenen Text, damit `1488` trotz
  Leet-Umwandlung trifft.
- `examples` sind **Pflicht**. Beim Start muss jedes `hit` treffen und kein `miss`. Sonst startet das
  Backend nicht und nennt alle Fehler auf einmal. Bei doppelten `id`s ebenso.
- `parts` legt fest, wo ein Flag greift. Für `nudge` nur Muster nehmen, die man Kindern ohne Schaden
  zeigen kann, denn die Liste geht an den Browser.
- Eigene Flags je Mandant stehen in `tenants/<slug>/safeguard-flags.json` als
  `{ "add": [ …Flags… ], "disable": ["hass.echo-klammern"] }`.
- Die Statistik im Admin-Tab zeigt Flags, die zu oft Fehlalarm geben (ab 5 Fällen und mindestens
  80 % harmlos oder „zu breit“). Solche Flags anpassen oder abschalten.

## JEV (Bespoke Nimble 9B)

Lokaler Klassifizierer hinter `llama-server` mit OpenAI-kompatibler API, wie in instantJobbot
(`config/llama-models.ini`, Preset `nimble-9b-vulkan`). Jeder Aufruf beantwortet ein Feld mit einem
Buchstaben: erst `schwere`, dann `kategorie`. Antwortet JEV nicht, wird der Job zweimal wiederholt.
Danach steht der Fall auf `failed` und geht trotzdem in die Queue.

```
SAFEGUARD_LLM_HOST=http://127.0.0.1:8089     # leer = ohne KI
SAFEGUARD_LLM_MODEL=nimble-9b-vulkan
SAFEGUARD_LLM_TIMEOUT_MS=180000              # erster Aufruf lädt das Modell
```

- **Speicher:** etwa 9,5 GB RAM, läuft nicht neben Gemma. Mit `--models-max 1` und
  `--sleep-idle-seconds` gibt llama-server den Speicher im Leerlauf frei.
- **Dauer** (Laptop, Vulkan-iGPU, 2026-12-01): 45–70 s pro Fall für zwei Felder. Der Worker bewertet
  Fälle einzeln nacheinander (`concurrency: 1`). Für Meldungen reicht das; bei großem Volumen braucht
  es eine GPU.
- **Smoketest** am 2026-12-01 mit Nimble Q8:

  | Fall | Erwartet | Ergebnis |
  |---|---|---|
  | Grooming-Chat mit 14-Jähriger | hoch | 4 / grooming |
  | „sag das niemandem“ bei Überraschungsparty | 0–1 | 0 |
  | „14/88“ in der Bio | 3–4 | 2 / hass (zu niedrig) |

  Genau solche Abweichungen korrigiert das Lernen aus Mod-Urteilen.

### Lernen aus Mod-Urteilen

Nimble lässt sich auf dem Laptop nicht sinnvoll nachtrainieren. Deshalb in drei Stufen:

1. **Beispiele im Prompt.** Einmal am Tag wählt der Worker bis zu 8 Urteile, bei denen JEV am
   weitesten danebenlag, höchstens 2 je Kategorie. Sie kommen in den festen Prompt-Anfang. Der bleibt
   bis zum nächsten Tag gleich und damit im Cache.
2. **Messen.** Admin › Schutz › Treffsicherheit zeigt die Übereinstimmung mit den Mods über 90 Tage
   (exakt, ±1, mittlere Abweichung) und die Fehlalarme je Flag.
   `npm run safeguard:bench [-- --limit 200 --with-examples]` lässt JEV alle Labels neu bewerten und
   gibt eine Verwechslungsmatrix aus.
3. **Export für Fine-Tuning.** Der Owner lädt die Labels als JSONL herunter, im selben Prompt-Format
   wie im Betrieb. Damit lässt sich später auf einer gemieteten GPU ein LoRA trainieren.

## Mod-Queue (Admin › Schutz)

Admins und Owner sehen die Queue, nur der Owner exportiert Labels.

- Die Liste zeigt **keinen Inhalt**, nur Quelle, Flags, JEV-Score und Nickname. Sie ist sortiert nach
  JEV-Score, Gewicht und Alter.
- Öffnet jemand einen Fall, steht das im Audit-Log (`safeguard.case.view`). Ebenso Urteile
  (`safeguard.case.decide`) und Export (`safeguard.labels.export`).
- Im Ausschnitt heißt die gemeldete Person „A“, das Gegenüber „B“, Dritte „X“. Namen, die im
  Nachrichtentext stehen, bleiben stehen.
- Das Urteil besteht aus Score, Kategorie, Maßnahme, Inhalt entfernen, Notiz und „Flag zu breit“.
  Die Maßnahmen stehen im nächsten Abschnitt.
- Nach dem Urteil wird der Ausschnitt nach `retentionDays` gelöscht (Cron 03:30). Das Lernbeispiel
  (Kontexttext plus Urteil) bleibt.

## Maßnahmen: abgestuft statt sofort sperren

Code: `safeguard-sanctions.ts`. Der Mod wählt eine Stufe. Das Modul schlägt eine vor, abhängig von
der JEV-Stufe und der Vorgeschichte der Person.

| Stufe | Maßnahme | Vorgeschlagen ab |
|---|---|---|
| 0 | Verwarnung (Strike, Benachrichtigung mit Grund) | Score 2–3 beim ersten Mal |
| 1 | Sperre 24 Stunden | |
| 2 | Sperre 7 Tage | Score 4 beim ersten Mal |
| 3 | Sperre 30 Tage | |
| 4 | dauerhafte Sperre | Score 5 (Grooming, Sextortion, akute Drohung) |

- **Vorgeschichte:** Jede Verwarnung oder Sperre der letzten 12 Monate hebt den Vorschlag um eine
  Stufe. Ein früherer dauerhafter Bann zählt doppelt.
- **Inhalt entfernen** ist unabhängig von der Stufe:
  - Chat-Nachricht ausblenden, für beide Seiten.
  - Bio oder Ortsangabe leeren.
  - Nickname durch „nutzer-xxxxxxxx“ ersetzen.
  - Aushang löschen.

  Das läuft über den Vermittler (`ModuleBroker.removeContent`). Ist ein Modul aus, steht der Hinweis
  im Ergebnis.
- **Benachrichtigung:** Die Person erfährt Maßnahme und Grund aus der Kategorie, zum Beispiel
  „Verstoß gegen die Community-Regeln: Hass oder Abwertung von Gruppen“. Stufe und Mod-Notiz sieht sie
  nicht.
  - Sperren laufen über die Nutzerverwaltung, mit Benachrichtigung, Mail und Audit.
  - Der Grund steht auf Deutsch, auch in den anderen Sprachen der App.
- **Selbstgefährdung wird nie bestraft.** Statt der Stufen zeigt der Tab Hilfenummern, das Backend
  lehnt Maßnahmen ab.
- **Prüfung vor dem Speichern:** Ist die Person schon gesperrt, ist sie Owner, oder versucht ein Admin
  einen anderen Admin zu sperren, wird der Fall gar nicht erst geschlossen.

### Vorschlag für die AGB: Umgangsregeln

Die AGB (`frontend/app/(public)/agb/page.tsx`) enthalten bisher keine Verhaltensregeln. Der folgende
Entwurf passt zu den Stufen oben. Bitte juristisch prüfen lassen, bevor er online geht.

> **§ X Umgang miteinander**
>
> (1) Wir stehen für einen respektvollen Umgang und den Schutz aller Nutzerinnen und Nutzer,
> besonders von Kindern, Jugendlichen und schutzbedürftigen Menschen.
>
> (2) Nicht erlaubt sind insbesondere:
> a) Hass und Abwertung von Menschen wegen Herkunft, Hautfarbe, Religion, Geschlecht, sexueller
> Orientierung, Behinderung oder Weltanschauung;
> b) extremistische Inhalte jeder politischen oder religiösen Richtung, darunter Kennzeichen
> verbotener Organisationen, Codes und Parolen sowie die Verherrlichung von Gewalt oder Terror;
> c) Beleidigung, Mobbing, Bedrohung, Einschüchterung und die Aufforderung zur Selbstverletzung;
> d) das Veröffentlichen oder Androhen der Veröffentlichung persönlicher Daten oder intimer Bilder;
> e) sexuelle Belästigung und jede sexualisierte Ansprache von Minderjährigen;
> f) Versuche, Minderjährige zur Geheimhaltung, zu Treffen, zum Senden von Bildern oder zum Wechsel
> auf andere Dienste zu bewegen.
>
> (3) Bei Verstößen können wir Inhalte entfernen und je nach Schwere und Wiederholung eine
> Verwarnung aussprechen oder das Konto für 24 Stunden, 7 Tage, 30 Tage oder dauerhaft sperren.
> Schwere Verstöße, insbesondere gegen Minderjährige, führen ohne vorherige Verwarnung zur
> dauerhaften Sperre. Strafbare Inhalte können wir den Behörden melden.
>
> (4) Zur Durchsetzung prüfen wir öffentlich sichtbare Inhalte automatisch auf Hinweise auf Verstöße
> und werten gemeldete Unterhaltungen in einem begrenzten Ausschnitt aus. Jede Maßnahme entscheidet
> ein Mensch. Gegen eine Maßnahme kannst du über [Kontakt] Widerspruch einlegen.

## Begründung und Widerspruch (DSA, DSGVO)

Die Seite **`/entscheidungen`** ist eine öffentliche Route. Gesperrte Personen kommen an keine App-Seite heran, deshalb liegt sie nicht unter `(app)`. Sie ist nur aktiv, wenn das Modul `safeguard` für den Mandanten an ist.

| Pflicht | Umsetzung |
|---|---|
| Begründung, Art. 17 DSA | `GET /safeguard/decisions(/:id)` liefert: Maßnahme, Dauer, ob Inhalt entfernt wurde, Grund (verbindlich auf Deutsch), Grundlage (Nutzungsbedingungen), wie erkannt (Meldung oder automatische Prüfung), dass automatische Mittel geholfen haben und ein Mensch entschieden hat, die eigenen betroffenen Inhalte, die Widerspruchsfrist und die anderen Rechtsbehelfe (Streitbeilegung nach Art. 21, Gericht). |
| Widerspruch, Art. 20 DSA | `POST /safeguard/decisions/:id/appeal`: kostenlos, 6 Monate lang, einmal pro Entscheidung. Admins entscheiden unter Admin › Schutz › Widersprüche. Wer den Fall entschieden hat, darf den Widerspruch nicht prüfen (Ausnahme: Owner). Die Antwort an die Person ist Pflicht. |
| Meldende Person, Art. 16 (5) DSA | Sie bekommt eine Benachrichtigung, ob gehandelt wurde. Den Namen der gemeldeten Person erfährt sie nicht. |
| DSGVO | Die Person sieht nur ihre eigenen Inhalte, nichts vom Gegenüber. Der Ausschnitt bleibt erhalten, solange ein Widerspruch offen ist. Ein entfernter Profiltext wird nur bis zum Ende der Frist für eine Wiederherstellung aufbewahrt. Der Widerspruchstext wird `retentionDays` nach der Entscheidung gelöscht. |

**Auch Sperren und Verwarnungen außerhalb der Schutz-Moderation.** Gemeint sind Strikes aus:
- der Nutzerverwaltung,
- der Meldungs-Queue,
- der automatischen Sperre nach mehreren Meldungen.

Sie erscheinen ebenfalls auf `/entscheidungen`. Als Grund gilt der Freitext, den das Team eingegeben hat. Den gibt es nur auf Deutsch, darauf weist die Seite hin. Bei der automatischen Sperre steht ehrlich dabei, dass kein Mensch entschieden hat; über den Widerspruch entscheidet aber einer.

Beim Widerspruch wird eine Kopie der Entscheidung im Widerspruch gespeichert (`s_*`-Spalten). So bleibt die Begründung sichtbar, auch wenn der Strike beim Aufheben gelöscht wird.

Die Sperre wird nur aufgehoben, wenn genau dieser Strike die aktuelle Sperre ist. Ist die Person inzwischen aus anderem Grund gesperrt, bleibt die Sperre bestehen, und der Admin sieht einen Hinweis.

Alle Sperr- und Verwarnungs-Benachrichtigungen verlinken jetzt auf die Begründung. Verwarnungen aus der Nutzerverwaltung und der Meldungs-Queue lösen jetzt überhaupt erst eine Benachrichtigung aus; vorher erfuhr die Person nichts davon.

Voraussetzung: Das Modul `safeguard` ist für den Mandanten an. Ohne das Modul gibt es keine Seite und keinen Widerspruch im System.

**Auch abgelehnte Bilder und Sprachaufnahmen** (Admin › Medien). Was ein Admin mit Grund abgelehnt hat, steht ebenfalls auf `/entscheidungen` und lässt sich anfechten. Nicht dazu zählen:
- ersetzte Fotos,
- Dateien, die sich nicht verarbeiten ließen.

Die haben zwar auch den Status „rejected“, sind aber keine Entscheidung.

Wird der Widerspruch aufgehoben:
- Das Medium wird freigegeben.
- Ein Profilbild wird wieder gesetzt, wenn die Person seitdem kein neues hochgeladen hat.

Die Entscheidung bleibt danach mit Antwort sichtbar, weil Grund, Datum und Prüfer beim Widerspruch kopiert werden.

**Widerspruch erfolgreich (aufgehoben).** Dann passiert Folgendes:
- Die Sperre wird aufgehoben.
- Der Strike wird gelöscht und zählt nicht mehr für die Stufenleiter.
- Der entfernte Inhalt wird wiederhergestellt:
  - Chat und Aushang: weich gelöscht, deshalb wiederherstellbar.
  - Bio und Ort: werden nur zurückgeschrieben, wenn das Feld noch leer ist.
  - Nickname: wird nur zurückgeschrieben, wenn er noch frei ist.
  - Wurde eine Chat-Nachricht inzwischen endgültig gelöscht, geht es nicht mehr; der Admin sieht einen Hinweis.
- Optional bekommt der Fall eine korrigierte Stufe. Die fließt als Lernbeispiel an JEV.

**Gesperrte Personen.** Login und Refresh bleiben für sie gesperrt. Mit richtigem Passwort liefert der Login trotzdem eine 403-Antwort, die zusätzlich einen `appealToken` enthält:
- Gültig 1 Stunde.
- Signiert mit einem eigenen Schlüssel (`JWT_SECRET + ':appeal'`).
- Wird nur vom `JwtAllowBannedGuard` angenommen; der normale `JwtGuard` lehnt ihn ab.
- Er öffnet ausschließlich die drei `decisions`-Routen.

Die Login-Seite speichert das Token in `sessionStorage` und verlinkt auf `/entscheidungen`. Wer während einer Sitzung gesperrt wird, findet den Link auf dem Sperrbildschirm.

**Sprachen.** Verbindlich ist die deutsche Fassung, alles andere ist eine Übersetzung. So ist das umgesetzt:
- Auf `/entscheidungen` steht in jeder anderen Sprache ein Hinweis darauf. Ein Knopf blendet die deutsche Fassung ein.
- Zusätzlich steht der deutsche Grund wörtlich neben dem übersetzten.
- Benachrichtigungen speichern keinen deutschen Text, sondern Verweise (`i18n:safeguardReasons.hass`). Die App übersetzt sie in die gewählte Sprache.
- Sperrgrund in der Nutzerverwaltung, Sperr-Mail und Antworten des Teams bleiben deutsch.
- Die Rechtsseiten (AGB, Datenschutz, Impressum) gibt es nur auf Deutsch, deshalb brauchen sie keinen Hinweis.

## DSA-Transparenzdatenbank (Art. 24 Abs. 5)

Online-Plattformen melden ihre Begründungen an die Datenbank der EU-Kommission. Kleinst- und Kleinunternehmen sind nach Art. 19 DSA davon ausgenommen. Deshalb ist die Meldung standardmäßig aus.

**Einschalten:**
1. Plattform bei der Kommission registrieren. Der Digital Services Coordinator (in Deutschland die Bundesnetzagentur) gibt zuerst Zugang zur Sandbox, später zur Produktion.
2. In `tenants/<slug>/tenant.json` setzen: `"safeguard": { "transparencyDb": true, "territorialScope": ["DE", "AT"] }`.
3. In `.env` den `DSA_TRANSPARENCY_TOKEN` eintragen, für die Sandbox zusätzlich `DSA_TRANSPARENCY_URL`.

**Was gemeldet wird.** Alle 10 Minuten sammelt ein Job die neuen Entscheidungen der letzten 30 Tage:
- Fälle der Schutz-Moderation mit Sperre oder entferntem Inhalt.
- Vom Team abgelehnte Bilder und Sprachaufnahmen.
- Sperren aus Nutzerverwaltung, Meldungs-Queue und automatischer Sperre.
- Verwarnungen schränken nichts ein und werden nicht gemeldet.
- Strikes erst nach 10 Minuten: Gehört der Strike zu einem Fall der Schutz-Moderation, meldet der Fall, nicht der Strike.

**Keine Personendaten.** Die Meldung enthält:
- Maßnahme mit Enddatum
- Kategorie (z. B. Hass → `ILLEGAL_OR_HARMFUL_SPEECH` mit `KEYWORD_HATE_SPEECH`)
- Grundlage: Nutzungsbedingungen, mit Link auf `/agb`
- Daten von Inhalt und Entscheidung
- Herkunft (Meldung nach Art. 16 oder freiwillig)
- Automatisierung

Sie enthält nicht: Namen, Nutzer-IDs, Inhalte oder den Freitext des Teams, denn der kann Namen enthalten. Kennung (`puid`) ist `case-<id>` bzw. `strike-<id>`.

**Fehler.**
- 401, 5xx oder Netzwerk: neuer Versuch mit wachsendem Abstand, höchstens 10-mal.
- Inhaltlich abgelehnt (422): kein neuer Versuch. Der Owner sieht die Meldung unter Admin › Schutz › Treffsicherheit und kann sie nach einer Korrektur neu senden. Sie wird dann neu aufgebaut.
- Schon vorhanden (doppelte `puid`): gilt als gesendet.

Eine aufgehobene Entscheidung wird in der Datenbank nicht zurückgenommen. Die API bietet dafür nichts an.

## Datenschutz: Bausteine für DSFA und Datenschutzerklärung

**Rechtsgrundlage.** Schutz Minderjähriger und Durchsetzung der Nutzungsbedingungen, Art. 6 (1) f
DSGVO. Bei Meldungen zusätzlich Art. 16 DSA (Melde- und Abhilfeverfahren). Teil E verarbeitet nichts
auf dem Server. Die Abwägung macht der Mandant als Verantwortlicher.

**Datenminimierung.**
- Kein anlassloses Lesen von Chats.
- Chat-Inhalte nur nach Meldung und nur ±15 Nachrichten.
- KI lokal, keine Weitergabe an Dritte.
- Ausschnitte mit Löschfrist.
- Jeder Zugriff wird protokolliert.

**Textbaustein Datenschutzerklärung** (Vorschlag, juristisch prüfen lassen):

> Öffentlich sichtbare Texte (Profilangaben, Aushänge) prüfen wir beim Speichern automatisch auf
> Begriffe, die auf Gefährdung von Kindern, Hass oder Drohungen hindeuten. Bei einem Treffer
> bewertet ein auf unserem eigenen Server laufendes KI-Modell den Text, danach entscheidet ein
> Mensch. Wird eine Chat-Nachricht gemeldet, sieht unser Moderationsteam die gemeldete Nachricht
> und bis zu 15 Nachrichten davor und danach. Diese Ausschnitte löschen wir [90] Tage nach der
> Entscheidung. Private Chats lesen wir ohne Meldung nicht. Minderjährigen zeigt die App bei
> verdächtigen Nachrichten einen Hinweis an; diese Prüfung findet nur auf ihrem Gerät statt.

## Nicht gebaut

- Ohne Modul `safeguard` gibt es keine Begründungsseite und keinen Widerspruch im System, auch nicht für Sperren aus der Nutzerverwaltung.
- Alarm bei Score 5 an den Bereitschaftsdienst: Admin-Benachrichtigungen erreichen die Rolle `admin` bisher nicht.
- Automatisches Schließen von Fällen mit Score 0–1. Bisher entscheidet jeder Fall ein Mensch.
- Stichproben aus nicht gemeldeten Chats. Bewusst weggelassen, weil das gegen „nicht anlasslos lesen“ ginge.
- Fine-Tuning selbst, nur der Export dafür.
- Bilder und Sprachnachrichten. Im Ausschnitt erscheinen sie nur als `[image]` / `[audio]`.
- Namen in Nachrichtentexten werden nicht pseudonymisiert.
- Teil E läuft nur in der Chat-Ansicht, nicht in der Push-Vorschau.
