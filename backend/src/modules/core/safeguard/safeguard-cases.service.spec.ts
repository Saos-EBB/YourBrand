import { ConflictException, NotFoundException } from '@nestjs/common';
import { SafeguardCasesService } from './safeguard-cases.service';
import * as loader from '../../../common/tenant/tenant-config.loader';

describe('SafeguardCasesService', () => {
    const decided = {
        id: 'c1', source: 'report', surface: 'chat', report_id: 'r1', subject_user_id: 'u1',
        snippet: [{ who: 'A', text: 'sag das niemandem', marked: true }],
        hits: [{ flagId: 'grooming.geheimhaltung', category: 'grooming', weight: 4, match: 'niemandem' }],
        facts: { otherMinor: true }, ai_score: 4, ai_category: 'grooming',
    };

    function make() {
        const query = jest.fn();
        const moderation = { createStrike: jest.fn() };
        const service = new SafeguardCasesService({ query } as any, moderation as any, { runOnce: jest.fn() } as any);
        jest.spyOn(loader, 'loadTenantConfig').mockReturnValue({ safeguard: { retentionDays: 30 } } as any);
        return { service, query, moderation };
    }

    it('Urteil: Fall schliessen mit Frist, Lernbeispiel aus dem Kontext, Audit', async () => {
        const { service, query, moderation } = make();
        query.mockResolvedValueOnce([[decided], 1]).mockResolvedValue([]);
        await service.decide('admin1', 'c1', { score: 5, category: 'grooming', action: 'none', flagsTooBroad: [] });

        const [updateSql, updateParams] = query.mock.calls[0];
        expect(updateSql).toContain("status = 'decided'");
        expect(updateParams).toEqual(['c1', 5, 'grooming', 'none', null, [], 'admin1', 30]);

        const [labelSql, labelParams] = query.mock.calls[1];
        expect(labelSql).toContain('INSERT INTO safeguard_labels');
        expect(labelParams[3]).toContain('A: sag das niemandem   <<gemeldet>>');
        expect(labelParams[3]).toContain('Person B ist minderjährig');
        expect(labelParams.slice(5)).toEqual([4, 'grooming', 5, 'grooming']);

        expect(query.mock.calls[2][0]).toContain('admin_audit_log');
        expect(moderation.createStrike).not.toHaveBeenCalled();
    });

    it('Verwarnung bei Meldung = Strike "warning"; ohne Meldung nur vermerkt', async () => {
        const withReport = make();
        withReport.query.mockResolvedValueOnce([[decided], 1]).mockResolvedValue([]);
        await withReport.service.decide('a', 'c1', { score: 3, action: 'warning', note: 'kurz' });
        expect(withReport.moderation.createStrike).toHaveBeenCalledWith('a', {
            user_id: 'u1', report_id: 'r1', type: 'warning', reason: 'Schutz-Moderation: Verwarnung (Stufe 3)',
        });

        const publicCase = make();
        publicCase.query.mockResolvedValueOnce([[{ ...decided, source: 'public', report_id: null }], 1]).mockResolvedValue([]);
        await publicCase.service.decide('a', 'c1', { score: 3, action: 'warning' });
        expect(publicCase.moderation.createStrike).not.toHaveBeenCalled();
    });

    it('abgelaufener Ausschnitt: kein Lernbeispiel', async () => {
        const { service, query } = make();
        query.mockResolvedValueOnce([[{ ...decided, snippet: null }], 1]).mockResolvedValue([]);
        await service.decide('a', 'c1', { score: 0, action: 'none' });
        expect(query.mock.calls.some(([sql]) => sql.includes('safeguard_labels'))).toBe(false);
    });

    it('schon entschieden -> 409, unbekannt -> 404', async () => {
        const a = make();
        a.query.mockResolvedValueOnce([[], 0]).mockResolvedValueOnce([{ status: 'decided' }]);
        await expect(a.service.decide('a', 'c1', { score: 1, action: 'none' })).rejects.toBeInstanceOf(ConflictException);
        const b = make();
        b.query.mockResolvedValueOnce([[], 0]).mockResolvedValue([]);
        await expect(b.service.decide('a', 'c1', { score: 1, action: 'none' })).rejects.toBeInstanceOf(NotFoundException);
    });

    it('Oeffnen eines Falls steht im Audit-Log', async () => {
        const { service, query } = make();
        query.mockResolvedValueOnce([{ ...decided, status: 'open', nickname: 'x', created_at: new Date(), decided_at: null }]).mockResolvedValue([]);
        const c = await service.get('admin1', 'c1');
        expect(c.snippet).toEqual(decided.snippet);
        expect(query.mock.calls[1][1]).toEqual(['admin1', 'safeguard.case.view', 'u1', JSON.stringify({ caseId: 'c1' })]);
    });
});
