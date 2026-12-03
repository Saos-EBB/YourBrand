import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { CATEGORY_CHOICES } from '../safeguard-rubric';
import {
  SANCTION_ACTIONS,
  SUSPEND_DURATIONS,
  type SanctionAction,
  type SuspendDuration,
} from '../safeguard-sanctions';

export class DecideCaseDto {
  // Stufe nach der Rubrik (0 harmlos ... 5 akute Gefahr)
  @IsInt()
  @Min(0)
  @Max(5)
  score!: number;

  @IsOptional()
  @IsIn(CATEGORY_CHOICES.map((c) => c.label))
  category?: string;

  // Stufen siehe safeguard-sanctions.ts
  @IsIn(SANCTION_ACTIONS)
  action!: SanctionAction;

  // nur bei action = suspend
  @ValidateIf((o) => o.action === 'suspend')
  @IsIn(SUSPEND_DURATIONS)
  duration?: SuspendDuration;

  // Nachricht, Profiltext oder Aushang entfernen
  @IsOptional()
  @IsBoolean()
  removeContent?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  // Flag-ids, die zu breit sind (gehen in die Statistik pro Flag)
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  flagsTooBroad?: string[];
}
