import {
    IsBoolean,
    IsDateString,
    IsEnum,
    IsInt,
    IsNumber,
    IsOptional,
    IsString,
    Matches,
    Max,
    MaxLength,
    Min,
    MinLength,
    registerDecorator,
    ValidationOptions,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { FontSizeOption, GenderOption, LookingForOption, StatusMessageOption } from '../entities/profile.entity';

export const MIN_AGE_YEARS = 18;

// Echtes Datum, nicht in der Zukunft, mindestens MIN_AGE_YEARS alt (die DB hat dafuer einen CHECK; ohne
// diese Pruefung wurde daraus ein 500)
export function IsAdultBirthdate(options?: ValidationOptions) {
    return (object: object, propertyName: string) =>
        registerDecorator({
            name: 'isAdultBirthdate',
            target: object.constructor,
            propertyName,
            options: { message: `Du musst mindestens ${MIN_AGE_YEARS} Jahre alt sein`, ...options },
            validator: {
                validate(value: unknown) {
                    if (typeof value !== 'string') return false;
                    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
                    if (!m) return false;
                    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
                    const date = new Date(Date.UTC(y, mo - 1, d));
                    if (date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return false;
                    const now = new Date();
                    const limit = Date.UTC(now.getUTCFullYear() - MIN_AGE_YEARS, now.getUTCMonth(), now.getUTCDate());
                    return date.getTime() <= limit;
                },
            },
        });
}

export class UpdateProfileDto {
    @IsOptional()
    @IsString()
    @MinLength(3)
    @MaxLength(30)
    @Matches(/^[a-zA-Z0-9_\-\.]{3,30}$/, {
        message: 'nickname darf nur Buchstaben, Ziffern, _, - und . enthalten',
    })
    nickname?: string;

    @IsOptional()
    @IsString()
    @MaxLength(1000)
    bio?: string;

    @IsOptional()
    @IsString()
    @MaxLength(100)
    city?: string;

    @IsOptional()
    @Transform(({ value }) => value !== undefined && value !== null ? parseFloat(value) : value)
    @IsNumber()
    @Min(-90)
    @Max(90)
    lat?: number;

    @IsOptional()
    @Transform(({ value }) => value !== undefined && value !== null ? parseFloat(value) : value)
    @IsNumber()
    @Min(-180)
    @Max(180)
    lng?: number;

    @IsOptional()
    @IsBoolean()
    lang_simple?: boolean;

    @IsOptional()
    @IsEnum(FontSizeOption)
    font_size?: FontSizeOption;

    @IsOptional()
    @IsBoolean()
    high_contrast?: boolean;

    @IsOptional()
    @IsInt()
    @Min(1)
    @Max(500)
    search_radius_km?: number;

    @IsOptional()
    @IsDateString()
    @IsAdultBirthdate()
    birthdate?: string;

    @IsOptional()
    @IsBoolean()
    is_published?: boolean;

    @IsOptional()
    @IsEnum(GenderOption)
    gender?: GenderOption;

    @IsOptional()
    @IsEnum(LookingForOption)
    looking_for?: LookingForOption;

    @IsOptional()
    @IsBoolean()
    profanity_filter?: boolean;

    @IsOptional()
    @IsBoolean()
    status_visible?: boolean;

    @IsOptional()
    @IsBoolean()
    show_bio?: boolean;

    @IsOptional()
    @IsBoolean()
    show_city?: boolean;

    @IsOptional()
    @IsBoolean()
    show_age?: boolean;

    @IsOptional()
    @IsBoolean()
    show_gender?: boolean;

    @IsOptional()
    @IsBoolean()
    show_interests?: boolean;

    @IsOptional()
    @IsBoolean()
    show_audio?: boolean;

    @IsOptional()
    @IsEnum(StatusMessageOption)
    status_message?: StatusMessageOption;
}
