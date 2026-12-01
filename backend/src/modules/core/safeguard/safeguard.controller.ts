import { Body, Controller, Get, Header, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { OwnerGuard } from '../../../common/guards/owner.guard';
import { JwtGuard } from '../../../common/guards/jwt.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RequiresModule } from '../../../common/tenant/requires-module.decorator';
import { loadTenantConfig } from '../../../common/tenant/tenant-config.loader';
import { SafeguardCasesService } from './safeguard-cases.service';
import { SafeguardFlagsService } from './safeguard-flags.service';
import { CATEGORY_CHOICES, SCORE_CHOICES } from './safeguard-rubric';
import { DecideCaseDto } from './dto/decide-case.dto';
import { CreateAppealDto, DecideAppealDto } from './dto/appeal.dto';
import { SafeguardAppealsService } from './safeguard-appeals.service';
import { SafeguardTransparencyService } from './safeguard-transparency.service';
import { JwtAllowBannedGuard } from '../../../common/guards/jwt-allow-banned.guard';

// Mod-Queue (Admin und Owner; RolesGuard laesst den Owner bei 'admin' durch) und die
// Schutzhinweis-Flags fuer den Browser.
@RequiresModule('safeguard')
@Controller('safeguard')
export class SafeguardController {
    constructor(
        private readonly cases: SafeguardCasesService,
        private readonly flags: SafeguardFlagsService,
        private readonly appeals: SafeguardAppealsService,
        private readonly transparency: SafeguardTransparencyService,
    ) { }

    // ---- Betroffene Person (DSA Art. 17 Begruendung, Art. 20 Widerspruch) ----
    // Auch fuer Gesperrte: mit normalem Token oder dem Widerspruchs-Schluessel aus dem Login.

    @UseGuards(JwtAllowBannedGuard)
    @Get('decisions')
    myDecisions(@Req() req: any) {
        return this.appeals.myDecisions(req.user.sub);
    }

    @UseGuards(JwtAllowBannedGuard)
    @Get('decisions/:id')
    myDecision(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
        return this.appeals.myDecision(req.user.sub, id);
    }

    @UseGuards(JwtAllowBannedGuard)
    @Post('decisions/:id/appeal')
    appeal(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateAppealDto) {
        return this.appeals.appeal(req.user.sub, id, dto.text);
    }

    // ---- Widersprueche pruefen (Admin/Owner) ----

    @UseGuards(JwtGuard, RolesGuard)
    @Roles('admin')
    @Get('appeals')
    listAppeals(@Req() req: any, @Query('status') status?: string) {
        return this.appeals.list(req.user.sub, status === 'decided' ? 'decided' : 'open');
    }

    @UseGuards(JwtGuard, RolesGuard)
    @Roles('admin')
    @Post('appeals/:id/decision')
    decideAppeal(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideAppealDto) {
        return this.appeals.decide(req.user.sub, req.user.role, id, dto);
    }

    // Teil E: Muster fuer den Schutzhinweis, nur wenn nudge an ist. Muster bekommen nur
    // Minderjaehrige und als schutzbeduerftig Markierte; alle anderen eine leere Liste.
    // Der Abgleich laeuft im Browser, der Server erfaehrt keine Treffer.
    @UseGuards(JwtGuard)
    @Get('nudge-flags')
    async nudgeFlags(@Req() req: any) {
        if (!loadTenantConfig().safeguard.nudge) throw new NotFoundException();
        const protectedUser = await this.cases.isProtected(req.user.sub);
        return { flags: protectedUser ? this.flags.nudgeFlags() : [] };
    }

    @UseGuards(JwtGuard, RolesGuard)
    @Roles('admin')
    @Get('rubric')
    rubric() {
        return {
            scores: SCORE_CHOICES.map((c) => ({ score: c.label, description: c.description })),
            categories: CATEGORY_CHOICES.map((c) => ({ category: c.label, description: c.description })),
        };
    }

    @UseGuards(JwtGuard, RolesGuard)
    @Roles('admin')
    @Get('stats')
    stats() {
        return this.cases.stats();
    }

    // Massen-Export von Gespraechsausschnitten: nur der Owner
    // DSA-Transparenzdatenbank: Stand der Meldungen, abgelehnte erneut versuchen (Owner)
    @UseGuards(JwtGuard, OwnerGuard)
    @Get('transparency')
    transparencyStatus() {
        return this.transparency.status();
    }

    @UseGuards(JwtGuard, OwnerGuard)
    @Post('transparency/:puid/retry')
    async transparencyRetry(@Param('puid') puid: string) {
        if (!(await this.transparency.retry(puid))) throw new NotFoundException('Keine abgelehnte Meldung mit dieser Kennung');
        return { ok: true };
    }

    @UseGuards(JwtGuard, OwnerGuard)
    @Get('labels/export')
    @Header('Content-Type', 'application/x-ndjson; charset=utf-8')
    @Header('Content-Disposition', 'attachment; filename="safeguard-labels.jsonl"')
    exportLabels(@Req() req: any) {
        return this.cases.exportLabels(req.user.sub);
    }

    @UseGuards(JwtGuard, RolesGuard)
    @Roles('admin')
    @Get('cases/count')
    count() {
        return this.cases.openCount();
    }

    @UseGuards(JwtGuard, RolesGuard)
    @Roles('admin')
    @Get('cases')
    list(@Query('status') status?: string) {
        return this.cases.list(status === 'decided' ? 'decided' : 'open');
    }

    @UseGuards(JwtGuard, RolesGuard)
    @Roles('admin')
    @Get('cases/:id')
    get(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
        return this.cases.get(req.user.sub, id);
    }

    @UseGuards(JwtGuard, RolesGuard)
    @Roles('admin')
    @Post('cases/:id/decision')
    decide(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideCaseDto) {
        return this.cases.decide(req.user.sub, id, dto, req.user.role);
    }
}
