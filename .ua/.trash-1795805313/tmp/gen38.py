import json,os
def N(id,t,path,s,tags,c,name=None,lr=None,ln=None):
    n={"id":id,"type":t,"name":name or os.path.basename(path),"filePath":path,"summary":s,"tags":tags,"complexity":c}
    if lr:n["lineRange"]=lr
    if ln:n["languageNotes"]=ln
    return n
def E(s,t,ty,w):return {"source":s,"target":t,"type":ty,"direction":"forward","weight":w}
b38=[];e38=[]
f=lambda p,t,s,tags,c,ln=None:b38.append(N((t+":"+p),t,p,s,tags,c,ln=ln))
f("backend/.gitattributes","file","Git-Attribute: .exe-Dateien laufen über Git LFS.",["git","lfs","konfiguration"],"simple")
f("backend/Postman Agent.lnk","file","Windows-Verknüpfung auf den Postman Agent, versehentlich im Repo abgelegt; kein Code.",["binaerdatei","verknuepfung","tooling"],"simple")
f("backend/Postman.lnk","file","Windows-Verknüpfung auf Postman, versehentlich im Repo abgelegt; kein Code.",["binaerdatei","verknuepfung","tooling"],"simple")
f("backend/docs/adr/0001-beef-game-system.md","document","Architekturentscheidung (ADR) zum Beef-Spielsystem des Backends: Kontext, Entscheidung und Konsequenzen.",["dokumentation","adr","architektur","beef"],"moderate")
f("backend/docs/adr/0001-matching-engine-isolated-module.md","document","ADR zur Entscheidung, die Matching-Engine als isoliertes Modul zu führen.",["dokumentation","adr","architektur","matching"],"simple")
f("backend/eslint.config.mjs","file","ESLint-Flat-Config des NestJS-Backends mit TypeScript-Regeln.",["eslint","linting","build-system","konfiguration"],"simple")
f("backend/scripts/loadtest/dashboard/package.json","config","Paketdefinition des Loadtest-Dashboards (Node-Server für die statische Oberfläche).",["konfiguration","loadtest","npm"],"simple")
f("backend/scripts/loadtest/dashboard/public/app.js","file","Browser-Skript des Loadtest-Dashboards: Tabs, Live-Charts mit Crosshair, Endpoint-/Fehlertabellen, Docker-Stats sowie Kapazitäts- und Rate-Limit-Läufe.",["loadtest","dashboard","frontend","visualisierung"],"complex","Vanilla-JS ohne Framework, Charts per Canvas selbst gezeichnet.")
f("backend/scripts/loadtest/dashboard/public/index.html","file","HTML-Seite des Loadtest-Dashboards mit Tabs für Live-, Kapazitäts- und Rate-Limit-Tests.",["loadtest","dashboard","markup"],"moderate")
f("backend/scripts/loadtest/dashboard/public/style.css","file","Stylesheet des Loadtest-Dashboards (Layout, Tabellen, Charts, Statusfarben).",["loadtest","styling","css"],"moderate")
f("backend/scripts/loadtest/dashboard/public/tooltips.js","file","Tooltip-Logik und Erklärtexte für Kennzahlen im Loadtest-Dashboard.",["loadtest","tooltips","frontend"],"simple")
f("backend/scripts/loadtest/nginx-lb.conf","config","nginx-Load-Balancer für den Loadtest-Stack: trennt schnelle und schwere Routen auf eigene Upstreams, DNS-Resolve alle 10 s, max_fails=0.",["nginx","load-balancer","loadtest","infrastruktur"],"moderate","Routenliste muss zu den @RouteClass('heavy')-Decorators passen.")
f("backend/src/common/bcrypt/bcrypt.worker.ts","file","Piscina-Worker, der bcrypt hash/compare synchron in einem eigenen Worker-Thread ausführt, damit der Hauptthread-Threadpool frei bleibt.",["worker","bcrypt","sicherheit","performance"],"simple","Sync-Varianten bewusst genutzt: ein Worker-Thread hat einen eigenen libuv-Threadpool.")
f("backend/src/console/index.html","file","Single-Page-Oberfläche der Mandanten-Console zum Verwalten und Bearbeiten von Mandanten-Configs.",["console","mandanten","markup","verwaltung"],"complex")
f("backend/src/database/seeds/.gitkeep","file","Platzhalter, damit das leere Seeds-Verzeichnis versioniert wird.",["platzhalter","datenbank","seeds"],"simple")
f("demo","file","Bash-Demo-CLI: startet Haupt-Stack, alle Mandanten und die Console auf geteilter Infra (Postgres/Redis/MinIO) mit Flags, Health-Check und Hilfe aus docs/demo-cli.txt.",["entry-point","cli","demo","docker-compose"],"complex")
f("docs/mockups/mandanten-designs.html","file","HTML-Mockups der fünf Showcase-Mandanten-Designs (Farben, Typografie, Navigation).",["mockup","design","mandanten","dokumentation"],"complex")
f("frontend/app/error.tsx","file","Next.js-Error-Boundary der App-Router-Segmente mit Fehleranzeige und Retry.",["error-handling","component","nextjs"],"simple")
f("frontend/app/global-error.tsx","file","Globale Next.js-Fehlerseite, die das Root-Layout ersetzt und globals.css selbst einbindet.",["error-handling","component","nextjs"],"moderate")
f("frontend/app/globals.css","file","Globale Styles des Frontends: Tailwind-Import, Design-Tokens (Farben, Diagrammfarben) für Hell/Dunkel.",["styling","design-tokens","tailwind","theme"],"moderate")
f("frontend/app/not-found.tsx","file","404-Seite des Next.js-Frontends.",["component","nextjs","error-handling"],"simple")
f("frontend/app/page.tsx","file","Root-Seite des Frontends, leitet auf die eigentliche Startseite weiter.",["entry-point","nextjs","routing"],"simple")
f("frontend/config/translations.ts","file","Zentrale Übersetzungstabelle (de als Quelle, en, leicht) mit DeepPartial-Stubs für unvollständige Sprachen.",["i18n","translations","konfiguration"],"moderate","DeepPartial-Typ erlaubt unvollständige Locale-Stubs.")
f("frontend/docs/build-log.md","document","Ausführliches Build-Log des Frontends mit Entscheidungen und Fortschritt.",["dokumentation","build-log","frontend"],"complex")
def fn(p,n,a,b,s,tags,c="simple"):
    b38.append(N(f"function:{p}:{n}","function",p,s,tags,c,name=n,lr=[a,b]))
    e38.append(E(f"file:{p}",f"function:{p}:{n}","contains",1.0))
