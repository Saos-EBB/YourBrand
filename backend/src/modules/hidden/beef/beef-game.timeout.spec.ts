import { moveTimeoutWinner } from './beef-game.service';
import { ReactionHandler } from './games/reaction.handler';
import { MastermindHandler } from './games/mastermind.handler';
import { RpsHandler } from './games/rps.handler';
import { TicTacToeHandler } from './games/tictactoe.handler';

describe('moveTimeoutWinner', () => {
    const I = 'initiator-id';
    const T = 'target-id';

    it.each([
        ['reaction', new ReactionHandler()],
        ['mastermind', new MastermindHandler()],
        ['rps', new RpsHandler()],
    ])('%s: niemand hat gehandelt → Unentschieden (nicht mehr automatisch der Initiator)', (_n, h: any) => {
        expect(moveTimeoutWinner(h, h.createInitialState(I, T), I, T)).toBeNull();
    });

    it('reaction: nur das Target hat geklickt → Target gewinnt', () => {
        const h = new ReactionHandler();
        const { newState } = h.applyMove({ ...h.createInitialState(I, T), go_sent_at: 1 }, { received_at_ms: 200 }, 'target');
        expect(moveTimeoutWinner(h, newState, I, T)).toBe(T);
    });

    it('mastermind: Initiator gelöst, Target trödelt → Initiator gewinnt', () => {
        const h = new MastermindHandler();
        const s = h.createInitialState(I, T);
        const { newState } = h.applyMove(s, { guess: s.secret_code }, 'initiator');
        expect(moveTimeoutWinner(h, newState, I, T)).toBe(I);
    });

    it('tictactoe (rundenbasiert): wer am Zug ist, verliert', () => {
        const h = new TicTacToeHandler();
        expect(moveTimeoutWinner(h, h.createInitialState(I, T), I, T)).toBe(T);
    });
});
