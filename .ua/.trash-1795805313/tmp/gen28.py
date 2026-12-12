import json,os
S={
'002':'Erweitert Profile um Geschlecht, Suchpräferenz und Online-Status inkl. Index auf last_active_at.',
'003':'Ergänzt Status-Felder am Profil.',
'004':'Führt Eindeutigkeit für Nicknames ein.',
'005':'Ergänzt Änderungsverfolgung (Change-Tracking) an Profil-Feldern.',
'006':'Legt Admin-Tickets und Profanity-Flags an (Moderations-Grundlage).',
'007':'Erweitert den Profanity-Filter (Schema-Anpassung).',
'008':'Ergänzt Medien-Review-Flag samt Index auf media_uploads.',
'009':'Row-Level-Security für sensible Profildaten (DSGVO-Zugriffsschutz).',
'010':'Legt Admin-Tabelle profanity_words an und ergänzt Report-Notiz.',
'011':'Fügt profiles die Spalte audio_id hinzu.',
'012':'Ergänzt Sichtbarkeitsfelder am Profil.',
'013':'Fügt users.last_gdpr_export_at für DSGVO-Export-Limit hinzu.',
'014':'Macht strikes.report_id nullable.',
'015':'Legt die Tabelle system_settings für globale Einstellungen an.',
'016':'Setzt neuen Default für die Profil-Statusmeldung.',
'017':'Führt eine öffentliche ID (public_id) für Nutzer ein inkl. Backfill.',
'018':'Ergänzt Support-Tickets-Schema.',
'019':'Führt Owner-Rolle ein, eindeutiger Index one_owner erzwingt genau einen Owner.',
'020':'Ergänzt Abo-Preise (subscription prices).',
'021':'Ergänzt Notifications um Titel und related_id.',
'022':'Legt das versteckte Beef-Feature an (Beefs, Votes, weitere Tabellen) inkl. Coins-Bezug.',
'023':'Fügt Nutzer-Exil (exile_until) mit Index hinzu.',
'024':'Erweitert Coin-Transaktionstypen um Startbonus.',
'025':'Ergänzt Beef-Dauer.',
'026':'Erweitert Notification-Typen um Beef-Ereignisse.',
'027':'Idempotency-Key für Coin-Transaktionen mit Unique-Index.',
'028':'Ergänzt Notifications um Content-Variablen.',
'029':'Legt das Beef-Spielsystem (beef_games) mit Index an.',
'030':'Ergänzt Beef-Pot-Coins.',
'031':'Legt AGB- und Consent-Tabellen (agb_versions, consent_logs) für DSGVO-Einwilligungen an.',
'032':'Ergänzt users um Verifizierungs- und Reset-Token.',
'033':'Pro-Nutzer-Löschzeitpunkt (deleted_at) für Konversationen inkl. Indizes.',
'034':'Erweitert Coin-Transaktionstypen um ausgegebene Beef-Typen.',
'035':'Erweitert Beef-Status um Spielzustände.',
'036':'Ergänzt Beef-Kommentarfenster.',
'037':'Legt Matching-Feature an (swipes, matches) mit Indizes.',
'038':'Macht Kontaktanfrage bei Konversationen optional.',
'039':'Veröffentlicht alle bereits onboardeten Nutzer (Datenmigration).',
'040':'Erweitert den Interessen-Katalog (Seed-Daten).',
'041':'Korrigiert Encoding-Fehler im Interessen-Katalog (Datenfix).',
}
d=json.load(open('intermediate/dispatch/G28.json'))
for b in d['batches']:
    i=b['batchIndex']
    r=json.load(open(f'tmp/ua-file-extract-results-{i}.json'))
    nodes=[];edges=[]
    for x in r['results']:
        p=x['path'];n=os.path.basename(p);k=n[:3]
        tabs=[q for q in x.get('definitions',[]) if q['kind']=='table']
        nl=x['nonEmptyLines']
        c='complex' if nl>200 else 'moderate' if nl>=50 else 'simple'
        tags=['migration','archiviert','datenbank','sql']
        if '009' in k: tags.append('security')
        nodes.append({'id':'file:'+p,'type':'table' if False else 'file','name':n,'filePath':p,'summary':S[k]+' Archiviert, ersetzt durch 001_baseline.sql.','tags':tags,'complexity':c})
        for t in tabs:
            tid=f'table:{p}:{t["name"]}'
            nodes.append({'id':tid,'type':'table','name':t['name'],'filePath':p,'lineRange':[t['startLine'],t['endLine']],'summary':f'Tabelle {t["name"]} mit Spalten {", ".join(t["fields"][:6])}'+(' u. a.' if len(t['fields'])>6 else '')+'.','tags':['tabelle','datenbank','archiviert'],'complexity':'simple'})
            edges.append({'source':'file:'+p,'target':tid,'type':'migrates','direction':'forward','weight':0.7})
        for t in b['batchImportData'].get(p,[]):
            edges.append({'source':'file:'+p,'target':'file:'+t,'type':'imports','direction':'forward','weight':0.7})
    json.dump({'nodes':nodes,'edges':edges},open(f'intermediate/batch-{i}.json','w'),ensure_ascii=False)
    print(i,len(nodes),len(edges))
