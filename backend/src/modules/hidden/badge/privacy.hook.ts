import type { PrivacyHook } from '../../../common/privacy/privacy-hook';

// Datenschutz: Spalten mit Bezug auf users, Export und Verhalten bei Kontoloeschung (common/privacy/privacy-hook.ts)
export const badgePrivacyHook: PrivacyHook = {
    module: 'badge',
    columns: {
        'badges.user_id': { onDelete: 'open', exported: false },
    },
};
