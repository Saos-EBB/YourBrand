import type { PrivacyHook } from '../../../common/privacy/privacy-hook';

// Datenschutz: Spalten mit Bezug auf users, Export und Verhalten bei Kontoloeschung (common/privacy/privacy-hook.ts)
export const systemSettingsPrivacyHook: PrivacyHook = {
    module: 'system-settings',
    columns: {
        'system_settings.updated_by': { onDelete: 'keep-actor', exported: false },
    },
};
