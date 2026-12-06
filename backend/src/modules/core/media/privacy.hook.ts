import type { PrivacyHook } from '../../../common/privacy/privacy-hook';

// Datenschutz: Spalten mit Bezug auf users, Export und Verhalten bei Kontoloeschung (common/privacy/privacy-hook.ts)
export const mediaPrivacyHook: PrivacyHook = {
    module: 'media',
    columns: {
        'media_uploads.uploaded_by': { onDelete: 'open', exported: true, note: 'Dateien im Storage bleiben ebenfalls' },
        'media_uploads.reviewed_by': { onDelete: 'keep-actor', exported: false },
    },
};
