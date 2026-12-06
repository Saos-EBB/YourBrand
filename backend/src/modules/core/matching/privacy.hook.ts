import type { PrivacyHook } from '../../../common/privacy/privacy-hook';

// Datenschutz: Spalten mit Bezug auf users, Export und Verhalten bei Kontoloeschung (common/privacy/privacy-hook.ts)
export const matchingPrivacyHook: PrivacyHook = {
    module: 'matching',
    columns: {
        'matches.user_a_id': { onDelete: 'open', exported: false },
        'matches.user_b_id': { onDelete: 'open', exported: false },
        'swipes.swiper_id': { onDelete: 'open', exported: false },
        'swipes.swiped_id': { onDelete: 'open', exported: false },
    },
};
