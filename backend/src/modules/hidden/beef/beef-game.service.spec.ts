import { BeefGameService } from './beef-game.service';
import { BeefStateMachineService } from './beef-state-machine.service';
import { GameRegistry } from './games/game.registry';
import { TicTacToeHandler } from './games/tictactoe.handler';
import { Beef, BeefStatus } from './entities/beef.entity';
import { AppEvents } from '../../shared/events/app-events';

const I = 'initiator-id';
const T = 'target-id';

// Gemockter EntityManager: merkt sich die Sperre und was gespeichert wurde
function setup(beef: Partial<Beef>, game: Record<string, any>, opts: { failSave?: boolean } = {}) {
    const locks: string[] = [];
    const saved: any[] = [];
    const qb: any = {
        setLock: (mode: string) => { locks.push(mode); return qb; },
        where: () => qb,
        getOne: async () => game,
    };
    const m: any = {
        getRepository: () => ({ createQueryBuilder: () => qb }),
        findOne: async (entity: unknown) => (entity === Beef ? beef : null),
        save: async (e: any) => { if (opts.failSave) throw new Error('db down'); saved.push(e); return e; },
    };
    const gameRepo: any = { manager: { transaction: (fn: (m: any) => Promise<unknown>) => fn(m) } };
    const registry = new GameRegistry();
    registry.register(new TicTacToeHandler());
    const emitted: string[] = [];
    const events: any = { emit: (name: string) => { emitted.push(name); return true; } };
    const settings: any = { getNumber: async (_k: string, fallback: number) => fallback };
    const svc = new BeefGameService(gameRepo, {} as any, registry, new BeefStateMachineService(), settings, events, {} as any);
    return { svc, locks, saved, emitted };
}

describe('BeefGameService — Zeilensperre gegen verlorene Updates', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const tttBeef = { id: 'b1', status: BeefStatus.IN_GAME, initiator_id: I, target_id: T, game_type: 'tictactoe' };

    it('applyMove liest die Partie mit FOR UPDATE und sendet erst nach dem Speichern', async () => {
        const game = { beef_id: 'b1', game_type: 'tictactoe', state: new TicTacToeHandler().createInitialState(I, T), move_deadline_at: null, winner_id: null };
        const { svc, locks, saved, emitted } = setup(tttBeef, game);
        await svc.applyMove('b1', I, { position: 0 });
        expect(locks).toEqual(['pessimistic_write']);
        expect(saved).toHaveLength(1);
        expect(emitted).toEqual([AppEvents.beefGameBoardUpdate]);
    });

    it('applyMove: scheitert das Speichern, geht kein Event raus', async () => {
        const game = { beef_id: 'b1', game_type: 'tictactoe', state: new TicTacToeHandler().createInitialState(I, T), move_deadline_at: null, winner_id: null };
        const { svc, emitted } = setup(tttBeef, game, { failSave: true });
        await expect(svc.applyMove('b1', I, { position: 0 })).rejects.toThrow('db down');
        expect(emitted).toEqual([]);
    });

    it('pressReady: der zweite Klick sieht den ersten (gesperrte Zeile) und startet den Kampf', async () => {
        const beef = { id: 'b1', status: BeefStatus.GAME_PENDING, initiator_id: I, target_id: T, game_type: 'tictactoe', game_deadline_at: new Date(Date.now() + 60_000) };
        const game = { beef_id: 'b1', game_type: 'tictactoe', state: {}, initiator_ready: true, target_ready: false };
        const { svc, locks, saved, emitted } = setup(beef, game);
        await svc.pressReady('b1', T);
        expect(locks).toEqual(['pessimistic_write']);
        expect(game.target_ready && game.initiator_ready).toBe(true);
        expect(beef.status).toBe(BeefStatus.IN_GAME);
        expect(saved).toEqual([game, beef]);
        expect(emitted).toEqual([AppEvents.beefGameStateUpdate]);
    });
});
