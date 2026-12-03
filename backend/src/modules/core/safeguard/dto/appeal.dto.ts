import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

// Widerspruch der betroffenen Person
export class CreateAppealDto {
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  text!: string;
}

// Entscheidung ueber einen Widerspruch (Admin/Owner). reply geht an die Person.
export class DecideAppealDto {
  @IsIn(['upheld', 'reversed'])
  outcome!: 'upheld' | 'reversed';

  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  reply!: string;

  // Neue Stufe nach der Rubrik, korrigiert Fall und Lernbeispiel (nur bei reversed)
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(5)
  score?: number;
}
