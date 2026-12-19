/**
 * Reed-Solomon parity: a valid codeword must evaluate to zero at every
 * generator root (2^0 … 2^(ecLength-1)), and corrupting any byte must break
 * that. This is the property `rsEncode`'s long-division implementation is
 * written to guarantee.
 */
import { describe, expect, it } from 'vitest'
import { rsEncode, rsSyndromes } from './galois'

function codewordFor(data: Uint8Array, ecLength: number): Uint8Array {
  const parity = rsEncode(data, ecLength);
  const codeword = new Uint8Array(data.length + parity.length);
  codeword.set(data, 0);
  codeword.set(parity, data.length);
  return codeword;
}

describe('rsEncode / rsSyndromes', () => {
  it.each([2, 10, 18, 26])(
    'produces a codeword with zero syndromes at ecLength %i',
    (ecLength) => {
      const data = Uint8Array.from({ length: 40 }, (_, i) => (i * 37 + 11) & 0xff);

      const parity = rsEncode(data, ecLength);
      expect(parity).toHaveLength(ecLength);
      expect(rsSyndromes(codewordFor(data, ecLength), ecLength)).toEqual(
        new Array<number>(ecLength).fill(0),
      );
    },
  );

  it('detects a corrupted byte', () => {
    const data = Uint8Array.from({ length: 20 }, (_, i) => (i * 13 + 7) & 0xff);
    const codeword = codewordFor(data, 10);
    const corrupted = Uint8Array.from(codeword);
    corrupted[3] = (corrupted[3] ?? 0) ^ 0xff;

    expect(rsSyndromes(corrupted, 10).some((value) => value !== 0)).toBe(true);
  });

  it('handles empty data', () => {
    const parity = rsEncode(new Uint8Array(0), 10);

    expect(parity).toHaveLength(10);
    expect(rsSyndromes(codewordFor(new Uint8Array(0), 10), 10)).toEqual(
      new Array<number>(10).fill(0),
    );
  });
});
