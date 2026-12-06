import type { PrivacyHook } from '../../../common/privacy/privacy-hook';

// Datenschutz: Spalten mit Bezug auf users, Export und Verhalten bei Kontoloeschung (common/privacy/privacy-hook.ts)
export const notificationsPrivacyHook: PrivacyHook = {
    module: 'notifications',
    columns: {
        'notifications.user_id': { onDelete: 'open', exported: false },
        'notification_settings.user_id': { onDelete: 'open', exported: true },
    },
};
