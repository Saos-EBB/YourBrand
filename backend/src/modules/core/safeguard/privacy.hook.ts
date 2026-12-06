import type { PrivacyHook } from '../../../common/privacy/privacy-hook';

// Datenschutz: Spalten mit Bezug auf users, Export und Verhalten bei Kontoloeschung (common/privacy/privacy-hook.ts)
export const safeguardPrivacyHook: PrivacyHook = {
    module: 'safeguard',
    columns: {
        'safeguard_cases.subject_user_id': { onDelete: 'open', exported: false, note: 'snippet hat eigene Aufbewahrungsfrist' },
        'safeguard_appeals.user_id': { onDelete: 'open', exported: false },
        'safeguard_appeals.decided_by': { onDelete: 'keep-actor', exported: false },
    },
};
