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

Kategorien: grooming, plattformwechsel, hass, drohung, sexuell, selbstgefaehrdung, sonstiges, kein.
Den genauen Wortlaut liefert `GET /safeguard/rubric`, Quelle ist `safeguard-rubric.ts`.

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
- Das Urteil besteht aus Score, Kategorie, Maßnahme, Notiz und „Flag zu breit“:
  - „Verwarnung“ bei Meldungen erzeugt einen normalen Strike.
  - „Sperre“ öffnet den bekannten Bann-Dialog.
- Nach dem Urteil wird der Ausschnitt nach `retentionDays` gelöscht (Cron 03:30). Das Lernbeispiel
  (Kontexttext plus Urteil) bleibt.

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

- Alarm bei Score 5 an den Bereitschaftsdienst: Admin-Benachrichtigungen erreichen die Rolle `admin` bisher nicht.
- Automatisches Schließen von Fällen mit Score 0–1. Bisher entscheidet jeder Fall ein Mensch.
- Stichproben aus nicht gemeldeten Chats. Bewusst weggelassen, weil das gegen „nicht anlasslos lesen“ ginge.
- Fine-Tuning selbst, nur der Export dafür.
- Bilder und Sprachnachrichten. Im Ausschnitt erscheinen sie nur als `[image]` / `[audio]`.
- Namen in Nachrichtentexten werden nicht pseudonymisiert.
- Teil E läuft nur in der Chat-Ansicht, nicht in der Push-Vorschau.
