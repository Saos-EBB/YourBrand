import { IsBoolean } from 'class-validator';

export class UpdateInterestFlagDto {
    @IsBoolean()
    is_green!: boolean;
}
