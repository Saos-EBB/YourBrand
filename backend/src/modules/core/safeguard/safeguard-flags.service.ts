import { Injectable, Logger } from '@nestjs/common';
import * as path from 'path';
import {
  tenantDir,
  tenantSlug,
} from '../../../common/tenant/tenant-config.loader';
import {
  CompiledFlag,
  FlagHit,
  loadFlags,
  matchFlags,
  SafeguardPart,
} from './safeguard-flags';

// Haelt die Flag-Liste des Mandanten. Geladen im Konstruktor: eine kaputte Liste
// laesst den Start abbrechen, statt still ohne Flags zu laufen.
@Injectable()
export class SafeguardFlagsService {
  private readonly logger = new Logger(SafeguardFlagsService.name);
  readonly flags: CompiledFlag[];

  constructor() {
    this.flags = loadFlags({
      tenantFile: path.join(tenantDir(), tenantSlug(), 'safeguard-flags.json'),
    });
    this.logger.log(`${this.flags.length} Flags geladen`);
  }

  match(text: string, part: SafeguardPart): FlagHit[] {
    return matchFlags(text, this.flags, part);
  }

  // Fuer den Schutzhinweis im Browser: nur Flags mit parts "nudge", ohne Notizen und Beispiele
  nudgeFlags(): {
    id: string;
    category: string;
    match: string;
    patterns: string[];
  }[] {
    return this.flags
      .filter((f) => f.parts.includes('nudge'))
      .map(({ id, category, match, patterns }) => ({
        id,
        category,
        match,
        patterns,
      }));
  }
}
