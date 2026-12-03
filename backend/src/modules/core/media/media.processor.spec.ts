import sharp from 'sharp';
import { MediaProcessor } from './media.processor';
import { ModerationStatus } from './entities/media-upload.entity';
import * as storage from '../../../common/storage/object-storage.helper';

jest.mock('../../../common/storage/object-storage.helper');

// Original liegt unter rawKey; danach darf es nie liegen bleiben.
describe('MediaProcessor', () => {
  const job = {
    data: {
      mediaId: 'm1',
      storageKey: 'profiles/u.webp',
      rawKey: 'profiles/raw/u.webp',
      userId: 'u',
    },
  } as any;
  let mediaRepo: { update: jest.Mock };
  let processor: MediaProcessor;

  beforeEach(() => {
    jest.resetAllMocks();
    mediaRepo = { update: jest.fn() };
    const userRepo = { findOne: jest.fn().mockResolvedValue(null) };
    processor = new MediaProcessor(
      mediaRepo as any,
      userRepo as any,
      {} as any,
    );
  });

  it('kaputtes Bild: Original geloescht, Medium abgelehnt, nichts veroeffentlicht', async () => {
    (storage.downloadObject as jest.Mock).mockResolvedValue(
      Buffer.from('kein bild'),
    );
    await processor.process(job);
    expect(storage.deleteObject).toHaveBeenCalledWith('profiles/raw/u.webp');
    expect(storage.uploadObject).not.toHaveBeenCalled();
    expect(mediaRepo.update).toHaveBeenCalledWith(
      'm1',
      expect.objectContaining({ moderation_status: ModerationStatus.REJECTED }),
    );
  });

  it('gutes Bild: verarbeitet unter storageKey, Original geloescht', async () => {
    const png = await sharp({
      create: { width: 20, height: 20, channels: 3, background: '#fff' },
    })
      .png()
      .toBuffer();
    (storage.downloadObject as jest.Mock).mockResolvedValue(png);
    await processor.process(job);
    expect(storage.uploadObject).toHaveBeenCalledWith(
      'profiles/u.webp',
      expect.any(Buffer),
      'image/webp',
    );
    expect(storage.deleteObject).toHaveBeenCalledWith('profiles/raw/u.webp');
    expect(mediaRepo.update).not.toHaveBeenCalledWith(
      'm1',
      expect.objectContaining({ moderation_status: ModerationStatus.REJECTED }),
    );
  });
});
