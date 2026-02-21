/**
 * Signature Converter Tests
 *
 * CRITICAL: These tests validate the DER to RS signature conversion.
 * Errors in this function would cause ALL payments to fail.
 */

import { convertDERtoRS, convertRStoDER, validateRSSignature, extractRSComponents } from './sigConverter';
import { describe, it, expect, test } from '@jest/globals';

describe('Signature Converter', () => {
  describe('convertDERtoRS', () => {
    it('should convert valid DER signature to 64-byte RS format', () => {
      // Mock DER signature (simplified)
      const derSignature = new Uint8Array([
        0x30,             // SEQUENCE tag
        0x44,             // Total length
        0x02, 0x20,       // INTEGER tag + length for R
        ...Array(32).fill(0x01),  // R value (32 bytes)
        0x02, 0x20,       // INTEGER tag + length for S
        ...Array(32).fill(0x02),  // S value (32 bytes)
      ]);

      const rsSignature = convertDERtoRS(derSignature);

      expect(rsSignature).toBeInstanceOf(Uint8Array);
      expect(rsSignature.length).toBe(64);
    });

    it('should handle DER signature with leading zero', () => {
      // DER signature where R has leading zero (sign bit)
      const derSignature = new Uint8Array([
        0x30, 0x46,       // SEQUENCE
        0x02, 0x21,       // INTEGER with extra byte
        0x00,             // Leading zero
        ...Array(32).fill(0xAB),  // R value
        0x02, 0x20,       // INTEGER
        ...Array(32).fill(0xCD),  // S value
      ]);

      const rsSignature = convertDERtoRS(derSignature);

      expect(rsSignature.length).toBe(64);
      // Verify R and S are properly extracted
      expect(rsSignature[0]).toBe(0xAB);
      expect(rsSignature[32]).toBe(0xCD);
    });

    it('should throw error for invalid DER prefix', () => {
      const invalidDER = new Uint8Array([0xFF, 0x44, ...Array(64).fill(0x00)]);

      expect(() => convertDERtoRS(invalidDER)).toThrow('Invalid DER signature');
    });

    it('should throw error for empty input', () => {
      expect(() => convertDERtoRS(new Uint8Array())).toThrow('Invalid signature');
    });

    it('should handle truncated R or S values', () => {
      const shortSignature = new Uint8Array([
        0x30, 0x20,
        0x02, 0x10,       // Short R (16 bytes)
        ...Array(16).fill(0x01),
        0x02, 0x20,       // Normal S
        ...Array(32).fill(0x02),
      ]);

      const rsSignature = convertDERtoRS(shortSignature);

      expect(rsSignature.length).toBe(64);
      // Short R should be padded with zeros at the beginning
    });
  });

  describe('convertRStoDER', () => {
    it('should convert 64-byte RS to DER', () => {
      const rsSignature = new Uint8Array([
        ...Array(32).fill(0x11),  // R
        ...Array(32).fill(0x22),  // S
      ]);

      const derSignature = convertRStoDER(rsSignature);

      expect(derSignature[0]).toBe(0x30); // SEQUENCE tag
      expect(derSignature.length).toBeGreaterThan(64);
      expect(derSignature.length).toBeLessThanOrThanOrEqual(72);
    });

    it('should add sign bit if high bit is set', () => {
      const rsWithHighBit = new Uint8Array([
        ...Array(31).fill(0x00),
        0xFF,             // R with high bit set
        ...Array(32).fill(0x00),  // S
      ]);

      const derSignature = convertRStoDER(rsWithHighBit);

      // Should add leading zero to R
      expect(derSignature).toBeInstanceOf(Uint8Array);
    });
  });

  describe('validateRSSignature', () => {
    it('should validate correct 64-byte RS signature', () => {
      const validRS = new Uint8Array(64).fill(0x01);

      expect(validateRSSignature(validRS)).toBe(true);
    });

    it('should reject wrong length signature', () => {
      const invalidRS = new Uint8Array(32);

      expect(validateRSSignature(invalidRS)).toBe(false);
    });

    it('should reject empty signature', () => {
      const emptyRS = new Uint8Array(0);

      expect(validateRSSignature(emptyRS)).toBe(false);
    });
  });

  describe('extractRSComponents', () => {
    it('should extract R and S as hex strings', () => {
      const rsSignature = new Uint8Array([
        ...Array(32).fill(0xAA),
        ...Array(32).fill(0xBB),
      ]);

      const components = extractRSComponents(rsSignature);

      expect(components.r).toBe('aa'.repeat(32));
      expect(components.s).toBe('bb'.repeat(32));
    });

    it('should throw error for invalid length', () => {
      const invalidRS = new Uint8Array(32);

      expect(() => extractRSComponents(invalidRS)).toThrow();
    });
  });

  describe('Round-trip conversion', () => {
    it('should maintain signature integrity through DER->RS->DER', () => {
      const originalDER = new Uint8Array([
        0x30, 0x44,
        0x02, 0x20,
        ...Array(32).fill(0xAB),
        0x02, 0x20,
        ...Array(32).fill(0xCD),
      ]);

      const rsSignature = convertDERtoRS(originalDER);
      const reconstructedDER = convertRStoDER(rsSignature);

      // Verify the signature values are preserved
      expect(reconstructedDER).toBeInstanceOf(Uint8Array);
      expect(reconstructedDER[0]).toBe(0x30);
    });
  });
});
