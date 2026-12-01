// Decorator-Metadaten: in Nest laedt das der Bootstrap, in Seeds/Jest nicht.
import 'reflect-metadata';
import { Type } from 'class-transformer';
import {
    ArrayMinSize, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsNumber, IsObject, IsOptional,
    IsString, Length, Matches, Max, Min, ValidateNested,
} from 'class-validator';
import { EEA_COUNTRIES, LAYOUT_FONTS, LAYOUT_NAVS, LAYOUT_RADII, SAFEGUARD_EVALUATORS, TENANT_LOCALES, TENANT_TIERS } from './tenant.types';
import type { LayoutFont, LayoutNav, LayoutRadius, SafeguardEvaluator, TenantLocale, TenantTier } from './tenant.types';

// Rohform von tenants/<slug>/tenant.json. Wird mit whitelist +
// forbidNonWhitelisted validiert: ein Tippfehler im Key (z.B. "modlues")
// bricht den Boot ab, statt still ignoriert zu werden.

// Nur Dateinamen, keine Pfade — die Assets liegen neben tenant.json.
const FILE_NAME = /^[\w-]+\.[a-z0-9]+$/i;

class BrandSchema {
    @IsString() @Length(1, 60)
    name!: string;

    @IsOptional() @Matches(FILE_NAME)
    logo?: string;

    @IsOptional() @Matches(FILE_NAME)
    favicon?: string;
}

class LayoutSchema {
    @IsOptional() @IsIn(LAYOUT_NAVS)
    nav?: LayoutNav;

    @IsOptional() @IsIn(LAYOUT_FONTS)
    font?: LayoutFont;

    @IsOptional() @IsIn(LAYOUT_RADII)
    radius?: LayoutRadius;

    @IsOptional() @IsNumber() @Min(1) @Max(1.5)
    textScale?: number;

    @IsOptional() @IsBoolean()
    assist?: boolean;

    // Inhalt im Loader geprueft (Keys aus NAV_KEYS, Texte kurz)
    @IsOptional() @IsObject()
    labels?: Record<string, unknown>;
}

class ThemeSchema {
    @IsIn(['dark', 'light'])
    default!: 'dark' | 'light';

    // Inhalt wird im Loader geprueft (Keys/Werte), class-validator kann
    // Record-Eintraege nicht direkt validieren.
    @IsOptional() @IsObject()
    tokens?: Record<string, string>;

    // Nur im dunklen bzw. hellen Modus, ueberschreiben tokens
    @IsOptional() @IsObject()
    dark?: Record<string, string>;

    @IsOptional() @IsObject()
    light?: Record<string, string>;

    @IsOptional() @ValidateNested() @Type(() => LayoutSchema)
    layout?: LayoutSchema;
}

class LocaleSchema {
    @IsIn(TENANT_LOCALES)
    default!: TenantLocale;

    @IsArray() @ArrayMinSize(1) @IsIn(TENANT_LOCALES, { each: true })
    available!: TenantLocale[];
}

class ModulesSchema {
    @IsOptional() @IsBoolean() chat?: boolean;
    @IsOptional() @IsBoolean() matching?: boolean;
    @IsOptional() @IsBoolean() payments?: boolean;
    @IsOptional() @IsBoolean() hidden?: boolean;
    @IsOptional() @IsBoolean() board?: boolean;
    @IsOptional() @IsBoolean() caretaker?: boolean;
    @IsOptional() @IsBoolean() orgs?: boolean;
    @IsOptional() @IsBoolean() shop?: boolean;
    @IsOptional() @IsBoolean() safeguard?: boolean;
}

class SafeguardSchema {
    @IsOptional() @IsBoolean() public?: boolean;
    @IsOptional() @IsBoolean() reports?: boolean;
    @IsOptional() @IsBoolean() nudge?: boolean;
    @IsOptional() @IsIn(SAFEGUARD_EVALUATORS) evaluator?: SafeguardEvaluator;
    @IsOptional() @IsInt() @Min(1) @Max(3650) retentionDays?: number;
    @IsOptional() @IsBoolean() transparencyDb?: boolean;
    @IsOptional() @IsArray() @ArrayMinSize(1) @IsIn(EEA_COUNTRIES, { each: true }) territorialScope?: string[];
}

class LegalSchema {
    @IsString() @Length(1, 120)
    name!: string;

    @IsString() @Length(1, 300)
    address!: string;

    @IsEmail()
    email!: string;

    // USt-IdNr. (DE + 9 Ziffern) bzw. Steuernummer — eins davon braucht der Shop
    @IsOptional() @Matches(/^DE\d{9}$/)
    vatId?: string;

    @IsOptional() @IsString() @Length(5, 30)
    taxNumber?: string;
}

export class TenantConfigSchema {
    @Matches(/^[a-z][a-z0-9-]{1,30}$/)
    slug!: string;

    @ValidateNested() @Type(() => BrandSchema)
    brand!: BrandSchema;

    @ValidateNested() @Type(() => ThemeSchema)
    theme!: ThemeSchema;

    @ValidateNested() @Type(() => LocaleSchema)
    locale!: LocaleSchema;

    @IsIn(TENANT_TIERS)
    tier!: TenantTier;

    @IsOptional() @ValidateNested() @Type(() => ModulesSchema)
    modules?: ModulesSchema;

    @ValidateNested() @Type(() => LegalSchema)
    legal!: LegalSchema;

    @IsOptional() @ValidateNested() @Type(() => SafeguardSchema)
    safeguard?: SafeguardSchema;

    @IsOptional() @Matches(/^[a-z][a-z0-9-]{1,30}$/)
    seed?: string;

    // Demo: so viele Tage "laeuft" der Mandant schon (seed-backdate.ts)
    @IsOptional() @IsInt() @Min(1) @Max(3650)
    seedAgeDays?: number;
}
