import type { EntityManager } from 'typeorm';

/**
 * Datenschutz-Hooks pro Modul (Idee aus YourBrand.0.1: privacy_hooks.py je App).
 *
 * Jedes Modul erklaert in `<modul>/privacy.hook.ts`, welche Spalten mit Bezug auf `users` es besitzt, ob sie im
 * DSGVO-Export (Art. 15) landen und was bei der Kontoloeschung mit ihnen passiert. privacy-hooks.registry.ts
 * sammelt alle Hooks in fester Reihenfolge; privacy-hooks.spec.ts liest alle Fremdschluessel auf users aus den
 * Migrationen und schlaegt fehl, sobald eine Spalte keinem Hook zugeordnet ist. Ein neues Modul kann seine
 * personenbezogenen Daten also nicht mehr "vergessen".
 *
 * Hintergrund: users-Zeilen werden nie geloescht (Grabstein, pseudonymize_user()), darum greift
 * ON DELETE CASCADE bei der Kontoloeschung nicht – jede Tabelle braucht eine eigene Entscheidung.
 */
export type OnDelete =
    /** wird in pseudonymize_user() (SQL, Migration 017) geloescht oder anonymisiert */
    | 'pseudonymize'
    /** loescht/anonymisiert deleteUser() dieses Hooks */
    | 'hook'
    /** bleibt wegen Aufbewahrungs- oder Nachweispflicht; Grund in note */
    | 'keep-retention'
    /** nur Bearbeiter-Bezug (Admin hat geprueft/entschieden); die Person dahinter ist ueber den Grabstein anonym */
    | 'keep-actor'
    /** noch nicht entschieden: bleibt heute unveraendert stehen */
    | 'open';

export interface PrivacyColumn {
    onDelete: OnDelete;
    /** steht im DSGVO-Export (gdpr-export.processor.ts) */
    exported: boolean;
    note?: string;
}

export interface PrivacyHook {
    module: string;
    /** Schluessel 'tabelle.spalte', jede Spalte mit Fremdschluessel auf users(id) */
    columns: Record<string, PrivacyColumn>;
    /** laeuft bei der Pseudonymisierung in derselben Transaktion, vor pseudonymize_user() */
    deleteUser?(userId: string, manager: EntityManager): Promise<void>;
}
