import { Ask, askField } from './jev-client';
import {
  buildPrefix,
  buildPrompt,
  CATEGORY_CHOICES,
  CaseCategory,
  EvalInput,
  formatContext,
  LabelExample,
  Score,
  SCORE_CHOICES,
} from './safeguard-rubric';

export interface Evaluation {
  score: Score;
  category: CaseCategory | null;
  model: string;
}

// Stuft einen Fall ein. null = kein brauchbares Urteil (Modell aus, Antwort unbrauchbar):
// der Fall geht dann ohne Score in die Mod-Queue.
export interface SafeguardEvaluator {
  readonly name: string;
  evaluate(input: EvalInput): Promise<Evaluation | null>;
}

export class JevEvaluator implements SafeguardEvaluator {
  private prefix: string;

  constructor(
    private readonly ask: Ask,
    readonly name: string,
    examples: LabelExample[] = [],
  ) {
    this.prefix = buildPrefix(examples);
  }

  // Neue Beispiele aus Mod-Urteilen (taeglich): neuer Praefix, einmal neu gerechnet
  setExamples(examples: LabelExample[]): void {
    this.prefix = buildPrefix(examples);
  }

  async evaluate(input: EvalInput): Promise<Evaluation | null> {
    const context = formatContext(input);
    const score = await askField(
      this.ask,
      buildPrompt(this.prefix, context, 'schwere'),
      SCORE_CHOICES,
    );
    if (score === null) return null;
    // Kategorie ist Zusatz: ohne sie bleibt der Score gueltig
    const category = await askField(
      this.ask,
      buildPrompt(this.prefix, context, 'kategorie'),
      CATEGORY_CHOICES,
    );
    return { score, category, model: this.name };
  }
}
