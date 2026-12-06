import type { PrivacyHook } from '../../../common/privacy/privacy-hook';

// Datenschutz: Spalten mit Bezug auf users, Export und Verhalten bei Kontoloeschung (common/privacy/privacy-hook.ts)
export const moderationPrivacyHook: PrivacyHook = {
    module: 'moderation',
    columns: {
        'reports.reporter_id': { onDelete: 'open', exported: true },
        'reports.reported_user_id': { onDelete: 'open', exported: false },
        'reports.reviewed_by': { onDelete: 'keep-actor', exported: false },
        'strikes.user_id': { onDelete: 'open', exported: true },
        'strikes.issued_by': { onDelete: 'keep-actor', exported: false },
        'profanity_flags.user_id': { onDelete: 'open', exported: false },
        'profanity_words.added_by': { onDelete: 'keep-actor', exported: false },
    },
};
