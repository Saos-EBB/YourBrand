import type { PrivacyHook } from '../../../common/privacy/privacy-hook';

// Datenschutz: Spalten mit Bezug auf users, Export und Verhalten bei Kontoloeschung (common/privacy/privacy-hook.ts)
export const adminPrivacyHook: PrivacyHook = {
    module: 'admin',
    columns: {
        'admin_tickets.user_id': { onDelete: 'open', exported: false },
        'vulnerable_flag_audit.user_id': { onDelete: 'open', exported: false },
    },
};
