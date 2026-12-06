import type { PrivacyHook } from '../../../common/privacy/privacy-hook';

// Datenschutz: Spalten mit Bezug auf users, Export und Verhalten bei Kontoloeschung (common/privacy/privacy-hook.ts)
export const teethPrivacyHook: PrivacyHook = {
    module: 'teeth',
    columns: {
        'teeth.owner_id': { onDelete: 'open', exported: false },
        'teeth.from_user_id': { onDelete: 'open', exported: false },
        'tooth_chains.user_id': { onDelete: 'open', exported: false },
    },
};
