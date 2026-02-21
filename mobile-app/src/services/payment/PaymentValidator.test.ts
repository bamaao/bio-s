/**
 * Payment Validator Tests
 *
 * Tests for payment validation logic.
 */

import { PaymentValidator, validateAmountRange } from './PaymentValidator';
import { BigNumber } from 'bignumber.js';
import { describe, it, expect, beforeEach } from '@jest/globals';

describe('Payment Validator', () => {
  let validator: PaymentValidator;

  beforeEach(() => {
    validator = new PaymentValidator();
  });

  describe('basic validation', () => {
    it('should validate correct payment params', async () => {
      const params = {
        from: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
        to: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
        amount: new BigNumber('100'),
        currency: 'USDC',
      };

      const result = await validator.validatePayment(params);

      expect(result.valid).toBe(true);
    });

    it('should reject invalid from address', async () => {
      const params = {
        from: '',
        to: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
        amount: new BigNumber('100'),
        currency: 'USDC',
      };

      const result = await validator.validatePayment(params);

      expect(result.valid).toBe(false);
      expect(result.error).toContain('From address');
    });

    it('should reject invalid to address', async () => {
      const params = {
        from: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
        to: '',
        amount: new BigNumber('100'),
        currency: 'USDC',
      };

      const result = await validator.validatePayment(params);

      expect(result.valid).toBe(false);
      expect(result.error).toContain('To address');
    });

    it('should reject zero amount', async () => {
      const params = {
        from: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
        to: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
        amount: new BigNumber('0'),
        currency: 'USDC',
      };

      const result = await validator.validatePayment(params);

      expect(result.valid).toBe(false);
      expect(result.error).toContain('positive');
    });

    it('should reject negative amount', async () => {
      const params = {
        from: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
        to: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
        amount: new BigNumber('-100'),
        currency: 'USDC',
      });

      const result = await validator.validatePayment(params);

      expect(result.valid).toBe(false);
      expect(result.error).toContain('positive');
    });

    it('should reject amount exceeding maximum', async () => {
      const params = {
        from: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
        to: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
        amount: new BigNumber('2000000000'),
        currency: 'USDC',
      };

      const result = await validator.validatePayment(params);

      expect(result.valid).toBe(false);
      expect(result.error).toContain('maximum');
    });

    it('should reject unsupported currency', async () => {
      const params = {
        from: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
        to: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
        amount: new BigNumber('100'),
        currency: 'BTC', // Not supported
      };

      const result = await validator.validatePayment(params);

      expect(result.valid).toBe(false);
      expect(result.error).toContain('Unsupported currency');
    });
  });

  describe('balance validation', () => {
    it('should accept sufficient balance', async () => {
      const params = {
        from: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
        to: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
        amount: new BigNumber('100'),
        currency: 'USDC',
      };

      const result = await validator.validatePayment(params);

      // Mock balance should be sufficient
      expect(result.valid).toBe(true);
    });
  });

  describe('channel availability', () => {
    it('should detect when no channels available', async () => {
      const params = {
        from: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
        to: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
        amount: new BigNumber('100'),
        currency: 'USDC',
        forceOnChain: false,
      };

      const result = await validator.validatePayment(params);

      // No active channels, should warn
      expect(result.valid).toBe(true);
      expect(result.warning).toContain('No active channels');
    });
  });

  describe('fee calculation', () => {
    it('should calculate on-chain payment fees', () => {
      const amount = new BigNumber('100');

      const fee = validator.calculateFees(amount, false, 'USDC');

      expect(fee.isGreaterThan(0)).toBe(true);
      expect(fee.isLessThan(new BigNumber('1'))).toBe(true);
    });

    it('should return zero fees for channel payments', () => {
      const amount = new BigNumber('100');

      const fee = validator.calculateFees(amount, true, 'USDC');

      expect(fee.isZero()).toBe(true);
    });
  });

  describe('payment method suggestion', () => {
    it('should suggest channel for small payments', () => {
      const params = {
        from: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
        to: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
        amount: new BigNumber('50'),
        currency: 'USDC',
      };

      const suggestion = validator.suggestPaymentMethod(params);

      expect(suggestion.method).toBe('channel');
      expect(suggestion.reason).toContain('instant');
    });

    it('should suggest on-chain for large payments', () => {
      const params = {
        from: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
        to: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
        amount: new BigNumber('5000'),
        currency: 'USDC',
      };

      const suggestion = validator.suggestPaymentMethod(params);

      expect(suggestion.method).toBe('onchain');
      expect(suggestion.reason).toContain('finality');
    });
  });
});

describe('validateAmountRange', () => {
  it('should validate amount within range', () => {
    const amount = new BigNumber('100');

    const result = validateAmountRange(amount);

    expect(result.valid).toBe(true);
  });

  it('should reject amount below minimum', () => {
    const amount = new BigNumber('0.0000001');

    const result = validateAmountRange(amount);

    expect(result.valid).toBe(false);
    expect(result.error).toContain('below minimum');
  });

  it('should reject amount above maximum', () => {
    const amount = new BigNumber('2000000000');

    const result = validateAmountRange(amount);

    expect(result.valid).toBe(false);
    expect(result.error).toContain('above maximum');
  });

  it('should reject negative amount', () => {
    const amount = new BigNumber('-100');

    const result = validateAmountRange(amount);

    expect(result.valid).toBe(false);
  });
});
