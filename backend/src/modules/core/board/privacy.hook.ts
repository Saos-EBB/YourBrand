import type { PrivacyHook } from '../../../common/privacy/privacy-hook';

// Datenschutz: Spalten mit Bezug auf users, Export und Verhalten bei Kontoloeschung (common/privacy/privacy-hook.ts)
export const boardPrivacyHook: PrivacyHook = {
    module: 'board',
    columns: {
        'board_posts.author_id': { onDelete: 'open', exported: false },
        'board_public_consents.user_id': { onDelete: 'open', exported: false },
        'board_tears.user_id': { onDelete: 'open', exported: false },
    },
};
