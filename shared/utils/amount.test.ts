/**
 * Amount Utilities Tests
 *
 * Tests for BigNumber.js wrapper to ensure precision.
 * NEVER use native 'number' for amounts.
 */

import BigNumber from 'bignumber.js';
import {
  createAmount,
  usdcToSmallestUnit,
  smallestUnitToUSDC,
  formatUSDCAmount,
  formatSmallestUnits,
  addAmounts,
  subtractAmounts,
  compareAmounts,
  validateAmount,
  parseAmount,
  calculateChannelBalance,
  validateChannelInvariant,
} from './amount';
import { describe, it, expect, beforeEach } from '@jest/globals';

describe('Amount Utilities', () => {
  describe('createAmount', () => {
    it('should create amount from number', () => {
      const amount = createAmount(100.5);
      expect(amount).toBeInstanceOf(BigNumber);
      expect(amount.toFixed()).toBe('100.5');
    });

    it('should create amount from string', () => {
      const amount = createAmount('100.5');
      expect(amount.toFixed()).toBe('100.5');
    });

    it('should create amount from BigNumber', () => {
      const bn = new BigNumber('50.25');
      const amount = createAmount(bn);
      expect(amount.toFixed()).toBe('50.25');
    });
  });

  describe('USDC conversion', () => {
    it('should convert USDC to smallest units (6 decimals)', () => {
      const amount = usdcToSmallestUnit('1.5');
      expect(amount).toBe(1500000n);
    });

    it('should convert smallest units to USDC', () => {
      const usdc = smallestUnitToUSDC(1500000n);
      expect(usdc.toFixed()).toBe('1.5');
    });

    it('should handle zero', () => {
      const units = usdcToSmallestUnit(0);
      expect(units).toBe(0n);

      const usdc = smallestUnitToUSDC(0n);
      expect(usdc.toFixed()).toBe('0');
    });

    it('should handle fractional USDC', () => {
      const units = usdcToSmallestUnit('0.000001');
      expect(units).toBe(1n);

      const usdc = smallestUnitToUSDC(1n);
      expect(usdc.toFixed()).toBe('0.000001');
    });

    it('should handle large amounts', () => {
      const units = usdcToSmallestUnit('1000000.123456');
      expect(units).toBe(1000000123456n);
    });
  });

  describe('formatting', () => {
    it('should format USDC amount with currency symbol', () => {
      const amount = createAmount('15.50');
      const formatted = formatUSDCAmount(amount);
      expect(formatted).toBe('$15.50');
    });

    it('should format with custom decimals', () => {
      const amount = createAmount('15.506789');
      const formatted = formatUSDCAmount(amount, 4);
      expect(formatted).toBe('$15.5068');
    });

    it('should format smallest units', () => {
      const formatted = formatSmallestUnits(1500000n, 2);
      expect(formatted).toBe('$1.50');
    });
  });

  describe('arithmetic operations', () => {
    let amount1: BigNumber;
    let amount2: BigNumber;

    beforeEach(() => {
      amount1 = createAmount('100');
      amount2 = createAmount('50');
    });

    it('should add amounts', () => {
      const sum = addAmounts(amount1, amount2);
      expect(sum.toFixed()).toBe('150');
    });

    it('should subtract amounts', () => {
      const diff = subtractAmounts(amount1, amount2);
      expect(diff.toFixed()).toBe('50');
    });

    it('should throw error on negative subtraction', () => {
      expect(() => subtractAmounts(amount2, amount1)).toThrow('negative');
    });

    it('should compare amounts', () => {
      expect(compareAmounts(amount1, amount2)).toBe(1);  // amount1 > amount2
      expect(compareAmounts(amount2, amount1)).toBe(-1); // amount2 < amount1
      expect(compareAmounts(amount1, createAmount('100'))).toBe(0);
    });
  });

  describe('validation', () => {
    it('should validate positive amount', () => {
      const amount = createAmount('100');
      const result = validateAmount(amount);
      expect(result.valid).toBe(true);
    });

    it('should reject negative amount', () => {
      const amount = createAmount('-100');
      const result = validateAmount(amount);
      expect(result.valid).toBe(false);
      expect(result.error).toBe('Amount cannot be negative');
    });

    it('should reject zero amount', () => {
      const amount = createAmount('0');
      const result = validateAmount(amount);
      expect(result.valid).toBe(false);
      expect(result.error).toBe('Amount cannot be zero');
    });

    it('should reject amount exceeding maximum', () => {
      const amount = createAmount('1000000001'); // > 1 billion
      const result = validateAmount(amount);
      expect(result.valid).toBe(false);
      expect(result.error).toBe('Amount exceeds maximum allowed');
    });
  });

  describe('parsing', () => {
    it('should parse amount from string', () => {
      const amount = parseAmount('15.50 USDC');
      expect(amount.toFixed()).toBe('15.50');
    });

    it('should parse amount with currency symbol', () => {
      const amount = parseAmount('$15.50');
      expect(amount.toFixed()).toBe('15.50');
    });

    it('should parse amount with spaces', () => {
      const amount = parseAmount('  15.50  ');
      expect(amount.toFixed()).toBe('15.50');
    });

    it('should throw error for invalid format', () => {
      expect(() => parseAmount('invalid')).toThrow();
      expect(() => parseAmount('abc USD')).toThrow();
    });
  });

  describe('channel balance calculations', () => {
    it('should calculate channel balance split', () => {
      const totalBalance = createAmount('1000');
      const { userBalance, aggregatorBalance } = calculateChannelBalance(
        totalBalance,
        80 // 80% to user
      );

      expect(userBalance.toFixed()).toBe('800');
      expect(aggregatorBalance.toFixed()).toBe('200');
    });

    it('should validate channel invariant', () => {
      const userBalance = createAmount('600');
      const aggregatorBalance = createAmount('400');
      const totalBalance = createAmount('1000');

      const isValid = validateChannelInvariant(userBalance, aggregatorBalance, totalBalance);
      expect(isValid).toBe(true);
    });

    it('should detect broken invariant', () => {
      const userBalance = createAmount('600');
      const aggregatorBalance = createAmount('400');
      const totalBalance = createAmount('1001'); // Broken!

      const isValid = validateChannelInvariant(userBalance, aggregatorBalance, totalBalance);
      expect(isValid).toBe(false);
    });
  });

  describe('precision tests', () => {
    it('should maintain precision through operations', () => {
      const amount = createAmount('0.000001');
      const doubled = addAmounts(amount, amount);
      expect(doubled.toFixed()).toBe('0.000002');
    });

    it('should handle very small amounts', () => {
      const tiny = createAmount('0.000001');
      const units = usdcToSmallestUnit(tiny);
      expect(units).toBe(1n);
    });

    it('should handle very large amounts', () => {
      const huge = createAmount('1000000000');
      const units = usdcToSmallestUnit(huge);
      expect(units).toBe(1000000000000000n);
    });
  });
});
