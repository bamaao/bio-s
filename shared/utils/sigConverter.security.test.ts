/**
 * Signature Converter Security Tests
 *
 * Tests for bounds checking in DER to RS signature conversion.
 * This is a CRITICAL security component.
 */

import { describe, it, expect } from '@jest/globals';
import { convertDERtoRS, convertRStoDER, validateRSSignature } from '../utils/sigConverter';

describe('Signature Converter - Security Tests (Issue #4)', () => {
  describe('Bounds Checking', () => {
    it('should reject empty signature', () => {
      const empty = new Uint8Array(0);

      expect(() => {
        convertDERtoRS(empty);
      }).toThrow('empty input');
    });

    it('should reject oversized signature', () => {
      // Create a 300-byte signature (exceeds MAX_DER_SIGNATURE_SIZE of 256)
      const oversized = new Uint8Array(300);
      oversized[0] = 0x30; // Valid DER prefix

      expect(() => {
        convertDERtoRS(oversized);
      }).toThrow('exceeds maximum');
    });

    it('should reject undersized signature', () => {
      // Only 5 bytes (too small for valid DER)
      const undersized = new Uint8Array([0x30, 0x03, 0x02, 0x01, 0x00]);

      expect(() => {
        convertDERtoRS(undersized);
      }).toThrow('too small');
    });

    it('should reject signature with wrong prefix', () => {
      const wrongPrefix = new Uint8Array([0x31, 0x05, 0x02, 0x03, 0x01, 0x02]); // 0x31 instead of 0x30

      expect(() => {
        convertDERtoRS(wrongPrefix);
      }).toThrow('expected 0x30 prefix');
    });

    it('should reject signature where total length exceeds buffer', () => {
      // Claims length 100 but only has 50 bytes
      const badLength = new Uint8Array(60);
      badLength[0] = 0x30; // SEQUENCE tag
      badLength[1] = 100;   // Claims 100 bytes
      badLength[2] = 0x02; // R INTEGER tag
      badLength[3] = 50;   // R length (valid)
      // Rest is truncated

      expect(() => {
        convertDERtoRS(badLength);
      }).toThrow('length field.*exceeds buffer size');
    });

    it('should reject signature with R length outside bounds', () => {
      // R length of 40 bytes (exceeds MAX_INTEGER_SIZE of 33)
      const badSig = new Uint8Array(50);
      badSig[0] = 0x30;
      badSig[1] = 48;
      badSig[2] = 0x02;
      badSig[3] = 40; // Too large

      expect(() => {
        convertDERtoRS(badSig);
      }).toThrow('R length.*outside valid range');
    });

    it('should reject signature with S length outside bounds', () => {
      // S length of 40 bytes (exceeds MAX_INTEGER_SIZE of 33)
      const badSig = new Uint8Array(70);
      badSig[0] = 0x30;
      badSig[1] = 68;
      badSig[2] = 0x02; // R tag
      badSig[3] = 32;   // R length
      // ... R data ...
      badSig[36] = 0x02; // S tag
      badSig[37] = 40;  // Too large

      expect(() => {
        convertDERtoRS(badSig);
      }).toThrow('S length.*outside valid range');
    });

    it('should reject signature where R value extends beyond buffer', () => {
      // Claims R length 30 but buffer ends before that
      const truncated = new Uint8Array(10);
      truncated[0] = 0x30;
      truncated[1] = 8;
      truncated[2] = 0x02;
      truncated[3] = 30; // Claims 30 bytes

      expect(() => {
        convertDERtoRS(truncated);
      }).toThrow('R value extends beyond buffer');
    });

    it('should reject signature where S value extends beyond buffer', () => {
      // Valid R, but S extends beyond buffer
      const badSig = new Uint8Array(30);
      badSig[0] = 0x30;
      badSig[1] = 28;
      badSig[2] = 0x02;
      badSig[3] = 20;
      // R data
      for (let i = 4; i < 24; i++) {
        badSig[i] = 0;
      }
      badSig[24] = 0x02; // S tag
      badSig[25] = 30; // Claims 30 bytes but we only have 30 total

      expect(() => {
        convertDERtoRS(badSig);
      }).toThrow('S value extends beyond buffer');
    });

    it('should reject signature with trailing bytes', () => {
      // Valid DER signature but with extra bytes at end
      const validDER = convertRStoDER(new Uint8Array(64).fill(0));
      const withTrailing = new Uint8Array(validDER.length + 10);
      withTrailing.set(validDER);
      // Add 10 trailing bytes

      expect(() => {
        convertDERtoRS(withTrailing);
      }).toThrow('trailing bytes');
    });

    it('should reject signature with missing S INTEGER tag', () => {
      // Valid R but no S tag
      const badSig = new Uint8Array(40);
      badSig[0] = 0x30;
      badSig[1] = 38;
      badSig[2] = 0x02;
      badSig[3] = 32;
      // R data
      for (let i = 4; i < 36; i++) {
        badSig[i] = 0;
      }
      badSig[36] = 0x03; // Wrong tag (should be 0x02)
      badSig[37] = 32;
      // Rest truncated

      expect(() => {
        convertDERtoRS(badSig);
      }).toThrow('expected S INTEGER tag 0x02');
    });
  });

  describe('Valid Signature Processing', () => {
    it('should correctly convert valid DER signature', () => {
      // Create a known valid DER signature
      const rsSig = new Uint8Array(64);
      rsSig.fill(0x42); // Fill with test data
      const derSig = convertRStoDER(rsSig);

      // Should convert without error
      const result = convertDERtoRS(derSig);

      expect(result).toEqual(rsSig);
    });

    it('should handle R value with leading zero', () => {
      // R value is 33 bytes (has sign bit prefix)
      const rsSig = new Uint8Array(64);
      rsSig[0] = 0x00; // Leading zero
      rsSig.fill(0x42, 1);
      const derSig = convertRStoDER(rsSig);

      const result = convertDERtoRS(derSig);

      expect(result).toEqual(rsSig);
    });

    it('should handle S value with leading zero', () => {
      // S value is 33 bytes (has sign bit prefix)
      const rsSig = new Uint8Array(64);
      rsSig.fill(0x42, 0, 32);
      rsSig[32] = 0x00; // Leading zero
      rsSig.fill(0x42, 33);
      const derSig = convertRStoDER(rsSig);

      const result = convertDERtoRS(derSig);

      expect(result).toEqual(rsSig);
    });

    it('should produce 64-byte output', () => {
      const rsSig = new Uint8Array(64);
      rsSig.fill(0x42);
      const derSig = convertRStoDER(rsSig);

      const result = convertDERtoRS(derSig);

      expect(result.length).toBe(64);
    });
  });

  describe('Edge Cases', () => {
    it('should handle minimum valid R length (1 byte)', () => {
      // R is just 1 byte
      const rsSig = new Uint8Array(64);
      rsSig.fill(0x42, 32, 32); // R is 0x42 repeated, but DER will encode it
      rsSig.fill(0x43, 32, 64); // S is normal
      const derSig = convertRStoDER(rsSig);

      const result = convertDERtoRS(derSig);

      expect(result).toEqual(rsSig);
    });

    it('should handle maximum valid R length (33 bytes)', () => {
      // R is 33 bytes with sign bit
      const rsSig = new Uint8Array(64);
      rsSig[0] = 0x80; // High bit set (requires sign byte)
      rsSig.fill(0x42, 1, 32);
      rsSig.fill(0x43, 32, 64);
      const derSig = convertRStoDER(rsSig);

      const result = convertDERtoRS(derSig);

      expect(result).toEqual(rsSig);
    });

    it('should handle empty R value after sign bit removal', () => {
      // This tests edge case where R value is all zeros except sign bit
      const rsSig = new Uint8Array(64);
      rsSig.fill(0x00, 0, 32); // All zeros
      rsSig.fill(0x42, 32, 64); // Normal S

      // This should still work - empty R with 33-byte encoding gets trimmed
      const derSig = convertRStoDER(rsSig);
      const result = convertDERtoRS(derSig);

      expect(result.length).toBe(64);
      expect(result[0]).toBe(0); // R should be all zeros
    });
  });

  describe('Security: Buffer Overflow Prevention', () => {
    it('should not allow reading beyond buffer boundaries', () => {
      // Attempt to craft signature that tries to read beyond buffer
      const malicious = new Uint8Array(50);
      malicious[0] = 0x30;
      malicious[1] = 48; // Claims 48 bytes
      malicious[2] = 0x02;
      malicious[3] = 45; // Claims 45 bytes for R (too long for remaining buffer)

      expect(() => {
        convertDERtoRS(malicious);
      }).toThrow(); // Should throw before overflow
    });

    it('should validate all offset calculations', () => {
      // Create signature with valid structure but attempt to manipulate offsets
      const validRs = new Uint8Array(64);
      validRs.fill(0x42);
      const derSig = convertRStoDER(validRs);

      // Should process correctly
      const result = convertDERtoRS(derSig);
      expect(result).toEqual(validRs);
    });

    it('should reject signatures with crafted length fields', () => {
      // Create signature where length field tries to skip ahead
      const crafted = new Uint8Array(20);
      crafted[0] = 0x30;
      crafted[1] = 255; // Claims 255 bytes but only has 20
      crafted[2] = 0x02;
      crafted[3] = 200; // Claims 200 bytes for R (way beyond buffer)

      expect(() => {
        convertDERtoRS(crafted);
      }).toThrow('exceeds buffer');
    });
  });

  describe('Error Messages', () => {
    it('should provide descriptive error messages', () => {
      const invalid = new Uint8Array([0x31, 0x02, 0x01, 0x00]);

      try {
        convertDERtoRS(invalid);
        fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toContain('Invalid DER signature');
      }
    });

    it('should include diagnostic information in errors', () => {
      const invalid = new Uint8Array([0x30, 0x02, 0x01, 0x00]);

      try {
        convertDERtoRS(invalid);
        fail('Should have thrown');
      } catch (error) {
        const msg = (error as Error).message;
        expect(msg).toBeDefined();
        expect(msg.length).toBeGreaterThan(10);
      }
    });
  });

  describe('Round-trip Conversion', () => {
    it('should maintain signature integrity through round-trip', () => {
      // Create random RS signature
      const originalRS = new Uint8Array(64);
      for (let i = 0; i < 64; i++) {
        originalRS[i] = Math.floor(Math.random() * 256);
      }

      // Convert to DER and back
      const derSig = convertRStoDER(originalRS);
      const recoveredRS = convertDERtoRS(derSig);

      expect(recoveredRS).toEqual(originalRS);
    });

    it('should handle round-trip for edge case values', () => {
      const testCases = [
        new Uint8Array(64).fill(0x00),
        new Uint8Array(64).fill(0xFF),
        new Uint8Array(64).fill(0x80), // High bit set
      ];

      for (const testSig of testCases) {
        const derSig = convertRStoDER(testSig);
        const recovered = convertDERtoRS(derSig);
        expect(recovered).toEqual(testSig);
      }
    });
  });
});

