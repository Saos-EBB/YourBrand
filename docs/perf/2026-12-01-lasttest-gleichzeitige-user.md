# Lasttest: gleichzeitige User auf einer Maschine (2026-12-01)

**Ergebnis:**

| | **vorher** (`d5c628f`) | **nachher** (`perf/scale-10k`) |
|---|---|---|
| bestanden | **7.000** gleichzeitige User | **22.500** gleichzeitige User |
| knapp durchgefallen | 8.000 | 25.000 |

Das Ziel von 10.000 ist erreicht: p95 20 ms, 0 % Fehler. Das Wunschziel von 50.000 ist auf diesem Laptop nicht
erreichbar.

Technischer Teil zuerst, Erklärung für Nicht-Techniker am Ende.

---

## 1. Technisch

### 1.1 Aufbau

**Maschine:** Laptop Ryzen 7 PRO 5850U (8 Kerne, 16 Threads), 30 GB RAM, NVMe, Fedora 44. Alles läuft auf dieser einen
Maschine: Stack und Lastgenerator.

**Stack:** `docker-compose.loadtest.yml` mit
- nginx-LB auf :3100,
- 5 Backend-Instanzen für schnelle Routen und Sockets,
- 2 heavy- und 2 auth-Instanzen,
- Worker, Postgres/PostGIS, Redis, MinIO,
- 10.000 geseedeten Usern. Die 500 User des Token-Pools haben je 6 Konversationen.

**Generator:** k6 (`grafana/k6`, `--cpus 3`) mit `backend/scripts/loadtest/k6/realistic-mix.js`. Ein virtueller User
ist ein eingeloggter User mit offenem Tab:
- **Seitenaufruf:** 6 Requests, dann ein Socket.IO-Socket, der 5–20 min offen bleibt; danach ein neuer Seitenaufruf.
- **Mischung:** 80 % idle, 20 % aktiv. Aktive User machen alle 3–15 s eine Aktion:
  - Deck,
  - Konversationen,
  - Nachrichten lesen,
  - `send_message`/`typing` über den Socket,
  - Coins, Notifications, Suche, Reload.

**Client-Profil je Stand:**
- **vorher = `heute`:** Polling-Handshake, dann Upgrade auf WebSocket; `/health` alle 30 s, `/profile/me` alle 2 min.
- **nachher = `neu`:** nur WebSocket, keine der beiden Polls. Das entspricht dem Frontend auf dem Branch.

**Bestanden heißt:**
- API: Fehler unter 1 % und p95 unter 500 ms,
- Socket-Connect: Fehler unter 1 % und p95 unter 2 s.

Gemessen wurde mit `k6/compare.sh`: kurze Stufen mit Ramp (mind. 2 min, ~80 neue User/s), 3 min Halten und 1 min
Abbau, danach Eingrenzung zwischen der letzten bestandenen und der ersten durchgefallenen Stufe. Rohdaten liegen unter
`backend/scripts/loadtest/k6/k6-logs/` (nicht im Git). Pro Stufe gibt es `summary.json`, `docker-stats.csv`
(alle 10 s) und `host.csv` (Last, Takt, Temperatur).

### 1.2 Vorher (`d5c628f`, Profil `heute`)

| User | Ergebnis | req/s | API p95 | API-Fehler | Socket-Connect p95 | Socket-Fehler | verlorene Sockets |
|---:|---|---:|---:|---:|---:|---:|---:|
| 2.000 | ✅ | 131 | 16 ms | 0 % | 22 ms | 0 % | 0 |
| 4.000 | ✅ | 261 | 14 ms | 0 % | 25 ms | 0 % | 0 |
| 6.000 | ✅ | 398 | 14 ms | 0 % | 30 ms | 0 % | 0 |
| **7.000** | ✅ | 456 | 14 ms | 0 % | 41 ms | 0 % | 0 |
| 8.000 | ❌ | 536 | **10.004 ms** | **16,7 %** | 4.354 ms | **9,8 %** | **1.847** |

