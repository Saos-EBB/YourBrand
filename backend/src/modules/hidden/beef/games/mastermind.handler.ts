import { BadRequestException, Injectable } from '@nestjs/common';
import { GameHandler, MoveResult } from './game-handler.interface';

const CODE_LENGTH = 4;
const MAX_GUESSES = 8;
const COLORS = ['R', 'G', 'B', 'Y', 'P', 'O'] as const;
type Color = typeof COLORS[number];

interface Guess {
    code: Color[];
    exact: number;
    partial: number;
    submitted_at: number; // server timestamp ms
}

interface MastermindState {
    secret_code: Color[];              // same code for both players
    initiator_guesses: Guess[];
    target_guesses: Guess[];
    winner_id: string | null;
    round: number;                     // increments on tie, new code each round
}

function generateCode(): Color[] {
    return Array.from({ length: CODE_LENGTH }, () => COLORS[Math.floor(Math.random() * COLORS.length)]);
}

function score(secret: Color[], guess: Color[]): { exact: number; partial: number } {
    let exact = 0;
    const sl: (Color | null)[] = [...secret];
    const gl: (Color | null)[] = [...guess];
    for (let i = 0; i < CODE_LENGTH; i++) {
        if (secret[i] === guess[i]) { exact++; sl[i] = null; gl[i] = null; }
    }
    let partial = 0;
    for (let i = 0; i < CODE_LENGTH; i++) {
        if (gl[i] === null) continue;
        const j = sl.indexOf(gl[i] as Color);
        if (j !== -1) { partial++; sl[j] = null; }
    }
    return { exact, partial };
}

@Injectable()
export class MastermindHandler implements GameHandler {
    readonly gameType = 'mastermind';
    readonly realtime = true; // both players guess simultaneously

    createInitialState(_i: string, _t: string): MastermindState {
        return {
            secret_code: generateCode(),
            initiator_guesses: [],
            target_guesses: [],
            winner_id: null,
            round: 1,
        };
    }

    // move = { guess: Color[]; submitted_at?: number }
    // submitted_at is injected server-side by BeefGameService; optional for tests
    applyMove(state: MastermindState, move: { guess: Color[]; submitted_at?: number }, playerId: string): MoveResult {
        const role = playerId === 'initiator' ? 'initiator' : 'target';
        const guessCode = move?.guess;
        if (!Array.isArray(guessCode) || guessCode.length !== CODE_LENGTH || !guessCode.every(c => COLORS.includes(c)))
            throw new BadRequestException('Ungültiger Tipp');
        const own = role === 'initiator' ? state.initiator_guesses : state.target_guesses;
        // Nach Loesung oder MAX_GUESSES ist Schluss, sonst raet man beliebig weiter
        if (own.length >= MAX_GUESSES || own.some(g => g.exact === CODE_LENGTH))
            throw new BadRequestException('Keine Versuche mehr');
        const next: MastermindState = {
            ...state,
            initiator_guesses: [...state.initiator_guesses],
            target_guesses: [...state.target_guesses],
        };

        const submittedAt = move.submitted_at ?? Date.now();
        const { exact, partial } = score(state.secret_code, move.guess);
        const guess: Guess = { code: move.guess, exact, partial, submitted_at: submittedAt };

        if (role === 'initiator') next.initiator_guesses.push(guess);
        else next.target_guesses.push(guess);

        const iSolved = next.initiator_guesses.some(g => g.exact === CODE_LENGTH);
        const tSolved = next.target_guesses.some(g => g.exact === CODE_LENGTH);
        const iExhausted = next.initiator_guesses.length >= MAX_GUESSES;
        const tExhausted = next.target_guesses.length >= MAX_GUESSES;

        const bothDone = (iSolved || iExhausted) && (tSolved || tExhausted);
        if (!bothDone) return { newState: next, finished: false };

        // Both done — determine winner
        if (iSolved && !tSolved) { next.winner_id = 'initiator'; return { newState: next, finished: true }; }
        if (tSolved && !iSolved) { next.winner_id = 'target'; return { newState: next, finished: true }; }
        if (!iSolved && !tSolved) {
            // Neither solved — new round (No-Draw Rule)
            return { newState: this.newRound(next), finished: false };
        }

        // Both solved — compare by submitted_at of correct guess
        const iTime = next.initiator_guesses.find(g => g.exact === CODE_LENGTH)!.submitted_at;
        const tTime = next.target_guesses.find(g => g.exact === CODE_LENGTH)!.submitted_at;
        if (iTime < tTime) { next.winner_id = 'initiator'; return { newState: next, finished: true }; }
        if (tTime < iTime) { next.winner_id = 'target'; return { newState: next, finished: true }; }

        // Exact same ms — new round (No-Draw Rule, extremely rare)
        return { newState: this.newRound(next), finished: false };
    }

    getWinner(state: MastermindState, initiatorId: string, targetId: string): string | null {
        if (state.winner_id === 'initiator') return initiatorId;
        if (state.winner_id === 'target') return targetId;
        return null;
    }

    getPlayerToMove(state: MastermindState, _initiatorId: string, _targetId: string): string | null {
        if (state.winner_id) return null;
        return null; // both move simultaneously
    }

    // Fertig = geloest oder alle Versuche verbraucht; wer fertig ist und auf den Gegner wartet, gewinnt den Timeout
    hasActed(state: MastermindState, role: 'initiator' | 'target'): boolean {
        const guesses = role === 'initiator' ? state.initiator_guesses : state.target_guesses;
        return guesses.length >= MAX_GUESSES || guesses.some(g => g.exact === CODE_LENGTH);
    }

    shapeBoardUpdate(state: MastermindState, _initiatorId: string, _targetId: string, _finished: boolean): Record<string, any> {
        const toPlayerState = (guesses: Guess[]) => ({
            guesses: guesses.map(g => ({ guess: g.code, exact: g.exact, partial: g.partial })),
            solved: guesses.some(g => g.exact === CODE_LENGTH),
            attempts: guesses.length,
        });
        return {
            initiator: toPlayerState(state.initiator_guesses),
            target: toPlayerState(state.target_guesses),
        };
    }

    private newRound(state: MastermindState): MastermindState {
        return {
            secret_code: generateCode(),
            initiator_guesses: [],
            target_guesses: [],
            winner_id: null,
            round: state.round + 1,
        };
    }
}

// Spieler sehen nur die eigenen Tipps, vom Gegner nur Fortschritt; Zuschauer sehen bis Spielende
// von beiden nur den Fortschritt (sonst laesst sich der Code aus fremden Tipps ableiten).
// Gemeinsam fuer Socket (beef.gateway) und REST (beef-game.service getGame).
export function redactMastermindBoard(
    board: Record<string, any>, viewerId: string | undefined, initiatorId: string, targetId: string, finished = false,
): Record<string, any> {
    const hide = (p: { solved: boolean; attempts: number }) => ({ guesses: [], solved: p.solved, attempts: p.attempts, redacted: true });
    if (viewerId === initiatorId) return { initiator: board.initiator, target: hide(board.target) };
    if (viewerId === targetId) return { initiator: hide(board.initiator), target: board.target };
    if (finished) return { initiator: board.initiator, target: board.target };
    return { initiator: hide(board.initiator), target: hide(board.target) };
}