p="backend/scripts/loadtest/dashboard/public/app.js"
fn(p,"setTab",18,27,"Wechselt den aktiven Dashboard-Tab.",["ui","navigation"])
fn(p,"drawLineChart",370,411,"Zeichnet ein Liniendiagramm auf einen Canvas.",["chart","canvas"],"moderate")
fn(p,"attachCrosshair",413,457,"Hängt Crosshair und Tooltip an ein Diagramm.",["chart","interaktion"],"moderate")
fn(p,"renderEndpointTable2",198,225,"Rendert die sortierbare Endpoint-Tabelle.",["tabelle","rendering"])
fn(p,"computeCapVerdict",587,596,"Bewertet das Ergebnis eines Kapazitätslaufs.",["loadtest","auswertung"])
p="backend/src/common/bcrypt/bcrypt.worker.ts"
fn(p,"hash",9,11,"Hasht ein Passwort synchron mit bcrypt im Worker-Thread.",["bcrypt","worker"])
fn(p,"compare",13,15,"Vergleicht Passwort und Hash synchron im Worker-Thread.",["bcrypt","worker"])
p="frontend/app/error.tsx";fn(p,"Error",6,45,"Fehler-Boundary-Komponente mit Retry.",["component","error-handling"])
p="frontend/app/global-error.tsx";fn(p,"GlobalError",5,116,"Globale Fehlerkomponente mit eigenem html/body.",["component","error-handling"],"moderate")
p="frontend/app/not-found.tsx";fn(p,"NotFound",4,38,"Rendert die 404-Seite.",["component"])
p="frontend/app/page.tsx";fn(p,"RootPage",3,5,"Root-Seitenkomponente.",["component","routing"])
e38+=[E("file:frontend/app/global-error.tsx","file:frontend/app/globals.css","imports",0.7),
E("document:backend/docs/adr/0001-beef-game-system.md","file:backend/src/common/bcrypt/bcrypt.worker.ts","related",0.5) ]
e38.pop()
e38+=[E("config:backend/scripts/loadtest/nginx-lb.conf","file:backend/scripts/loadtest/dashboard/public/app.js","related",0.5),
E("file:demo","file:backend/src/console/index.html","deploys",0.7),
E("document:frontend/docs/build-log.md","file:frontend/app/page.tsx","documents",0.5),
E("file:docs/mockups/mandanten-designs.html","file:frontend/app/globals.css","related",0.5)]
# fix ids: nginx-lb is config type
for n in b38:
    if n["id"].startswith("file:backend/scripts/loadtest/nginx-lb.conf"):n["id"]="config:backend/scripts/loadtest/nginx-lb.conf"
for n in b38:
    if n["type"] in("file","config","document") and n["id"].split(":",1)[1]==n["filePath"]:
        pass
    if n["type"]=="file" and False:pass
# nginx node type
for n in b38:
    if n["filePath"].endswith("nginx-lb.conf"):n["type"]="config";n["id"]="config:"+n["filePath"]
