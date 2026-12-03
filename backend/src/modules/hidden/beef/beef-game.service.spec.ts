import { BeefGameService } from './beef-game.service';
import { BeefStateMachineService } from './beef-state-machine.service';
import { GameRegistry } from './games/game.registry';
import { TicTacToeHandler } from './games/tictactoe.handler';
import { MastermindHandler } from './games/mastermind.handler';
import { Beef, BeefStatus } from './entities/beef.entity';
import { AppEvents } from '../../shared/events/app-events';

const I = 'initiator-id';
const T = 'target-id';

// Gemockter EntityManager: merkt sich die Sperre und was gespeichert wurde
function setup(
  beef: Partial<Beef>,
  game: Record<string, any>,
  opts: { failSave?: boolean } = {},
) {
  const locks: string[] = [];
  const saved: any[] = [];
  const qb: any = {
    setLock: (mode: string) => {
      locks.push(mode);
      return qb;
    },
    where: () => qb,
    getOne: async () => game,
  };
  const m: any = {
    getRepository: () => ({ createQueryBuilder: () => qb }),
    findOne: async (entity: unknown) => (entity === Beef ? beef : null),
    save: async (e: any) => {
      if (opts.failSave) throw new Error('db down');
      saved.push(e);
      return e;
    },
  };
  const gameRepo: any = {
    manager: { transaction: (fn: (m: any) => Promise<unknown>) => fn(m) },
  };
  const registry = new GameRegistry();
  registry.register(new TicTacToeHandler());
  registry.register(new MastermindHandler());
  const emitted: string[] = [];
  const emittedPayloads: any[] = [];
  const events: any = {
    emit: (name: string, p?: any) => {
      emitted.push(name);
      emittedPayloads.push(p);
      return true;
    },
  };
  const settings: any = {
    getNumber: async (_k: string, fallback: number) => fallback,
  };
  const svc = new BeefGameService(
    gameRepo,
    {} as any,
    registry,
    new BeefStateMachineService(),
    settings,
    events,
    {} as any,
  );
  return { svc, locks, saved, emitted, events: emittedPayloads };
}

describe('BeefGameService — Zeilensperre gegen verlorene Updates', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const tttBeef = {
    id: 'b1',
    status: BeefStatus.IN_GAME,
    initiator_id: I,
    target_id: T,
    game_type: 'tictactoe',
  };

  it('applyMove liest die Partie mit FOR UPDATE und sendet erst nach dem Speichern', async () => {
    const game = {
      beef_id: 'b1',
      game_type: 'tictactoe',
      state: new TicTacToeHandler().createInitialState(I, T),
      move_deadline_at: null,
      winner_id: null,
    };
    const { svc, locks, saved, emitted } = setup(tttBeef, game);
    await svc.applyMove('b1', I, { position: 0 });
    expect(locks).toEqual(['pessimistic_write']);
    expect(saved).toHaveLength(1);
    expect(emitted).toEqual([AppEvents.beefGameBoardUpdate]);
  });

  it('applyMove: scheitert das Speichern, geht kein Event raus', async () => {
    const game = {
      beef_id: 'b1',
      game_type: 'tictactoe',
      state: new TicTacToeHandler().createInitialState(I, T),
      move_deadline_at: null,
      winner_id: null,
    };
    const { svc, emitted } = setup(tttBeef, game, { failSave: true });
    await expect(svc.applyMove('b1', I, { position: 0 })).rejects.toThrow(
      'db down',
    );
    expect(emitted).toEqual([]);
  });

  it('pressReady: der zweite Klick sieht den ersten (gesperrte Zeile) und startet den Kampf', async () => {
    const beef = {
      id: 'b1',
      status: BeefStatus.GAME_PENDING,
      initiator_id: I,
      target_id: T,
      game_type: 'tictactoe',
      game_deadline_at: new Date(Date.now() + 60_000),
    };
    const game = {
      beef_id: 'b1',
      game_type: 'tictactoe',
      state: {},
      initiator_ready: true,
      target_ready: false,
    };
    const { svc, locks, saved, emitted } = setup(beef, game);
    await svc.pressReady('b1', T);
    expect(locks).toEqual(['pessimistic_write']);
    expect(game.target_ready && game.initiator_ready).toBe(true);
    expect(beef.status).toBe(BeefStatus.IN_GAME);
    expect(saved).toEqual([game, beef]);
    expect(emitted).toEqual([AppEvents.beefGameStateUpdate]);
  });
});

describe('BeefGameService — Mastermind: kein Geheimcode nach aussen (P4B-9)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const mmBeef = {
    id: 'b1',
    status: BeefStatus.IN_GAME,
    initiator_id: I,
    target_id: T,
    game_type: 'mastermind',
  };
  const mkGame = () => ({
    beef_id: 'b1',
    game_type: 'mastermind',
    state: new MastermindHandler().createInitialState(I, T),
    initiator_ready: true,
    target_ready: true,
    move_deadline_at: null,
    winner_id: null,
  });

  it('Zug-Antwort enthaelt weder secret_code noch state noch Tipps des Gegners', async () => {
    const game: any = mkGame();
    game.state.target_guesses = [
      { code: ['R', 'R', 'R', 'R'], exact: 1, partial: 0 },
    ];
    const { svc } = setup(mmBeef, game);
    const res = await svc.applyMove('b1', I, { guess: ['R', 'G', 'B', 'Y'] });
    expect(JSON.stringify(res)).not.toContain('secret_code');
    expect(typeof (res as any).state).toBe('string');
    expect((res as any).initiator.guesses).toHaveLength(1);
    expect((res as any).target).toEqual(
      expect.objectContaining({ redacted: true, guesses: [] }),
    );
  });

  it('Zuschauer sieht bis Spielende keine Tipps (getGame)', async () => {
    const game: any = mkGame();
    game.state.initiator_guesses = [
      { code: ['R', 'R', 'R', 'R'], exact: 1, partial: 0 },
    ];
    const { svc } = setup(mmBeef, game);
    (svc as any).gameRepo.findOne = async () => game;
    (svc as any).beefRepo = { findOne: async () => mmBeef };
    const view: any = await svc.getGame('b1', 'zuschauer');
    expect(view.initiator.guesses).toHaveLength(0);
    expect(view.target.guesses).toHaveLength(0);
    expect(JSON.stringify(view)).not.toContain('secret_code');
    game.winner_id = I;
    const after: any = await svc.getGame('b1', 'zuschauer');
    expect(after.initiator.guesses).toHaveLength(1);
  });
});
