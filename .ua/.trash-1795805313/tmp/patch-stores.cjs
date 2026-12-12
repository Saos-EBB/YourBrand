const fs=require('fs');const P='.ua/intermediate/assembled-graph.json';const g=JSON.parse(fs.readFileSync(P));
const L=f=>fs.readFileSync('frontend/'+f,'utf8').split('\n').length;
const S=[
 ['authStore.ts','useAuthStore',35,'Zustand-Store für Login-Status, aktuellen User und Tokens (persistiert); zentrale Quelle für Auth-Infos im Frontend.',['zustand','store','auth','persist']],
 ['hiddenStore.ts','useHiddenStore',23,'Zustand-Store der versteckten Zone: Freischalt-Klickzähler, Passwort-Overlay, Theme (brick/neon) und Sperrstatus (persistiert).',['zustand','store','hidden-zone','persist']],
 ['notificationStore.ts','useNotificationStore',89,'Zustand-Store für Benachrichtigungen und Ungelesen-Zähler, wird von Socket-Events und Navigation genutzt.',['zustand','store','notifications']],
 ['toastStore.ts','useToastStore',15,'Zustand-Store für kurzlebige Toast-Meldungen (hinzufügen/entfernen).',['zustand','store','toast','ui']],
 ['conversationStore.ts','useConversationStore',52,'Zustand-Store für Chat-Konversationen und aktive Unterhaltung.',['zustand','store','chat']],
 ['themeStore.ts','useThemeStore',27,'Zustand-Store für das gewählte Farbschema (hell/dunkel), persistiert.',['zustand','store','theme','persist']],
 ['shopCartStore.ts','useShopCartStore',29,'Zustand-Store für den Shop-Warenkorb (Artikel hinzufügen, ändern, leeren), persistiert.',['zustand','store','shop','warenkorb']],
 ['languageStore.ts','useLanguageStore',11,'Zustand-Store für die gewählte UI-Sprache (Locale), persistiert.',['zustand','store','i18n','persist']],
 ['accessibilityStore.ts','useAccessibilityStore',14,'Zustand-Store für Barrierefreiheits-Einstellungen der Oberfläche.',['zustand','store','barrierefreiheit']],
];
const ids=new Set(g.nodes.map(n=>n.id));let added=0,restored=0;
for(const [f,name,start,summary,tags] of S){const fp='frontend/lib/store/'+f;const id=`function:${fp}:${name}`;if(ids.has(id))continue;
 g.nodes.push({id,type:'function',name,filePath:fp,lineRange:[start,L('lib/store/'+f)],summary,tags,complexity:'simple'});ids.add(id);added++;
 g.edges.push({source:'file:'+fp,target:id,type:'contains',direction:'forward',weight:1.0});
 g.edges.push({source:'file:'+fp,target:id,type:'exports',direction:'forward',weight:0.8});}
const log=fs.readFileSync('.ua/tmp/merge-stderr.txt','utf8');const key=new Set(g.edges.map(e=>e.source+'|'+e.target+'|'+e.type));
for(const m of log.matchAll(/Edge (\S+) → (\S+) \((\w+)\): dropped/g)){let [,s,t,ty]=m;
 if(t==='function:frontend/hooks/useTranslation.ts:useTranslation')t='function:frontend/lib/i18n/index.ts:useTranslation';
 if(!ids.has(s)||!ids.has(t))continue;const k=s+'|'+t+'|'+ty;if(key.has(k))continue;key.add(k);
 g.edges.push({source:s,target:t,type:ty,direction:'forward',weight:ty==='calls'?0.8:0.5});restored++;}
fs.writeFileSync(P,JSON.stringify(g,null,1));console.log({added,restored,nodes:g.nodes.length,edges:g.edges.length});
