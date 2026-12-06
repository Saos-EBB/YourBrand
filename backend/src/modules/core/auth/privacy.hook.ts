import type { PrivacyHook } from '../../../common/privacy/privacy-hook';

// Datenschutz: Spalten mit Bezug auf users, Export und Verhalten bei Kontoloeschung (common/privacy/privacy-hook.ts)
export const authPrivacyHook: PrivacyHook = {
    module: 'auth',
    columns: {
        'refresh_tokens.user_id': { onDelete: 'pseudonymize', exported: false },
    },
};
