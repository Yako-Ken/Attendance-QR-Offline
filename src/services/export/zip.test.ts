/**
 * Stored-ZIP reader: round-trips what the writer produces and throws (rather
 * than silently truncating) when declared sizes run past the archive.
 */
import { describe, expect, it } from 'vitest'
import { createZipArchive, readStoredZip } from './zip'

const encoder = new TextEncoder();
const FIXED_DATE = new Date('2026-10-01T09:00:00.000Z');

function archive(): Uint8Array {
  return createZipArchive(
    [
      { path: 'xl/workbook.xml', data: encoder.encode('<workbook/>') },
      { path: 'xl/worksheets/sheet1.xml', data: encoder.encode('<worksheet/>') },
    ],
    FIXED_DATE,
  );
}

describe('readStoredZip', () => {
  it('round-trips entry paths and data', () => {
    const entries = readStoredZip(archive());

    expect(entries.map((entry) => entry.path)).toEqual([
      'xl/workbook.xml',
      'xl/worksheets/sheet1.xml',
    ]);
    expect(new TextDecoder().decode(entries[0]?.data)).toBe('<workbook/>');
    expect(new TextDecoder().decode(entries[1]?.data)).toBe('<worksheet/>');
  });

  it('throws on a truncated archive', () => {
    const valid = archive();
    const truncated = valid.slice(0, valid.length - 10);

    expect(() => readStoredZip(truncated)).toThrow();
  });

  it('throws when a declared entry size extends past the archive', () => {
    const corrupted = Uint8Array.from(archive());
    const view = new DataView(corrupted.buffer, corrupted.byteOffset, corrupted.byteLength);

    // Find the first central-directory header and inflate its declared size.
    let central = -1;
    for (let i = 0; i + 4 <= corrupted.length; i += 1) {
      if (view.getUint32(i, true) === 0x02014b50) {
        central = i;
        break;
      }
    }
    expect(central).toBeGreaterThanOrEqual(0);
    view.setUint32(central + 24, 0xfffffff0, true);

    expect(() => readStoredZip(corrupted)).toThrow(/extends past the archive/);
  });
});