# file nodes contained edges for those not 'file': none needed
b39=[];e39=[]
def g(p,t,s,tags,c,ln=None):b39.append(N(f"{t}:{p}",t,p,s,tags,c,ln=ln))
g("frontend/eslint.config.mjs","file","ESLint-Flat-Config des Next.js-Frontends.",["eslint","linting","konfiguration"],"simple")
g("frontend/next.config.ts","file","Next.js-Konfiguration: Rewrites für Uploads, Medien-Proxy und Mandanten-Assets auf das Backend (BACKEND_INTERNAL_URL) sowie erlaubte Bild-Hosts.",["nextjs","konfiguration","proxy","build-system"],"moderate")
g("frontend/postcss.config.mjs","file","PostCSS-Konfiguration mit Tailwind-Plugin.",["postcss","tailwind","build-system"],"simple")
g("frontend/yellow-flower-5351712_640.webp","file","Bilddatei (gelbe Blume, WebP), lose im Frontend-Verzeichnis; kein Code.",["bild","asset","binaerdatei"],"simple")
g("scripts/shop-demo/autologin-proxy.js","file","Node-Proxy vor next dev, der Seiten mit injiziertem Demo-Admin-Login ausliefert; lauscht nur auf 127.0.0.1.",["proxy","demo","entwicklung","auth"],"simple")
g("scripts/shop-demo/tenant.json","config","Mandanten-Config für die Shop-Demo.",["konfiguration","mandant","demo"],"simple")
g("showcase/showcase.mjs","file","Playwright-Showcase: durchläuft denselben Ablauf für jeden laufenden Mandanten, erzeugt Screenshots, Videos und Vergleichsbilder (ffmpeg).",["playwright","showcase","e2e","tooling"],"complex")
g("tenants/README.md","document","Dokumentation des Mandantensystems: Ordnerstruktur, fünf Showcase-Mandanten, Felder von tenant.json, Theme und Console.",["dokumentation","mandanten","konfiguration"],"complex")
g("tenants/_template/.env.example","config","Beispiel-Umgebungsvariablen für einen neuen Mandanten.",["konfiguration","env","mandant"],"simple")
g("tenants/_template/tenant.json","config","Vorlage für eine neue Mandanten-Config.",["konfiguration","mandant","template"],"simple")
for s,d in [("campus-match","Campus Match (premium; Chat, Matching, Payments; dunkles Pink/Flieder-Theme)"),("default","YourBrand-Standardmandant (premium, alle Module, dunkles Candy-Theme)"),("kiez","KiezConnect (core; Chat, Payments, Board; helles Ziegelrot-Theme)"),("miteinander","Miteinander (connect; Chat, Caretaker, Orgs; barrierearm, leichte Sprache)"),("underground","Underground (premium; alle Module inkl. Hidden Zone; Signalgelb-Theme)")]:
    g(f"tenants/{s}/tenant.json","config","Mandanten-Config: "+d+".",["konfiguration","mandant","theme","white-label"],"moderate")
for fnm,a,b,s in [("envValue",34,37,"Liest einen Wert aus einer .env-Datei."),("discoverTenants",40,52,"Findet Mandanten mit .env im tenants-Ordner."),("fetchTenant",54,61,"Lädt die Mandanten-Daten vom laufenden Backend."),("run",63,169,"Führt den Showcase-Ablauf pro Mandant mit Screenshots und Video aus."),("compose",172,221,"Baut Vergleichsbilder und -video aus den Ergebnissen.")]:
    p="showcase/showcase.mjs"
    b39.append(N(f"function:{p}:{fnm}","function",p,s,["showcase","tooling"],"moderate" if b-a>20 else "simple",name=fnm,lr=[a,b]))
    e39.append(E(f"file:{p}",f"function:{p}:{fnm}","contains",1.0))
e39+=[E("config:tenants/_template/tenant.json","config:tenants/default/tenant.json","related",0.5)]
for s in ["campus-match","default","kiez","miteinander","underground","_template"]:
    e39.append(E("document:tenants/README.md",f"config:tenants/{s}/tenant.json","documents",0.5))
e39.pop(0)
e39+=[E("config:tenants/_template/.env.example","config:tenants/_template/tenant.json","related",0.5),
E("file:frontend/postcss.config.mjs","file:frontend/next.config.ts","related",0.5),
E("file:showcase/showcase.mjs","config:tenants/default/tenant.json","related",0.5),
E("config:scripts/shop-demo/tenant.json","file:scripts/shop-demo/autologin-proxy.js","configures",0.6)]
for i,(nn,ee) in ((38,(b38,e38)),(39,(b39,e39))):
    json.dump({"nodes":nn,"edges":ee},open(f"intermediate/batch-{i}.json","w"),ensure_ascii=False)
    print(i,len(nn),len(ee),len({n['id'] for n in nn}))
