import { GdprExportProcessor } from './gdpr-export.processor';

// Echte pdfkit-Erzeugung des DSGVO-Exports (private buildPdf) mit minimalen Zeilen
describe('GdprExportProcessor.buildPdf (echtes pdfkit)', () => {
  it('erzeugt ein PDF als Buffer', async () => {
    const proc = new GdprExportProcessor({} as any, {} as any) as unknown as {
      buildPdf: (...rows: unknown[]) => Promise<Buffer>;
    };
    const user = { id: 'u1', email_hash: 'x', created_at: new Date() };
    const pdf: Buffer = await proc.buildPdf(
      [user],
      [{ nickname: 'Kim', city: 'Köln' }],
      [],
      [],
      [],
      [],
      [],
      [],
      [],
      [],
      [],
      [],
      [],
      [],
      [],
    );
    expect(Buffer.isBuffer(pdf)).toBe(true);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.subarray(-16).toString('latin1')).toContain('%%EOF');
  });
});
