import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { PseudonymizationTask } from '../../modules/core/admin/tasks/pseudonymization.task';
import type { PrivacyHook } from './privacy-hook';
import { PRIVACY_HOOKS } from './privacy-hooks.registry';

const MIGRATIONS = join(__dirname, '../../../migrations');

/** Alle Spalten mit Fremdschluessel auf users(id), aus der Baseline und allen spaeteren Migrationen */
function userForeignKeys(): Set<string> {
    const fks = new Set<string>();
    const files = readdirSync(MIGRATIONS).filter((f) => /^\d+_.*\.sql$/.test(f));
    for (const file of files) {
        const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
        // pg_dump-Form (Baseline): ALTER TABLE ONLY public.x ADD CONSTRAINT … FOREIGN KEY (col) REFERENCES public.users(id)
        for (const m of sql.matchAll(/ALTER TABLE (?:ONLY )?public\.(\w+)\s+ADD CONSTRAINT \w+ FOREIGN KEY \((\w+)\) REFERENCES public\.users\(id\)/g)) {
            fks.add(`${m[1]}.${m[2]}`);
        }
        // Spalte mit REFERENCES in CREATE TABLE
        for (const t of sql.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?public\.(\w+) \(([\s\S]*?)\n\);/g)) {
            for (const m of t[2].matchAll(/\n\s+(\w+) [^\n]*REFERENCES public\.users\(id\)/g)) fks.add(`${t[1]}.${m[1]}`);
        }
        // nachtraeglich: ALTER TABLE … ADD COLUMN col … REFERENCES public.users(id)
        for (const m of sql.matchAll(/ALTER TABLE (?:ONLY )?(?:IF EXISTS )?public\.(\w+)\s+ADD COLUMN (?:IF NOT EXISTS )?(\w+) [^;]*?REFERENCES public\.users\(id\)/g)) {
            fks.add(`${m[1]}.${m[2]}`);
        }
    }
    return fks;
}

describe('Datenschutz-Hooks', () => {
    const declared = new Map<string, string>();
    for (const hook of PRIVACY_HOOKS) {
        for (const col of Object.keys(hook.columns)) {
            if (declared.has(col)) throw new Error(`${col} doppelt: ${declared.get(col)} und ${hook.module}`);
            declared.set(col, hook.module);
        }
    }

    it('jede Spalte mit Bezug auf users ist einem Modul-Hook zugeordnet', () => {
        const fks = userForeignKeys();
        expect(fks.size).toBeGreaterThan(50); // Parser findet die Baseline
        const missing = [...fks].filter((c) => !declared.has(c)).sort();
        // Neue Tabelle mit user-Bezug? In <modul>/privacy.hook.ts eintragen (common/privacy/privacy-hook.ts)
        expect(missing).toEqual([]);
    });

    it('kein Hook erklaert Spalten, die es nicht (mehr) gibt', () => {
        const fks = userForeignKeys();
        expect([...declared.keys()].filter((c) => !fks.has(c)).sort()).toEqual([]);
    });

    it("onDelete 'hook' nur mit deleteUser()", () => {
        for (const hook of PRIVACY_HOOKS) {
            const usesHook = Object.values(hook.columns).some((c) => c.onDelete === 'hook');
            if (usesHook) expect(typeof hook.deleteUser).toBe('function');
        }
    });

    it('Pseudonymisierung: erst alle Hooks, dann pseudonymize_user, alles in einer Transaktion', async () => {
        const calls: string[] = [];
        const manager = { query: jest.fn(async (sql: string) => { calls.push(sql); }) };
        const dataSource = {
            query: jest.fn(async () => [{ id: 'u1' }]),
            transaction: jest.fn(async (fn: (m: unknown) => Promise<void>) => { calls.push('BEGIN'); await fn(manager); calls.push('COMMIT'); }),
        };
        const cronLock = { runOnce: async (_n: string, _g: number, fn: () => Promise<void>) => fn() };
        const task = new PseudonymizationTask(dataSource as never, cronLock as never);
        const hook = (name: string): PrivacyHook => ({
            module: name, columns: {}, deleteUser: async (id) => { calls.push(`${name}:${id}`); },
        });
        task.hooks = [hook('chat'), { module: 'ohne', columns: {} }, hook('media')];

        await task.run();

        expect(calls).toEqual(['BEGIN', 'chat:u1', 'media:u1', 'SELECT pseudonymize_user($1)', 'COMMIT']);
    });
});
