const fs=require("fs");
const inp=i=>JSON.parse(fs.readFileSync(`.ua/tmp/ua-file-analyzer-input-${i}.json`));
const B={};
const N=(b,id,type,filePath,summary,tags,complexity,extra={})=>{(B[b]=B[b]||{nodes:[],edges:[]}).nodes.push({id,type,name:id.split(":").slice(-1)[0].split("/").pop(),filePath,summary,tags,complexity,...extra});};
const E=(b,s,t,type,w)=>B[b].edges.push({source:s,target:t,type,direction:"forward",weight:w});
const fn=(b,p,name,lr,summary,tags,c)=>{N(b,`function:${p}:${name}`,"function",p,summary,tags,c,{lineRange:lr});B[b].nodes.at(-1).name=name;E(b,`file:${p}`,`function:${p}:${name}`,"contains",1);};
// 19
let p="frontend/components/BackendHealthGate.tsx";
N(19,"file:"+p,"file",p,"Gate-Komponente, die bei nicht erreichbarem Backend den OfflineFallback anzeigt, sonst die Kinder rendert.",["component","health-check","gate","frontend"],"simple");
fn(19,p,"BackendHealthGate",[6,12],"Prüft per useBackendHealth den Backend-Status und rendert Fallback oder Inhalt.",["component","health-check"],"simple");
E(19,"file:"+p,"file:frontend/components/OfflineFallback.tsx","imports",.7);E(19,"file:"+p,"file:frontend/hooks/useBackendHealth.ts","imports",.7);
E(19,"function:"+p+":BackendHealthGate","function:frontend/hooks/useBackendHealth.ts:useBackendHealth","calls",.8);
p="frontend/components/OfflineFallback.tsx";
N(19,"file:"+p,"file",p,"Offline-/Wartungsseite mit Kontaktformular, die angezeigt wird, wenn das Backend nicht erreichbar ist.",["component","offline","fallback","form"],"moderate");
fn(19,p,"ContactForm",[14,60],"Einfaches Kontaktformular innerhalb der Offline-Ansicht.",["component","form"],"moderate");
fn(19,p,"OfflineFallback",[62,108],"Rendert die Offline-Seite mit Hinweis und eingebettetem Kontaktformular.",["component","fallback"],"moderate");
E(19,"file:"+p,"function:"+p+":OfflineFallback","exports",.8);
p="frontend/hooks/useBackendHealth.ts";
N(19,"file:"+p,"file",p,"React-Hook, der den Backend-Gesundheitsstatus regelmäßig abfragt und als Zustand bereitstellt.",["hook","health-check","polling","frontend"],"simple");
fn(19,p,"useBackendHealth",[15,43],"Pollt den Backend-Health-Endpunkt und liefert den Online-Status.",["hook","polling"],"simple");
E(19,"file:"+p,"function:"+p+":useBackendHealth","exports",.8);
E(19,"file:frontend/components/BackendHealthGate.tsx","function:frontend/components/BackendHealthGate.tsx:BackendHealthGate","exports",.8);
// 20
p="backend/Dockerfile";
N(20,"service:"+p,"service",p,"Multi-Stage-Dockerfile für das NestJS-Backend mit build-, prod- und dev-Stage auf node:20-alpine.",["containerization","infrastructure","backend","multi-stage"],"moderate","Drei Stages trennen Build, schlankes Produktions-Image und Dev-Image mit Hot-Reload.".length?{languageNotes:"Drei Stages trennen Build, schlankes Produktions-Image und Dev-Image."}:{});
p="backend/.dockerignore";
N(20,"config:"+p,"config",p,"Schließt node_modules, dist und .git vom Docker-Build-Kontext aus, damit Image klein bleibt und native Bindings (bcrypt) frisch gebaut werden.",["configuration","docker","build-system"],"simple");
E(20,"config:backend/.dockerignore","service:backend/Dockerfile","configures",.6);
// 21
p="backend/db/Dockerfile";
N(21,"service:"+p,"service",p,"PostGIS-16-Image, das die SQL-Migrationen (Baseline, Seed, Indizes usw.) in docker-entrypoint-initdb.d kopiert.",["containerization","database","postgis","migration"],"simple");
// 22
p="frontend/Dockerfile";
N(22,"service:"+p,"service",p,"Einfaches Dockerfile für das Next.js-Frontend: npm install und Dev-Server auf Port 3001.",["containerization","frontend","development"],"simple");
// 24
N(24,"config:.env.example","config",".env.example","Vorlage für Root-Umgebungsvariablen von Docker Compose (DB-Zugang, pgAdmin-Login u. a.).",["configuration","environment","docker-compose"],"simple");
N(24,"document:ASSETS.md","document","ASSETS.md","Nachweis der Drittanbieter-Demo-Medien und -Daten (Musik, Sounds, Bilder, Daten) samt Quellen.",["documentation","assets","licensing"],"simple");
N(24,"document:README.md","document","README.md","Projekt-Überblick der White-Label-Community-Plattform: Tech-Stack, Repo-Struktur, lokaler Start, Tenant-Console und Loadtest.",["documentation","entry-point","overview"],"moderate");
N(24,"document:ShopSession.md","document","ShopSession.md","Sitzungsnotiz zum Shop-Modul mit Stand, getroffenen Entscheidungen, Arbeitsweise, Tests und offenen Punkten.",["documentation","shop","notes"],"simple");
N(24,"document:nextStep.md","document","nextStep.md","Statusdokument zum Shop-Modul mit erledigten Arbeiten, Testanleitung, nächsten Schritten und nicht gebauten Teilen.",["documentation","shop","roadmap"],"moderate");
N(24,"document:need to fix.txt","document","need to fix.txt","Liste gefundener Probleme vom 2026-10-22, entstanden beim Erstellen der API-Liste.",["documentation","todo","bugs"],"simple");
N(24,"service:docker-compose.yml","service","docker-compose.yml","Haupt-Compose-Stack mit Datenbank, Redis, MinIO, pgAdmin, NestJS-Backend, Worker und Next.js-Frontend sowie Volumes und Netzwerk.",["orchestration","infrastructure","docker-compose","deployment"],"complex");
N(24,"service:docker-compose.tenant.yml","service","docker-compose.tenant.yml","Compose-Definition eines einzelnen Mandanten-Stacks (init, backend, worker, frontend) auf der geteilten Infra mit eigener DB, Bucket, Redis-Prefix und Secrets.",["orchestration","multi-tenant","docker-compose","infrastructure"],"moderate");
N(24,"service:docker-compose.loadtest.yml","service","docker-compose.loadtest.yml","Loadtest-Override mit eigener DB, Redis, MinIO, mehreren Backend-Replikas, Load-Balancer und Worker, ohne Demo-Services zu verändern.",["orchestration","load-testing","docker-compose","infrastructure"],"complex");
E(24,"service:docker-compose.tenant.yml","service:docker-compose.yml","depends_on",.6);
E(24,"service:docker-compose.loadtest.yml","service:docker-compose.yml","depends_on",.6);
E(24,"service:docker-compose.yml","service:backend/Dockerfile","depends_on",.6);
E(24,"service:docker-compose.yml","service:frontend/Dockerfile","depends_on",.6);
E(24,"service:docker-compose.yml","service:backend/db/Dockerfile","depends_on",.6);
E(24,"config:.env.example","service:docker-compose.yml","configures",.6);
E(24,"document:README.md","service:docker-compose.yml","documents",.5);
E(24,"document:README.md","document:backend/README.md","related",.5);
E(24,"document:README.md","document:ASSETS.md","related",.5);
E(24,"document:nextStep.md","document:ShopSession.md","related",.5);
// 25
N(25,"config:backend/.env.example","config","backend/.env.example","Vorlage der Backend-Umgebungsvariablen (DB, Redis, MinIO, Secrets u. a.).",["configuration","environment","backend","secrets"],"moderate");
N(25,"document:backend/CONTEXT.md","document","backend/CONTEXT.md","Domänen-Glossar des Backends (Beef, Beef Game, Betting Phase, Ready Handshake, Exile, Coin usw.).",["documentation","glossary","domain"],"moderate");
N(25,"document:backend/README.md","document","backend/README.md","Ausführliche Backend-Dokumentation: Tech-Stack, Module, Features, Sicherheit, API-Referenz und WebSocket-Events.",["documentation","api-reference","backend","websocket"],"complex");
N(25,"document:backend/claude-woweiter.txt","document","backend/claude-woweiter.txt","Arbeitsnotiz zum Docker-Setup (PostgreSQL, pgAdmin, NestJS, Schema v4) und weiteren Schritten.",["documentation","notes","docker"],"simple");
N(25,"file:backend/docker-entrypoint.sh","file","backend/docker-entrypoint.sh","Container-Entrypoint des Backends, der Vorbereitungsschritte ausführt und anschließend npm run start:dev startet.",["entry-point","shell","docker","startup"],"simple");
N(25,"file:backend/kill-port.ps1","file","backend/kill-port.ps1","PowerShell-Hilfsskript, das den Prozess auf Port 3000 beendet.",["script","powershell","utility","development"],"simple");
N(25,"config:backend/nest-cli.json","config","backend/nest-cli.json","NestJS-CLI-Konfiguration für Build und Projektstruktur.",["configuration","nestjs","build-system"],"simple");
N(25,"config:backend/package.json","config","backend/package.json","Paketdefinition des Backends mit Abhängigkeiten, Skripten und Jest-Konfiguration.",["configuration","dependencies","npm","backend"],"moderate");
N(25,"config:backend/tsconfig.build.json","config","backend/tsconfig.build.json","TypeScript-Build-Konfiguration, die tsconfig.json erweitert und Tests vom Build ausschließt.",["configuration","typescript","build-system"],"simple");
N(25,"config:backend/tsconfig.json","config","backend/tsconfig.json","TypeScript-Compiler-Konfiguration des NestJS-Backends.",["configuration","typescript","backend"],"simple");
E(25,"config:backend/tsconfig.build.json","config:backend/tsconfig.json","depends_on",.6);
E(25,"config:backend/nest-cli.json","config:backend/tsconfig.build.json","configures",.6);
E(25,"config:backend/.env.example","service:backend/Dockerfile","configures",.6);
E(25,"file:backend/docker-entrypoint.sh","service:backend/Dockerfile","depends_on",.6);
E(25,"document:backend/README.md","config:backend/package.json","documents",.5);
E(25,"document:backend/CONTEXT.md","document:backend/README.md","related",.5);
for(const [i,b] of Object.entries(B)){fs.writeFileSync(`.ua/intermediate/batch-${i}.json`,JSON.stringify(b,null,1));console.log(i,b.nodes.length,b.edges.length);}
