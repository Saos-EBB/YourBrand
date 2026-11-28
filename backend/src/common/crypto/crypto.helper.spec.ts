import { createCipheriv, randomBytes } from 'crypto';
import { decryptField, encryptField } from './crypto.helper';

const KEY = '0'.repeat(63) + '1';

describe('crypto.helper', () => {
    beforeAll(() => { process.env.APP_ENCRYPTION_KEY = KEY; });

    it('v2: verschluesselt mit Praefix und liest es zurueck', () => {
        const enc = encryptField('a@b.de');
        expect(enc.subarray(0, 3).toString()).toBe('v2:');
        expect(decryptField(enc)).toBe('a@b.de');
    });

    it('liest Altbestand (AES-256-CBC ohne Praefix)', () => {
        const iv = randomBytes(16);
        const c = createCipheriv('aes-256-cbc', Buffer.from(KEY, 'hex'), iv);
        const legacy = Buffer.concat([iv, c.update('alt@b.de', 'utf8'), c.final()]);
        expect(decryptField(legacy)).toBe('alt@b.de');
    });

    it('v2: manipuliertes Chiffrat wirft statt Unsinn zu liefern', () => {
        const enc = encryptField('a@b.de');
        enc[enc.length - 1] ^= 0x01;
        expect(() => decryptField(enc)).toThrow();
    });
});
