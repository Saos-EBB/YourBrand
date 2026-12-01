import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { SafeguardAppealsService } from './safeguard-appeals.service';
import { ModuleBroker } from '../../shared/broker/module-broker';
import * as loader from '../../../common/tenant/tenant-config.loader';

const future = () => new Date(Date.now() + 86_400_000);
const past = () => new Date(Date.now() - 86_400_000);

const caseRow = (over: Record<string, unknown> = {}) => ({
    id: 'c1', source: 'report', surface: 'chat', status: 'decided', decided_at: new Date(), mod_category: 'hass',
    mod_action: 'suspend', mod_duration: '7d', content_removed: true, appeal_until: future(),
    snippet: [{ who: 'B', text: 'was soll das' }, { who: 'A', text: 'du kanake', marked: true }, { who: 'A', text: 'andere eigene Nachricht' }],
    a_status: null, ...over,
});

function make(rows: { decision?: object | null; appeal?: object | null; claimed?: boolean } = {}) {
    const query = jest.fn(async (sql: string) => {
        if (sql.includes('FROM safeguard_cases c LEFT JOIN safeguard_appeals')) return rows.decision === null ? [] : [rows.decision ?? caseRow()];
        if (sql.includes('FROM safeguard_appeals a JOIN safeguard_cases c')) return rows.appeal === null ? [] : [rows.appeal];
        if (sql.startsWith('UPDATE safeguard_appeals SET status')) return [rows.claimed === false ? [] : [{ id: 'a1' }], 1];
        if (sql.includes('SELECT is_banned')) return [{ is_banned: true }];
        return [];
    });
    const cases = { removalTarget: jest.fn().mockResolvedValue({ surface: 'profile.bio', refId: 'p1' }), audit: jest.fn() };
    const admin = { unbanUser: jest.fn() };
    const notifications = { notifyAppealDecided: jest.fn() };
    const broker = new ModuleBroker();
    const restorer = jest.fn().mockResolvedValue(true);
    broker.provideContentRemoval('profile.bio', jest.fn(), restorer);
    const events = { emit: jest.fn() };
    const service = new SafeguardAppealsService({ query } as any, cases as any, admin as any, notifications as any, broker, events as any);
    jest.spyOn(loader, 'loadTenantConfig').mockReturnValue({ safeguard: { retentionDays: 30 } } as any);
    const sql = (needle: string) => query.mock.calls.find(([s]) => s.includes(needle)) as unknown as [string, unknown[]] | undefined;
    return { service, query, cases, admin, notifications, restorer, events, sql };
}

describe('Begruendung fuer die betroffene Person (DSA Art. 17)', () => {
    it('nennt Massnahme, verbindlichen Grund, Erkennung, Mensch, Frist; nur eigene Inhalte', async () => {
        const d = await make().service.myDecision('u1', 'c1');
        expect(d).toMatchObject({
            detection: 'report', automatedMeans: true, humanDecision: true, category: 'hass',
            reasonDe: 'Verstoß gegen die Community-Regeln: Hass oder Abwertung von Gruppen',
            action: 'suspend', duration: '7d', contentRemoved: true, canAppeal: true, appeal: null,
        });
        // Nur die gemeldete eigene Nachricht, nichts vom Gegenueber
        expect(d.ownContent).toEqual(['du kanake']);
    });

    it('oeffentlicher Inhalt: der eigene Text; nach der Frist geloescht: null', async () => {
        const pub = await make({ decision: caseRow({ source: 'public', surface: 'profile.bio', snippet: [{ who: 'X', text: 'Bio: stolz 1488' }] }) }).service.myDecision('u1', 'c1');
        expect(pub).toMatchObject({ detection: 'automatic', ownContent: ['Bio: stolz 1488'] });
        expect((await make({ decision: caseRow({ snippet: null }) }).service.myDecision('u1', 'c1')).ownContent).toBeNull();
    });

    it('fremde oder unbekannte Faelle: 404', async () => {
        await expect(make({ decision: null }).service.myDecision('u1', 'c1')).rejects.toBeInstanceOf(NotFoundException);
    });
});

