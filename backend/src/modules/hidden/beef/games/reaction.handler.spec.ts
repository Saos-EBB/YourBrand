import { ReactionHandler } from './reaction.handler';

describe('ReactionHandler', () => {
    const h = new ReactionHandler();
    const I = 'initiator-id';
    const T = 'target-id';
    const afterGo = () => ({ ...h.createInitialState(I, T), go_sent_at: 1000 });

    it('Klick vor GO ist Fehlstart: Spiel vorbei, Klickender verliert', () => {
        const { newState, finished } = h.applyMove(h.createInitialState(I, T), { received_at_ms: 500 }, 'initiator');
        expect(finished).toBe(true);
        expect(h.getWinner(newState as any, I, T)).toBe(T);
    });

    it('schnellere Reaktion gewinnt', () => {
        let s: any = afterGo();
        ({ newState: s } = h.applyMove(s, { received_at_ms: 1300 }, 'initiator'));
        const { newState, finished } = h.applyMove(s, { received_at_ms: 1200 }, 'target');
        expect(finished).toBe(true);
        expect(h.getWinner(newState as any, I, T)).toBe(T);
    });

    it('nur der erste Klick zählt', () => {
        let s: any = afterGo();
        ({ newState: s } = h.applyMove(s, { received_at_ms: 1300 }, 'initiator'));
        ({ newState: s } = h.applyMove(s, { received_at_ms: 1900 }, 'initiator'));
        expect(s.initiator_reaction_ms).toBe(300);
        expect(h.hasActed(s, 'initiator')).toBe(true);
        expect(h.hasActed(s, 'target')).toBe(false);
    });
});
