import { IsOptional, IsString } from 'class-validator';

// Passwort ist Pflicht, sobald das Konto eins hat (Pruefung im Service). Optional nur fuer
// Konten ohne password_hash (reiner Google-Login), die heute keine Registrierung erzeugt.
export class DeleteAccountDto {
    @IsOptional()
    @IsString()
    current_password?: string;
}
