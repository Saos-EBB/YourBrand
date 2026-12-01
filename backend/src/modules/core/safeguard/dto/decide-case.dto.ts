import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { CATEGORY_CHOICES } from '../safeguard-rubric';

export const MOD_ACTIONS = ['none', 'warning', 'ban'] as const;
export type ModAction = (typeof MOD_ACTIONS)[number];

export class DecideCaseDto {
    // Stufe nach der Rubrik (0 harmlos ... 5 akute Gefahr)
    @IsInt() @Min(0) @Max(5)
    score!: number;

    @IsOptional() @IsIn(CATEGORY_CHOICES.map((c) => c.label))
    category?: string;

    @IsIn(MOD_ACTIONS)
    action!: ModAction;

    @IsOptional() @IsString() @MaxLength(2000)
    note?: string;

    // Flag-ids, die zu breit sind (gehen in die Statistik pro Flag)
    @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) @MaxLength(100, { each: true })
    flagsTooBroad?: string[];
}
