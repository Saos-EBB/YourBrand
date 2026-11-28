import { IsString, IsIn, IsInt, Min } from 'class-validator';

export class VoteBeefDto {
    @IsString()
    @IsIn(['initiator', 'target'])
    side!: 'initiator' | 'target';

    @IsInt()
    @Min(1)
    coins_wagered!: number;
}
