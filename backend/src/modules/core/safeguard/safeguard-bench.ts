// Bench: wie gut trifft JEV die Mod-Urteile? Laeuft gegen safeguard_labels mit dem
// aktuellen Prompt (Rubrik). Vor jeder Aenderung an Rubrik, Beschreibungen oder
// Beispiel-Auswahl laufen lassen und nur uebernehmen, was besser ist.
//
//   SAFEGUARD_LLM_HOST=http://localhost:8090 npm run safeguard:bench -- [--limit=200] [--with-examples]
//
// --with-examples: Beispiele wie im Betrieb in den Praefix, gemessen nur an den uebrigen Labels.
import 'dotenv/config';
import { DataSource } from 'typeorm';
import { tenantInfra } from '../../../common/tenant/tenant-infra.helper';
import { askField, httpAsk, jevOptionsFromEnv } from './jev-client';
import { agreement, excerpt, selectExamples, type LabelRow } from './safeguard-learning';
import { buildPrefix, buildPrompt, RUBRIC_VERSION, SCORE_CHOICES } from './safeguard-rubric';

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}`));
const limit = Number(arg('limit')?.split('=')[1] ?? 500);
const withExamples = !!arg('with-examples');

async function main() {
    const opts = jevOptionsFromEnv();
    if (!opts) throw new Error('SAFEGUARD_LLM_HOST fehlt');
    const ds = new DataSource({
        type: 'postgres',
        host: process.env.DB_HOST ?? 'localhost',
        port: parseInt(process.env.DB_PORT ?? '5432', 10),
        database: tenantInfra().database,
        username: process.env.DB_USER ?? '',
        password: process.env.DB_PASSWORD ?? '',
    });
    await ds.initialize();
    const rows: LabelRow[] = await ds.query(
        `SELECT context, ai_score, mod_score, mod_category, created_at FROM safeguard_labels ORDER BY created_at DESC LIMIT $1`,
        [limit],
    );
    await ds.destroy();

    const examples = withExamples ? selectExamples(rows) : [];
    const used = new Set(examples.map((e) => e.context));
    const testRows = rows.filter((r) => !used.has(excerpt(r.context).slice(0, 300)));
    const prefix = buildPrefix(examples);
    const ask = httpAsk(opts);

    console.log(`Rubrik v${RUBRIC_VERSION}, Modell ${opts.model}, ${testRows.length} Labels${withExamples ? `, ${examples.length} Beispiele im Praefix` : ''}`);
    const pairs: { ai: number | null; mod: number }[] = [];
    const confusion = Array.from({ length: 6 }, () => Array(6).fill(0) as number[]);
    let n = 0;
    for (const r of testRows) {
        const ai = await askField(ask, buildPrompt(prefix, r.context, 'schwere'), SCORE_CHOICES);
        pairs.push({ ai, mod: r.mod_score });
        if (ai !== null) confusion[r.mod_score][ai]++;
        if (++n % 20 === 0) console.log(`  ${n}/${testRows.length}`);
    }
    const now = agreement(pairs);
    const before = agreement(testRows.map((r) => ({ ai: r.ai_score, mod: r.mod_score })));
    console.log('\n            jetzt     beim Fall (gespeicherter JEV-Score)');
    for (const k of ['exact', 'withinOne', 'meanAbsError'] as const) {
        console.log(`${k.padEnd(12)}${String(now[k]).padEnd(10)}${before[k]}`);
    }
    console.log(`ohne Urteil ${pairs.filter((p) => p.ai === null).length}`);
    console.log('\nZeilen = Mod, Spalten = JEV (0-5)');
    confusion.forEach((row, i) => console.log(`${i}  ${row.map((v) => String(v).padStart(4)).join('')}`));
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
