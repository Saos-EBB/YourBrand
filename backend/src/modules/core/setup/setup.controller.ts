import { Body, Controller, Get, Headers, Inject, Post, Req, ForbiddenException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'crypto';
import { SkipThrottle } from '@nestjs/throttler';
import Redis from 'ioredis';
import { REDIS_CLIENT } from '../../../common/redis/redis.constants';
import { SetupService } from './setup.service';
import { CreateOwnerDto } from './dto/create-owner.dto';

const SETUP_MAX_ATTEMPTS = 5;

// SETUP_TOKEN kommt aus der .env des Mandanten (tenants/<slug>/.env bzw. backend/.env).
// Ohne Token in der Umgebung bleibt /setup zu. Hashen macht beide Seiten gleich lang für timingSafeEqual.
const sha = (v: string) => createHash('sha256').update(v).digest();
function setupTokenOk(given: string | undefined): boolean {
    const expected = process.env.SETUP_TOKEN;
    if (!expected || !given) return false;
    return timingSafeEqual(sha(given), sha(expected));
}

@Controller('setup')
@SkipThrottle()
export class SetupController {
    constructor(
        private readonly setupService: SetupService,
        @Inject(REDIS_CLIENT) private readonly redis: Redis,
    ) {}

    @Get('status')
    getStatus() {
        return this.setupService.getStatus();
    }

    @Post()
    async createOwner(
        @Body() dto: CreateOwnerDto,
        @Req() req: any,
        @Headers('x-setup-token') token: string | undefined,
    ) {
        // req.ip statt rohem X-Forwarded-For (fälschbar), trust proxy steht in main.ts
        const ip = req.ip ?? 'unknown';

        // Permanent counter (no TTL) — same lifetime semantics as before, but now
        // shared across instances instead of reset on every process restart.
        const attempts = await this.redis.incr(`setup:attempts:${ip}`);
        if (attempts > SETUP_MAX_ATTEMPTS) {
            throw new ForbiddenException('Zu viele Setup-Versuche von dieser IP');
        }
        if (!setupTokenOk(token)) throw new ForbiddenException('Setup-Token fehlt oder ist falsch');

        return this.setupService.createOwner(dto);
    }
}
