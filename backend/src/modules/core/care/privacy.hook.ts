import type { PrivacyHook } from '../../../common/privacy/privacy-hook';

// Datenschutz: Spalten mit Bezug auf users, Export und Verhalten bei Kontoloeschung (common/privacy/privacy-hook.ts)
export const carePrivacyHook: PrivacyHook = {
    module: 'care',
    columns: {
        'managed_accounts.user_id': { onDelete: 'open', exported: false },
        'managed_accounts.caretaker_id': { onDelete: 'open', exported: false },
        'organizations.owner_user_id': { onDelete: 'open', exported: false },
        'org_members.user_id': { onDelete: 'open', exported: false },
    },
};
