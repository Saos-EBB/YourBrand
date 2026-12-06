import type { PrivacyHook } from '../../../common/privacy/privacy-hook';

// Datenschutz: Spalten mit Bezug auf users, Export und Verhalten bei Kontoloeschung (common/privacy/privacy-hook.ts)
export const profilePrivacyHook: PrivacyHook = {
    module: 'profile',
    columns: {
        'profiles.user_id': { onDelete: 'pseudonymize', exported: true, note: 'Nickname-Platzhalter, bio/city/location/photo_id geleert' },
        'profile_sensitive_data.user_id': { onDelete: 'pseudonymize', exported: true, note: 'Art. 9, geloescht' },
        'consent_logs.user_id': { onDelete: 'pseudonymize', exported: true, note: 'auf System-User umgehaengt (Nachweispflicht)' },
        'user_interests.user_id': { onDelete: 'open', exported: true },
        'blocks.blocker_id': { onDelete: 'open', exported: true },
        'blocks.blocked_id': { onDelete: 'open', exported: false },
    },
};