**Warum es bei 8.000 bricht:** Der Engpass war nicht die CPU, sondern zwei Konfigurationsgrenzen.

1. **nginx `worker_connections`:** Image-Default 1024 je Worker. Das nginx-Log zeigt 4.893-mal
   `worker_connections are not enough`. Jeder WebSocket belegt zwei Verbindungen, eine zum Client und eine zum
   Upstream.
2. **Sticky per `hash $remote_addr`:** Der Generator hat eine einzige IP, deshalb landeten **alle** Sockets auf
   **einer** Instanz, ausgerechnet der dev-Instanz `XXX_backend_load`. Sie brauchte bei 7.000 Usern 1,1 GB RAM, die
   anderen je ~110 MB. Das ist kein Testartefakt: Echte User hinter CGNAT (Mobilfunk), einem Firmen-NAT oder einem
   vorgeschalteten Proxy/CDN verhalten sich genauso.

Bei 7.000 Usern lagen die Backends im Schnitt bei 13–27 % CPU und die DB bei 45 %. Die Maschine selbst hatte also noch
Luft.

### 1.3 Nachher (`perf/scale-10k`, Profil `neu`)

| User | Ergebnis | req/s | API p95 | API-Fehler | Socket-Connect p95 | Socket-Fehler | verlorene Sockets |
|---:|---|---:|---:|---:|---:|---:|---:|
| 5.000 | ✅ | 150 | 15 ms | 0 % | 11 ms | 0 % | 0 |
| **10.000** | ✅ | 300 | 20 ms | 0 % | 15 ms | 0 % | 0 |
| 15.000 | ✅ | 410 | 18 ms | 0 % | 13 ms | 0 % | 0 |
| 20.000 | ✅ | 512 | 36 ms | 0 % | 17 ms | 0 % | 0 |
| **22.500** | ✅ | 569 | 147 ms | 0,09 % | 1.090 ms | 0 % | 0 |
| 25.000 | ❌ | 595 | 506 ms | 1,17 % | 14.215 ms | 0 % | 0 |

**Last pro User halbiert:**

| Stand | Rechnung | pro User |
|---|---|---|
| vorher | 456 req/s bei 7.000 Usern | 0,065 req/s ≈ 3,9 Requests/min |
| nachher | 300 req/s bei 10.000 Usern | 0,030 req/s ≈ 1,8 Requests/min |

Der Rest kommt fast nur noch von den aktiven Usern.

**Warum es bei 25.000 bricht:** Die Maschine als Ganzes ist voll. Die Systemlast stieg auf ~41 bei 16 Threads.

- **Kein einzelner Dienst klemmt.** Bei 20.000 Usern (Haltephase, im Schnitt):

  | Dienst | CPU im Schnitt |
  |---|---:|
  | DB | 107 % |
  | Backends | je 30–39 % |
  | nginx | 25 % |
  | heavy | je 22 % |
  | k6 | 87 % (max. 2,6 Kerne) |

- **Die Sockets verteilen sich gleichmäßig** (`least_conn`): 380–610 MB je Instanz.
- **Die DB ist der größte Einzelverbraucher** und damit der nächste Kandidat.
- **Die Messung ist eher konservativ.** k6 belegt auf demselben Rechner 2–2,6 Kerne und 10,5 GB RAM, diese fehlen dem
  Stack.

### 1.4 Dauertest und Reconnect

| Test | Ergebnis |
|---|---|
| **Dauertest:** 18.000 User, 15 min gehalten | ✅ 489 req/s, API p95 10 ms, 0 % Fehler, 35.230 Socket-Verbindungen (inkl. Neuladen nach Sessionende), 0 verlorene. Speicher der Backends in der Haltephase 285 → 300 MiB (+5 %), DB und Redis konstant: kein Hinweis auf ein Leck. Temperatur max. 80 °C. |
| **Reconnect:** 5.000 User, nach 3 min wird `replica-5` neu gestartet | ✅ Genau 1.000 Sockets (1/5) getrennt, Neustart 11 s, alle wieder verbunden, 0 Connect-Fehler, Socket-Connect p95 1,3 s, API-Fehler 0,37 % (Requests, die die Instanz im Moment des Stopps hatte). k6 verbindet sofort neu; der echte Client wartet 2–30 s mit Zufall (A2), das wäre also sanfter. |

