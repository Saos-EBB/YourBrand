import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Request, Response } from 'express';
import { QueryFailedError } from 'typeorm';

// Postgres-Fehler, die keine Serverfehler sind: Konflikte aus parallelen Requests (UNIQUE/FK) und
// Abfragen, die das statement_timeout abgebrochen hat. Ohne diese Zuordnung wurde jeder davon eine 500.
const PG_STATUS: Record<string, { status: HttpStatus; message: string }> = {
    '23505': { status: HttpStatus.CONFLICT, message: 'Konflikt: Eintrag existiert bereits' },
    '23503': { status: HttpStatus.CONFLICT, message: 'Konflikt: verknuepfter Eintrag fehlt oder wird noch verwendet' },
    '23P01': { status: HttpStatus.CONFLICT, message: 'Konflikt: Anfrage laeuft bereits' },
    // Kaputte UUID/Zahl im Pfad oder Body: Eingabefehler, ohne Postgres-Details nach aussen
    '22P02': { status: HttpStatus.BAD_REQUEST, message: 'Ungültige Eingabe' },
    '57014': { status: HttpStatus.SERVICE_UNAVAILABLE, message: 'Zeitlimit ueberschritten, bitte erneut versuchen' },
};

// Erwartbar unter Last und von Clients ausgeloest; im Log nur mit Level debug (main.ts schaltet debug aus).
// body-parser (express) wirft zu grosse Bodys als http-error mit type 'entity.too.large', keine HttpException
const isPayloadTooLarge = (e: unknown) =>
    !(e instanceof HttpException) && (e as { type?: string })?.type === 'entity.too.large';

const QUIET_STATUS = new Set([401, 403, 404, 429]);

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
    private readonly logger = new Logger(HttpExceptionFilter.name);

    catch(exception: unknown, host: ArgumentsHost): void {
        const ctx = host.switchToHttp();
        const request = ctx.getRequest<Request>();
        const response = ctx.getResponse<Response>();

        const pg = exception instanceof QueryFailedError
            ? PG_STATUS[(exception.driverError as { code?: string })?.code ?? '']
            : undefined;

        const tooLarge = isPayloadTooLarge(exception);
        const status = exception instanceof HttpException
            ? exception.getStatus()
            : tooLarge ? HttpStatus.PAYLOAD_TOO_LARGE : pg?.status ?? HttpStatus.INTERNAL_SERVER_ERROR;

        const exceptionResponse = exception instanceof HttpException
            ? exception.getResponse()
            : tooLarge ? 'Anfrage zu groß' : pg?.message ?? null;

        // Rate-Limit: nicht den internen Klassennamen ("ThrottlerException: ...") nach aussen geben
        const message = status === HttpStatus.TOO_MANY_REQUESTS
            ? 'Zu viele Anfragen, bitte spaeter erneut versuchen'
            : typeof exceptionResponse === 'object' && exceptionResponse !== null
            ? (exceptionResponse as any).message ?? 'Internal server error'
            : exceptionResponse ?? 'Internal server error';

        const error = typeof exceptionResponse === 'object' && exceptionResponse !== null
            ? (exceptionResponse as any).error ?? HttpStatus[status]
            : HttpStatus[status];

        const line = `${new Date().toISOString()} | req:${request.headers?.['x-request-id'] ?? '-'} | ${request.method} ${request.url.split('?')[0]} | ${status} | userId:${(request['user'] as any)?.sub ?? 'unauthenticated'} | ${Array.isArray(message) ? message.join(', ') : message}`;
        // Nur Serverfehler sind ERROR, mit Stack (sonst ist die Ursache nur aus Nebenlogs zu raten). Erwartbare 4xx
        // (Token abgelaufen, Rate-Limit, Bot auf falschen Pfaden) fluteten sonst das Log, gerade wenn es brennt.
        if (status >= 500) {
            this.logger.error(line, exception instanceof Error ? exception.stack : undefined);
        } else if (QUIET_STATUS.has(status)) {
            this.logger.debug(line);
        } else {
            this.logger.warn(line);
        }

        if (status === HttpStatus.SERVICE_UNAVAILABLE && pg) response.set('Retry-After', '2');
        // Gesperrt beim Login: Widerspruchs-Schluessel mitgeben (einziges Zusatzfeld, bewusst nur dieses)
        const appealToken = typeof exceptionResponse === 'object' && exceptionResponse !== null
            ? (exceptionResponse as any).appealToken
            : undefined;
        response.status(status).json({
            statusCode: status,
            error,
            message,
            ...(typeof appealToken === 'string' ? { appealToken } : {}),
        });
    }
}
