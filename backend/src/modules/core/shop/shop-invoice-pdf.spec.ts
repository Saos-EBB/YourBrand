import { renderInvoicePdf, type InvoicePdfData } from './shop-invoice-pdf';
import { vatBreakdown } from './shop-invoice';

// Echte pdfkit-Erzeugung (kein Mock): faengt Aenderungen beim pdfkit-Update ab (0.20 hat Breaking Changes
// bei Buffer/Uint8Array, Standard-Schriften und Exports).
const line = (i: number) => ({
  quantity: 1 + (i % 3),
  title: `Artikel ${i} mit Umlauten äöüß und Euro-Zeichen €`,
  sku: `SKU-${i}`,
  unitGrossCents: 1190,
  grossCents: 1190 * (1 + (i % 3)),
  vatRate: 19,
});

const data = (n: number): InvoicePdfData => {
  const lines = Array.from({ length: n }, (_, i) => line(i));
  return {
    kind: 'invoice',
    number: 'RE-2026-000042',
    issuedAt: new Date('2026-12-03T10:00:00Z'),
    serviceDate: '03.12.2026',
    orderNo: 'B-1001',
    seller: {
      name: 'Beispiel GmbH',
      address: 'Musterstr. 1\n12345 Musterstadt',
      email: 'shop@example.com',
      vatId: 'DE123456789',
    },
    buyer: { name: 'Kim Käufer', address: 'Hauptstr. 2\n54321 Köln' },
    lines,
    shippingCents: 490,
    breakdown: vatBreakdown(lines, 490),
    paymentNote: 'Bezahlt per Karte (Stripe).',
  };
};

const pageCount = (pdf: Buffer) =>
  (pdf.toString('latin1').match(/\/Type \/Page\b(?!s)/g) ?? []).length;

describe('renderInvoicePdf (echtes pdfkit)', () => {
  it('liefert ein gueltiges PDF als Buffer (fuer die bytea-Spalte)', async () => {
    const pdf = await renderInvoicePdf(data(3));
    expect(Buffer.isBuffer(pdf)).toBe(true);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.subarray(-16).toString('latin1')).toContain('%%EOF');
    expect(pdf.length).toBeGreaterThan(1500);
    expect(pageCount(pdf)).toBe(1);
  });

  it('Seitenumbruch: viele Positionen ergeben mehrere Seiten', async () => {
    const pdf = await renderInvoicePdf(data(80));
    expect(pageCount(pdf)).toBeGreaterThan(1);
    expect(pdf.subarray(-16).toString('latin1')).toContain('%%EOF');
  });

  it('Stornorechnung wird ebenfalls erzeugt', async () => {
    const d = data(1);
    const pdf = await renderInvoicePdf({
      ...d,
      kind: 'credit_note',
      number: 'ST-2026-000001',
      correctsNumber: 'RE-2026-000042',
    });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