### 1.5 Was den Unterschied gemacht hat

Alle Änderungen liegen auf dem Branch `perf/scale-10k`, ein Commit je Schritt:

| Commit | Änderung | Wirkung im Test |
|---|---|---|
| `341e569` | Chat-Gateway: `userId` beim Handshake, Events prüfen das Token nicht erneut | Bugfix: Vorher wurden Events 15 min nach dem Login still verworfen; in kurzen Stufen nicht messbar |
| `8606879` | Client nur WebSocket, Reconnect 2–30 s mit Zufall | Kein Polling-Handshake, kein Sticky nötig |
| `2e378be` | `/health` nur bei Fehlern statt alle 30 s | Hauptanteil der halbierten Last pro User |
| `ccd7c82` | last-active: Pipeline, LRU, atomarer Flush | Weniger Redis-Roundtrips; Race behoben |
| `7bd48a4` | Online-Status über den Socket statt Heartbeat `/profile/me` alle 2 min | Zweiter Teil der halbierten Last |
| `d5eb14d` | `/tenant` beim SSR 60 s im Prozess gecacht | Nicht gemessen (kein Next.js im Loadtest-Stack) |
| `1a0742e` | Nur prod-Instanzen bedienen Requests, Worker auf prod | Dev-Instanz raus aus dem LB |
| `37eb9bb` | nginx: 2 Worker × 65.535 Verbindungen, gzip; Sockets per `least_conn` statt IP-Hash | **Entscheidend:** behebt den Bruch bei 8.000 |
| `60610e1` | Postgres `shared_buffers` 4 GB, Redis `maxmemory`, Log-Rotation | Nicht einzeln gemessen |

**Nicht getrennt gemessen:** wie viel die Client-Fixes (Polls) und wie viel die Server-Fixes (nginx, prod) jeweils
beitragen. Ein Lauf mit Profil `neu-polls` (`WITH_NEU_POLLS=1 ./compare.sh`) würde das trennen.

### 1.6 Einschränkungen der Messung

- **Generator auf derselben Maschine.** k6 belegte bis 2,6 Kerne und 10,5 GB. Mit einem zweiten Rechner liegt der
  Sweetspot vermutlich etwas höher.
- **Begleitlast.** Eine zweite Claude-Code-Session („newShit“) war fast die ganze Zeit als beschäftigt gemeldet, bei
  ~2,5 % CPU. Dazu kam der Browser (Brave) mit grob einer halben Kernlast. Gering, aber nicht null.
- **Loadtest-Key:** Throttling aus, Token 12 h gültig. Die Kosten des Nest-Throttlers (ein Redis-EVAL pro Request)
  fehlen also.
- **Keine Medien.** Bilder und Audio werden nicht geladen. In echt käme das dazu, siehe Bandbreite unten.
- **Kein Next.js/SSR** im Loadtest-Stack. Seitenaufrufe treffen nur die API.
- **Nutzerverhalten ist angenommen,** nicht aus echtem Traffic: 80/20-Mischung, 5–20 min Session, 3–15 s Denkzeit.
- **Laptop-CPU:** max. 82 °C, Takt unter Last 2,0–2,4 GHz, kein thermischer Abbruch.

### 1.7 Nächste Hebel, falls mehr nötig ist

1. **Postgres:** im Schnitt 107 % CPU bei 20.000 Usern. Die häufigsten Abfragen der aktiven Pfade profilieren (Deck,
   Konversationen, `send_message` mit `assertCanChat` und Profil-Lookup).