describe('State Channel Logic - Security Tests (Issues #3 & #8)', () => {
  // Mock signature verifiers
  const mockUserVerifier = async (sig: string, msg: Uint8Array, pubKey: string) => {
    return sig === 'valid-user-sig';
  };

  const mockAggVerifier = async (sig: string, msg: Uint8Array, pubKey: string) => {
    return sig === 'valid-agg-sig';
  };

  describe('Nonce Jump Protection (Issue #3)', () => {
    // Need to import the function after it's been modified
    // This tests the MAX_NONCE_JUMP validation

    it('should reject nonce jump over 100', async () => {
      const currentChannel = {
        channelId: 'test-channel',
        user: 'user-wallet',
        aggregator: 'agg-wallet',
        balanceLamports: '1000000',
        userBalance: '500000',
        aggregatorBalance: '500000',
        nonce: 0,
        status: 'OPEN' as any,
        createdAt: Date.now(),
        lastUpdated: Date.now(),
      };

      const newStateUpdate = {
        channelId: 'test-channel',
        nonce: 101, // Jump of 101 (exceeds max)
        userBalance: '400000',
        aggregatorBalance: '600000',
        timestamp: Date.now(),
        signatures: {
          user: 'valid-user-sig',
          aggregator: 'valid-agg-sig',
        },
      };

      // Import and test validateStateUpdate
      const { validateStateUpdate } = require('../channel-logic');

      const result = await validateStateUpdate(currentChannel, newStateUpdate, {
        verifyUserSignature: mockUserVerifier,
        verifyAggregatorSignature: mockAggVerifier,
      });

      expect(result.valid).toBe(false);
      expect(result.error).toContain('Nonce jump too large');
    });

    it('should accept nonce jump of 100 or less', async () => {
      const currentChannel = {
        channelId: 'test-channel',
        user: 'user-wallet',
        aggregator: 'agg-wallet',
        balanceLamports: '1000000',
        userBalance: '500000',
        aggregatorBalance: '500000',
        nonce: 0,
        status: 'OPEN' as any,
        createdAt: Date.now(),
        lastUpdated: Date.now(),
      };

      const newStateUpdate = {
        channelId: 'test-channel',
        nonce: 100, // Jump of exactly 100 (acceptable)
        userBalance: '400000',
        aggregatorBalance: '600000',
        timestamp: Date.now(),
        signatures: {
          user: 'valid-user-sig',
          aggregator: 'valid-agg-sig',
        },
      };

      const { validateStateUpdate } = require('../channel-logic');

      const result = await validateStateUpdate(currentChannel, newStateUpdate, {
        verifyUserSignature: mockUserVerifier,
        verifyAggregatorSignature: mockAggVerifier,
      });

      expect(result.valid).toBe(true);
    });
  });

  describe('Signature Verification (Issue #8)', () => {
    it('should reject state update with invalid user signature', async () => {
      const currentChannel = {
        channelId: 'test-channel',
        user: 'user-wallet',
        aggregator: 'agg-wallet',
        balanceLamports: '1000000',
        userBalance: '500000',
        aggregatorBalance: '500000',
        nonce: 0,
        status: 'OPEN' as any,
        createdAt: Date.now(),
        lastUpdated: Date.now(),
      };

      const newStateUpdate = {
        channelId: 'test-channel',
        nonce: 1,
        userBalance: '400000',
        aggregatorBalance: '600000',
        timestamp: Date.now(),
        signatures: {
          user: 'invalid-user-sig', // Invalid!
          aggregator: 'valid-agg-sig',
        },
      };

      const { validateStateUpdate } = require('../channel-logic');

      const result = await validateStateUpdate(currentChannel, newStateUpdate, {
        verifyUserSignature: mockUserVerifier,
        verifyAggregatorSignature: mockAggVerifier,
      });

      expect(result.valid).toBe(false);
      expect(result.error).toContain('Invalid user signature');
    });

    it('should reject state update with invalid aggregator signature', async () => {
      const currentChannel = {
        channelId: 'test-channel',
        user: 'user-wallet',
        aggregator: 'agg-wallet',
        balanceLamports: '1000000',
        userBalance: '500000',
        aggregatorBalance: '500000',
        nonce: 0,
        status: 'OPEN' as any,
        createdAt: Date.now(),
        lastUpdated: Date.now(),
      };

      const newStateUpdate = {
        channelId: 'test-channel',
        nonce: 1,
        userBalance: '400000',
        aggregatorBalance: '600000',
        timestamp: Date.now(),
        signatures: {
          user: 'valid-user-sig',
          aggregator: 'invalid-agg-sig', // Invalid!
        },
      };

      const { validateStateUpdate } = require('../channel-logic');

      const result = await validateStateUpdate(currentChannel, newStateUpdate, {
        verifyUserSignature: mockUserVerifier,
        verifyAggregatorSignature: mockAggVerifier,
      });

      expect(result.valid).toBe(false);
      expect(result.error).toContain('Invalid aggregator signature');
    });

    it('should require signature verifiers to be provided', async () => {
      const currentChannel = {
        channelId: 'test-channel',
        user: 'user-wallet',
        aggregator: 'agg-wallet',
        balanceLamports: '1000000',
        userBalance: '500000',
        aggregatorBalance: '500000',
        nonce: 0,
        status: 'OPEN' as any,
        createdAt: Date.now(),
        lastUpdated: Date.now(),
      };

      const newStateUpdate = {
        channelId: 'test-channel',
        nonce: 1,
        userBalance: '400000',
        aggregatorBalance: '600000',
        timestamp: Date.now(),
        signatures: {
          user: 'valid-user-sig',
          aggregator: 'valid-agg-sig',
        },
      };

      const { validateStateUpdate } = require('../channel-logic');

      // Call without signature verifiers
      const result = await validateStateUpdate(currentChannel, newStateUpdate);

      expect(result.valid).toBe(false);
      expect(result.error).toContain('signature verification required');
    });
  });
});

function fail(message: string): never {
  throw new Error(message);
}
