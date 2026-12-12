const fs=require('fs');const d=JSON.parse(fs.readFileSync(process.argv[2]));
const L={
'layer:backend-platform':['Backend-Plattform & Querschnitt','NestJS-Bootstrap (main, worker, AppModule) sowie gemeinsame Infrastruktur in common/ und modules/shared: JWT-Guards, RLS-Middleware, Redis, BullMQ-Queues, Socket.IO-Adapter, Mandanten-Config-Loader und der Broker, über den Feature-Module entkoppelt kommunizieren.'],
'layer:backend-core-modules':['Core-Feature-Module','Fachmodule unter modules/core (Auth, Profil, Matching, Chat, Board, Care, Moderation, Admin, DSGVO, Media, Notifications u. a.) mit Controllern, Services, Entities und DTOs, pro Mandant ein- und ausschaltbar.'],
'layer:backend-commerce':['Shop & Zahlung','Commerce-Module unter modules/core/shop und modules/core/payment: Produktkatalog, Bestellungen, Premium-Codes und Stripe-Zahlungsanbindung.'],
'layer:backend-hidden-modules':['Hidden-Feature-Module','Versteckte Spielzonen-Module unter modules/hidden (Beef, Coin, Badge, Teeth), die per Broker und Events an die Core-Module angebunden sind und auf deren Entities zugreifen.'],
'layer:database-schema':['Datenbankschema & Migrationen','PostgreSQL-Schema in Form nummerierter SQL-Migrationen (inkl. _archive), die daraus abgeleiteten Tabellen-Knoten sowie TypeORM-DataSource und Mandanten-Initialisierung.'],
'layer:seed-data':['Seed- & Demodaten','Seed-Skripte, YAML-/CSV-Demodaten und Reset-Werkzeuge unter backend/src/database/seeds, die Demo-Nutzer, Städte, Shop- und Beef-Daten befüllen.'],
'layer:frontend-routes':['Frontend-Routen (App Router)','Next.js-App-Router-Seiten und Layouts unter frontend/app mit den Route-Groups (app), (public), (auth) und (onboarding), inklusive Fehlerseiten und globalen Styles.'],
'layer:frontend-components':['Frontend-Komponenten','Wiederverwendbare React-Komponenten unter frontend/components: UI-Primitives, Navigation, Admin-, Shop-, Beef- und Board-Ansichten sowie Provider für Auth, Tenant und Theme.'],
'layer:frontend-logic':['Frontend-Logik & State','Client-seitige Logik: API-Client und Socket-Anbindung, Zustand-Stores, Custom-Hooks, i18n-Übersetzungen, Mandanten-Helfer und öffentliche Frontend-Konfiguration.'],
'layer:configuration':['Konfiguration & Mandanten','Build- und Projektkonfiguration (package.json, tsconfig, ESLint, Next-/PostCSS-Config, .env-Vorlagen) sowie die White-Label-Mandantenkonfigurationen unter tenants/.'],
'layer:infrastructure':['Container-Infrastruktur','Dockerfiles für Backend, Frontend und Datenbank, Docker-Compose-Stacks (Standard, Mandant, Lasttest) und Container-Entrypoint- bzw. Dev-Hilfsskripte.'],
'layer:tooling':['Demo-, Test- & Lasttest-Tooling','Entwickler- und Betriebswerkzeuge: ./demo-CLI, Shop-Demo- und Tenant-Skripte, Showcase mit Personas sowie Lasttest-Skripte und Lasttest-Dashboard unter backend/scripts/loadtest.'],
'layer:documentation':['Dokumentation','READMEs, Architektur- und ADR-Dokumente, Agenten-Anleitungen, Build-Logs, Findings und Arbeitsnotizen zu Backend, Frontend, Mandantenfähigkeit und Shop.'],
};
const out={};for(const k in L)out[k]=[];
function pick(n){const p=n.filePath,t=n.type;
 if(t==='document'||p.endsWith('.html')||p.startsWith('docs/'))return 'layer:documentation';
 if(t==='service'||/docker-entrypoint|kill-port|\.lnk$|\.gitattributes/.test(p))return 'layer:infrastructure';
 if(t==='table'){return p.includes('/seeds/')?'layer:seed-data':'layer:database-schema';}
 if(p.startsWith('backend/scripts/loadtest')||p.startsWith('scripts/')||p.startsWith('showcase/')||p==='demo')return 'layer:tooling';
 if(p.startsWith('backend/src/database/seeds'))return 'layer:seed-data';
 if(p.startsWith('backend/migrations')||p.startsWith('backend/src/database'))return 'layer:database-schema';
 if(t==='config'||/eslint\.config|next\.config|postcss\.config/.test(p))return 'layer:configuration';
 if(/backend\/src\/modules\/core\/(shop|payment)\//.test(p))return 'layer:backend-commerce';
 if(p.startsWith('backend/src/modules/core/'))return 'layer:backend-core-modules';
 if(p.startsWith('backend/src/modules/hidden/'))return 'layer:backend-hidden-modules';
 if(p.startsWith('backend/src/'))return 'layer:backend-platform';
 if(p.startsWith('frontend/app/'))return 'layer:frontend-routes';
 if(p.startsWith('frontend/components/')||/\.(webp|png|svg)$/.test(p))return 'layer:frontend-components';
 if(/^frontend\/(lib|hooks|config)\//.test(p))return 'layer:frontend-logic';
 return null;}
const miss=[],lay={};
for(const n of d.fileNodes){const l=pick(n);if(!l){miss.push(n.id);continue}out[l].push(n.id);lay[n.id]=l}
if(miss.length){console.error('UNASSIGNED',miss);process.exit(1)}
const res=Object.entries(out).filter(([k,v])=>v.length).map(([k,v])=>({id:k,name:L[k][0],description:L[k][1],nodeIds:v}));
fs.writeFileSync(process.argv[3],JSON.stringify(res,null,2));
// verify
const all=res.flatMap(l=>l.nodeIds),ids=new Set(d.fileNodes.map(n=>n.id));
console.log('layers',res.length,'assigned',all.length,'unique',new Set(all).size,'input',ids.size,'invalid',all.filter(x=>!ids.has(x)).length);
res.forEach(l=>console.log(l.name,l.nodeIds.length));
const m={};for(const e of d.fileLevelEdges){if(e.type!=='imports')continue;const a=lay[e.source],b=lay[e.target];if(a&&b&&a!==b){const k=a+' -> '+b;m[k]=(m[k]||0)+e.count}}
console.log(Object.entries(m).sort((a,b)=>b[1]-a[1]).map(e=>e.join(': ')).join('\n'));
