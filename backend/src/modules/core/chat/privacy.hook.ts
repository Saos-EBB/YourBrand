import type { PrivacyHook } from '../../../common/privacy/privacy-hook';

// Datenschutz: Spalten mit Bezug auf users, Export und Verhalten bei Kontoloeschung (common/privacy/privacy-hook.ts)
export const chatPrivacyHook: PrivacyHook = {
    module: 'chat',
    columns: {
        'conversations.user_a_id': { onDelete: 'open', exported: false },
        'conversations.user_b_id': { onDelete: 'open', exported: false },
        'messages.sender_id': { onDelete: 'open', exported: true, note: 'Export nur die letzten 100' },
        'messages.flagged_by': { onDelete: 'keep-actor', exported: false },
        'contact_requests.sender_id': { onDelete: 'open', exported: true },
        'contact_requests.receiver_id': { onDelete: 'open', exported: true },
    },
};