describe('Widerspruch einlegen (DSA Art. 20)', () => {
    it('legt ihn an und meldet ihn den Admins', async () => {
        const m = make();
        await m.service.appeal('u1', 'c1', '  Das war ein Zitat aus einem Songtext.  ');
        expect(m.sql('INSERT INTO safeguard_appeals')![1]).toEqual(['c1', 'u1', 'Das war ein Zitat aus einem Songtext.']);
        expect(m.events.emit).toHaveBeenCalledWith('ticket.new', {});
    });

    it('nur einmal und nur innerhalb der Frist', async () => {
        await expect(make({ decision: caseRow({ a_status: 'open', a_created: new Date() }) }).service.appeal('u1', 'c1', 'nochmal bitte')).rejects.toBeInstanceOf(ConflictException);
        await expect(make({ decision: caseRow({ appeal_until: past() }) }).service.appeal('u1', 'c1', 'zu spaet leider')).rejects.toBeInstanceOf(BadRequestException);
    });
});

describe('Widerspruch entscheiden', () => {
    const appealRow = (over: Record<string, unknown> = {}) => ({
        id: 'a1', status: 'open', case_id: 'c1', subject_user_id: 'u1', mod_id: 'admin-a', mod_action: 'suspend',
        content_removed: true, removed_value: 'stolz auf meine stadt', strike_id: 's1', surface: 'profile.bio', ref_id: 'p1', report_id: null, ...over,
    });

    it('aufgehoben: Sperre weg, Strike geloescht, Inhalt zurueck, Stufe korrigiert, Person informiert', async () => {
        const m = make({ appeal: appealRow() });
        const r = await m.service.decide('admin-b', 'admin', 'a1', { outcome: 'reversed', reply: 'Kein Verstoß, Zitat aus einem Lied.', score: 0 });
        expect(r).toEqual({ id: 'a1', status: 'reversed', restored: true, problems: [] });
        expect(m.admin.unbanUser).toHaveBeenCalledWith('admin-b', 'u1');
        expect(m.sql('DELETE FROM strikes')![1]).toEqual(['s1']);
        expect(m.restorer).toHaveBeenCalledWith('p1', 'stolz auf meine stadt');
        expect(m.sql('UPDATE safeguard_labels SET mod_score')![1]).toEqual(['c1', 0]);
        expect(m.notifications.notifyAppealDecided).toHaveBeenCalledWith('u1', true, 'c1');
        expect(m.sql('UPDATE safeguard_appeals SET status')![1]).toEqual(['a1', 'reversed', 'admin-b', 'Kein Verstoß, Zitat aus einem Lied.', 30]);
    });

    it('zurueckgewiesen: nichts wird zurueckgenommen', async () => {
        const m = make({ appeal: appealRow() });
        await m.service.decide('admin-b', 'admin', 'a1', { outcome: 'upheld', reply: 'Der Code ist eindeutig, die Sperre bleibt.' });
        expect(m.admin.unbanUser).not.toHaveBeenCalled();
        expect(m.sql('DELETE FROM strikes')).toBeUndefined();
        expect(m.restorer).not.toHaveBeenCalled();
        expect(m.notifications.notifyAppealDecided).toHaveBeenCalledWith('u1', false, 'c1');
    });

    it('nicht wer den Fall entschieden hat (ausser Owner); nicht zweimal', async () => {
        await expect(make({ appeal: appealRow() }).service.decide('admin-a', 'admin', 'a1', { outcome: 'upheld', reply: 'bleibt so wie es ist' })).rejects.toBeInstanceOf(ForbiddenException);
        await expect(make({ appeal: appealRow() }).service.decide('admin-a', 'owner', 'a1', { outcome: 'upheld', reply: 'bleibt so wie es ist' })).resolves.toBeDefined();
        await expect(make({ appeal: appealRow({ status: 'upheld' }) }).service.decide('admin-b', 'admin', 'a1', { outcome: 'upheld', reply: 'bleibt so wie es ist' })).rejects.toBeInstanceOf(ConflictException);
        await expect(make({ appeal: appealRow(), claimed: false }).service.decide('admin-b', 'admin', 'a1', { outcome: 'upheld', reply: 'bleibt so wie es ist' })).rejects.toBeInstanceOf(ConflictException);
    });

    it('Inhalt nicht wiederherstellbar: Hinweis, Fall bleibt "entfernt"', async () => {
        const m = make({ appeal: appealRow() });
        m.restorer.mockResolvedValue(false);
        const r = await m.service.decide('admin-b', 'admin', 'a1', { outcome: 'reversed', reply: 'Kein Verstoß, aufgehoben.' });
        expect(r.restored).toBe(false);
        expect(r.problems).toHaveLength(1);
        expect(m.sql('SET content_removed = NOT $2')![1]).toEqual(['c1', false]);
    });
});
