import type { PrivacyHook } from '../../../common/privacy/privacy-hook';

// Datenschutz: Spalten mit Bezug auf users, Export und Verhalten bei Kontoloeschung (common/privacy/privacy-hook.ts)
export const beefPrivacyHook: PrivacyHook = {
    module: 'beef',
    columns: {
        'beefs.initiator_id': { onDelete: 'open', exported: false },
        'beefs.target_id': { onDelete: 'open', exported: false },
        'beefs.winner_id': { onDelete: 'open', exported: false },
        'beef_games.winner_id': { onDelete: 'open', exported: false },
        'beef_votes.voter_id': { onDelete: 'open', exported: false },
        'beef_comments.user_id': { onDelete: 'open', exported: false },
    },
};