2. **Medien:** über nginx/CDN direkt ausliefern statt durch Node.
3. **Den Nest-Throttler** durch `limit_req` in nginx ersetzen.
4. **Für 50.000:** ein Server mit mehr Kernen und Postgres auf eigener Maschine. Die Architektur trägt das ohne Umbau,
   die Instanzen sind zustandslos.

---

## 2. Für Nicht-Techniker

**Die Frage war:** Wie viele Leute können die App gleichzeitig benutzen, wenn alles auf diesem einen Laptop läuft?

**Die Antwort:**

| | gleichzeitige Nutzer |
|---|---|
| **vorher** | **etwa 7.000** |
| **nachher** | **etwa 22.000** |
| Ziel | 10.000 (erreicht, mit viel Reserve) |
| Traum | 50.000 (auf diesem Laptop nicht) |

**Was „gleichzeitig“ heißt:** Jemand hat die App offen, in einem Tab oder auf dem Handy. Die meisten schauen nur
(80 %), einige wischen, chatten und klicken gerade (20 %). Bei 10.000 Leuten gleichzeitig hat eine Plattform
typischerweise 70.000–100.000 Nutzer am Tag, nicht alle sind ja zur selben Zeit online.

**Warum es vorher bei 7.000 Schluss war:** Wie bei einer Telefonzentrale mit zu wenig Leitungen. Der Rechner hatte noch
genug Kraft, aber der „Türsteher“ (nginx), der alle Verbindungen annimmt, hatte eine zu niedrige Obergrenze. Außerdem
schickte er alle Leute, die über denselben Internetanschluss kamen, an denselben Schalter, während die anderen Schalter
leer blieben. Bei einem Handynetz oder einem großen Firmennetz kommen tausende Menschen über denselben Anschluss, das
ist also ein echtes Problem und nicht nur eines vom Test.

**Was geändert wurde:**
- **Leise statt dauernd nachfragen.** Jeder offene Tab hat vorher alle 30 Sekunden beim Server angeklopft („Bist du
  noch da?“) und alle 2 Minuten „Ich bin noch online“ gemeldet. Jetzt reicht die eine offene Leitung, die für den Chat
  ohnehin besteht. Ergebnis: Jeder Nutzer verursacht nur noch halb so viel Arbeit.
- **Mehr Leitungen, gerechter verteilt.** Der Türsteher darf jetzt sehr viel mehr Verbindungen annehmen und verteilt
  die Leute gleichmäßig auf alle Schalter.
- **Ein versteckter Fehler im Chat behoben.** Nach 15 Minuten kamen Chat-Nachrichten, die über die Live-Verbindung
  geschickt wurden, nicht mehr an, bis man die Seite neu lud.

**Ist es stabil?**
- **Dauerbelastung:** 18.000 Leute eine Viertelstunde lang, ohne Fehler und ohne dass der Speicher vollläuft.
- **Ausfall eines Teils:** Wird einer von fünf Servern neu gestartet, sind die betroffenen Nutzer nach etwa 11 Sekunden
  automatisch wieder verbunden.

**Warum nicht 50.000:**
- **Der Laptop:** Bei rund 25.000 Leuten ist er einfach voll ausgelastet. Für 50.000 braucht es einen richtigen Server
  mit mehr Rechenkernen und die Datenbank auf einem eigenen Rechner. Die App ist dafür schon vorbereitet, man muss sie
  nicht umbauen.
- **Bilder:** Viel härter ist die Internetleitung. Wenn zehntausende Leute Profilbilder laden, reicht kein
  Heim-Internetanschluss. Bilder müssen dann über einen Dienst ausgeliefert werden, der darauf spezialisiert ist (CDN).

**Wichtig zum Einordnen:**
- Diese Zahlen sind gemessen, aber mit simulierten Nutzern. Wie sich echte Nutzer verhalten, weiß man erst mit echtem
  Betrieb.
- Bilder wurden im Test nicht geladen.
- Der Test lief auf demselben Laptop wie die App. Die echten Werte dürften daher eher etwas besser als schlechter sein.
