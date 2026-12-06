import type { PrivacyHook } from '../../../common/privacy/privacy-hook';

// Datenschutz: Spalten mit Bezug auf users, Export und Verhalten bei Kontoloeschung (common/privacy/privacy-hook.ts)
export const paymentPrivacyHook: PrivacyHook = {
    module: 'payment',
    columns: {
        'payment_logs.user_id': { onDelete: 'pseudonymize', exported: true, note: 'auf System-User umgehaengt (§ 147 AO)' },
        'subscriptions.user_id': { onDelete: 'open', exported: true },
    },
};
