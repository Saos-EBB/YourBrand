import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import sharp from 'sharp';
import { deleteObject, downloadObject, uploadObject } from '../../../common/storage/object-storage.helper';
import { MEDIA_PROCESSING_QUEUE } from '../../../common/queue/queue.constants';
import { MediaUpload, ModerationStatus } from './entities/media-upload.entity';
import { User } from '../auth/entities/user.entity';
import { SystemSettingsService } from '../system-settings/system-settings.service';

interface ResizeAndWatermarkJob {
    mediaId: string;
    storageKey: string;
    rawKey?: string;
    userId: string;
}

// Hochgeladene Bilder sind nicht vertrauenswuerdig: Pixelgrenze gegen Dekompressionsbomben,
// kaputte Dateien brechen ab statt halb dekodiert weiterzulaufen.
const SHARP_INPUT = { limitInputPixels: 25e6, failOn: 'error' } as const;

// Registered as a provider ONLY in WorkerModule — never in MediaModule,
// which AppModule (and therefore the API process) also loads. See
// worker.module.ts's comment for why that separation matters.
@Processor(MEDIA_PROCESSING_QUEUE)
export class MediaProcessor extends WorkerHost {
    constructor(
        @InjectRepository(MediaUpload)
        private readonly mediaRepository: Repository<MediaUpload>,
        @InjectRepository(User)
        private readonly userRepository: Repository<User>,
        private readonly systemSettingsService: SystemSettingsService,
    ) {
        super();
    }

    private buildWatermarkSvg(text: string, imgWidth: number, imgHeight: number): Buffer {
        const fontSize = 14;
        const margin   = 12;
        // text-anchor="end" means x is the right edge of the text — gives a clean right margin
        const x = imgWidth - margin;
        const y = margin + fontSize;
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${imgWidth}" height="${imgHeight}">
  <defs>
    <filter id="ds">
      <feDropShadow dx="2" dy="2" stdDeviation="2" flood-color="#000000" flood-opacity="0.6"/>
    </filter>
  </defs>
  <text x="${x}" y="${y}"
    font-family="'Courier New',monospace"
    font-size="${fontSize}"
    font-weight="bold"
    fill="white"
    fill-opacity="0.75"
    text-anchor="end"
    filter="url(#ds)"
  >${text}</text>
</svg>`;
        return Buffer.from(svg);
    }

    async process(job: Job<ResizeAndWatermarkJob>): Promise<void> {
        const { mediaId, storageKey, userId } = job.data;
        // Jobs von vor der Trennung hatten das Original direkt unter storageKey.
        const rawKey = job.data.rawKey ?? storageKey;

        const rawBuf = await downloadObject(rawKey);

        const user = await this.userRepository.findOne({ where: { id: userId } });
        const publicId = user?.public_id;
        const prefix = publicId ? await this.systemSettingsService.getString('watermark_prefix', 'ID') : '';

        let finalBuf: Buffer;
        try {
            finalBuf = await this.render(rawBuf, publicId ? `#${prefix}-${publicId}` : null);
        } catch {
            // Nicht dekodierbar oder zu gross: Original (mit EXIF) sofort weg, Medium abgelehnt.
            // Kein erneuter Versuch, dasselbe Bild scheitert wieder.
            await deleteObject(rawKey);
            await this.mediaRepository.update(mediaId, {
                moderation_status: ModerationStatus.REJECTED,
                needs_review: false,
                review_rejected_reason: 'Bild konnte nicht verarbeitet werden',
            });
            return;
        }

        // Verarbeitetes Bild unter dem endgueltigen Key (= file_url), erst danach das Original loeschen.
        await uploadObject(storageKey, finalBuf, 'image/webp');
        if (rawKey !== storageKey) await deleteObject(rawKey);

        await this.mediaRepository.update(mediaId, {
            file_size_kb: Math.ceil(finalBuf.length / 1024),
        });
    }

    private async render(rawBuf: Buffer, watermarkText: string | null): Promise<Buffer> {
        const resizedBuf = await sharp(rawBuf, SHARP_INPUT)
            .resize(800, 800, { fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 80 })
            .toBuffer();
        if (!watermarkText) return resizedBuf;

        const { width = 800, height = 800 } = await sharp(resizedBuf, SHARP_INPUT).metadata();
        const watermarkSvg = this.buildWatermarkSvg(watermarkText, width, height);
        return sharp(resizedBuf, SHARP_INPUT)
            .composite([{ input: watermarkSvg, top: 0, left: 0 }])
            .toBuffer();
    }
}
