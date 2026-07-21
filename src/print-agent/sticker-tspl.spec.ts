import { buildStickerTspl, MAX_COPIES } from './sticker-tspl';

/** TSPL is ASCII commands wrapped around binary bitmap data. */
const commands = (data: Buffer) => data.toString('latin1');
const printCmd = (data: Buffer) => commands(data).match(/PRINT [^\r]*/)?.[0];

describe('sticker-tspl', () => {
  const BASE = { barcode: '8850999320014', price: 25000 };

  describe('quantity', () => {
    it('repeats the label via PRINT copies rather than resending the job', () => {
      const three = buildStickerTspl({ ...BASE, quantity: 3 });

      expect(printCmd(three)).toBe('PRINT 1,3');
      // One PRINT, one BARCODE, one bitmap — the printer does the repeating, so
      // three copies cost the same bytes as one.
      expect(commands(three).match(/PRINT /g)).toHaveLength(1);
      expect(commands(three).match(/BARCODE /g)).toHaveLength(1);
      expect(three.length).toBe(buildStickerTspl(BASE).length);
    });

    it('prints a single label when quantity is omitted', () => {
      expect(printCmd(buildStickerTspl(BASE))).toBe('PRINT 1,1');
    });

    it('accepts the maximum copy count', () => {
      expect(printCmd(buildStickerTspl({ ...BASE, quantity: MAX_COPIES }))).toBe(
        `PRINT 1,${MAX_COPIES}`,
      );
    });

    it.each([0, -1, 1.5, MAX_COPIES + 1])('rejects quantity %p', (quantity) => {
      expect(() => buildStickerTspl({ ...BASE, quantity })).toThrow(/quantity/);
    });
  });

  describe('label content', () => {
    it('sets up the label size with gap sensing', () => {
      const text = commands(buildStickerTspl(BASE));
      expect(text).toMatch(/SIZE \d+ mm,\d+ mm/);
      expect(text).toMatch(/GAP \d+ mm,0 mm/);
      expect(text).toContain('CLS');
    });

    it('draws the barcode with human-readable digits below it', () => {
      const cmd = printCmd(buildStickerTspl(BASE));
      expect(cmd).toBeDefined();
      const barcode = commands(buildStickerTspl(BASE)).match(
        /BARCODE ([^\r]*)/,
      )![1];
      // Symbology choice is covered separately; this guards the rest of the row.
      const [, , , height, humanReadable] = barcode.split(',');
      expect(Number(height)).toBeGreaterThan(0);
      expect(humanReadable).toBe('1');
      expect(barcode).toContain(`"${BASE.barcode}"`);
    });

    it('keeps the barcode inside the label as content grows', () => {
      const widths = ['12345', '8850999320014', 'ABC-123456789012'].map((bc) => {
        const [x, , , , , , narrow] = commands(buildStickerTspl({ ...BASE, barcode: bc }))
          .match(/BARCODE ([^\r]*)/)![1]
          .split(',');
        return { x: Number(x), narrow: Number(narrow) };
      });

      // Longer content forces narrower bars so the symbol still fits 50mm.
      expect(widths[0].narrow).toBeGreaterThan(widths[2].narrow);
      for (const w of widths) expect(w.x).toBeGreaterThanOrEqual(0);
    });
  });

  describe('symbology', () => {
    const typeOf = (barcode: string) =>
      commands(buildStickerTspl({ ...BASE, barcode }))
        .match(/BARCODE ([^\r]*)/)![1]
        .split(',')[2];

    it('uses EAN-13 for a valid retail barcode', () => {
      // 885… is a Thai GS1 prefix; the trailing 4 is the correct check digit.
      expect(typeOf('8850999320014')).toBe('"EAN13"');
    });

    it('falls back to Code 128 when the check digit is wrong', () => {
      // Printing this as EAN-13 would either be refused by the printer or scan
      // as a different product, so it must not be treated as one.
      expect(typeOf('8850999320015')).toBe('"128"');
    });

    it.each(['885099932001', '88509993200141', 'ABC-12345'])(
      'uses Code 128 for non-EAN content %p',
      (barcode) => {
        expect(typeOf(barcode)).toBe('"128"');
      },
    );

    it('fits EAN-13 with wider bars than Code 128 would allow', () => {
      const narrowOf = (barcode: string) =>
        Number(
          commands(buildStickerTspl({ ...BASE, barcode }))
            .match(/BARCODE ([^\r]*)/)![1]
            .split(',')[6],
        );
      // EAN-13 is 95 modules against Code 128's 123, so it earns a wider bar.
      expect(narrowOf('8850999320014')).toBeGreaterThan(
        narrowOf('8850999320015'),
      );
    });
  });

  describe('barcode validation', () => {
    it.each(['', '   '])('rejects empty barcode %p', (barcode) => {
      expect(() => buildStickerTspl({ ...BASE, barcode })).toThrow(/barcode/);
    });

    it('rejects content that would break out of the TSPL quoted string', () => {
      expect(() => buildStickerTspl({ ...BASE, barcode: 'AB"CD' })).toThrow(
        /quote/,
      );
    });

    it('rejects non-ASCII content Code 128 cannot encode', () => {
      expect(() => buildStickerTspl({ ...BASE, barcode: 'ສິນຄ້າ' })).toThrow(
        /ASCII/,
      );
    });
  });
});
