/**
 * End-to-End Payment Flow Tests
 *
 * Tests the complete payment flow from scan to confirmation.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { BigNumber } from 'bignumber.js';
import { parseSolanaPayURL, buildSolanaPayURL } from '@shared/utils/SolanaPayParser';
import { validateAmountRange } from '@shared/utils/amount';
import { getPaymentValidator } from '../../mobile-app/src/services/payment/PaymentValidator';
import { getChannelManager } from '../../mobile-app/src/services/channels/ChannelManager';
import { ChannelStatus } from '@shared/channel-logic';

describe('E2E Payment Flow', () => {
  let channelManager: any;
  let paymentValidator: any;

  beforeAll(() => {
    channelManager = getChannelManager();
    paymentValidator = getPaymentValidator();
  });

  describe('Complete Payment Flow', () => {
    it('should process channel-based payment from start to finish', async () => {
      // Step 1: Open a channel
      const channelConfig = {
        userAddress: 'user-wallet',
        aggregatorAddress: 'aggregator-wallet',
        initialBalance: '1000000000', // 1000 USDC
        userPercentage: 100,
      };

      const channelResult = await channelManager.openChannel(channelConfig);

      expect(channelResult.channel.status).toBe(ChannelStatus.OPEN);

      // Step 2: Create Solana Pay URL
      const paymentRequest = {
        amount: '15.50',
        currency: 'USDC',
        reference: 'ref-test-123',
      };

      const solanaPayURL = buildSolanaPayURL({
        recipient: 'merchant-wallet',
        amount: paymentRequest.amount,
        reference: paymentRequest.reference,
      });

      expect(solanaPayURL).toContain('solana:merchant-wallet?');
      expect(solanaPayURL).toContain('amount=15.50');

      // Step 3: Parse Solana Pay URL
      const parseResult = parseSolanaPayURL(solanaPayURL);

      expect(parseResult.success).toBe(true);
      expect(parseResult.data?.amount?.toFixed()).toBe('15.50');

      // Step 4: Validate payment
      const validationParams = {
        from: 'user-wallet',
        to: 'merchant-wallet',
        amount: parseResult.data!.amount!,
        currency: 'USDC',
      };

      const validationResult = await paymentValidator.validatePayment(validationParams);

      expect(validationResult.valid).toBe(true);

      // Step 5: Process channel payment
      const paymentAmount = new BigNumber('15.50');
      const paymentResult = await channelManager.updateChannel(
        channelResult.channelAddress,
        paymentAmount,
        'aggregator'
      );

      expect(paymentResult.newNonce).toBe(1);

      // Step 6: Verify final state
      const finalChannel = channelManager.getChannel(channelResult.channelAddress);

      const userBalance = new BigNumber(finalChannel!.userBalance);
      const originalBalance = new BigNumber(channelResult.channel.userBalance);

      expect(userBalance.toFixed()).toBe(originalBalance.minus(paymentAmount).toFixed());
    });

    it('should handle fallback to on-chain payment when channel unavailable', async () => {
      const paymentParams = {
        from: 'user-wallet',
        to: 'merchant-wallet',
        amount: new BigNumber('15.50'),
        currency: 'USDC',
        forceOnChain: true,
      };

      const result = await paymentValidator.validatePayment(paymentParams);

      expect(result.valid).toBe(true);
    });

    it('should reject payment exceeding channel balance', async () => {
      // Open small channel
      const channelConfig = {
        userAddress: 'user-wallet-2',
        aggregatorAddress: 'aggregator-wallet',
        initialBalance: '10000000', // Only 10 USDC
        userPercentage: 100,
      };

      const channelResult = await channelManager.openChannel(channelConfig);

      // Try to pay more than available
      const paymentAmount = new BigNumber('15'); // 15 USDC
      const paymentResult = await channelManager.updateChannel(
        channelResult.channelAddress,
        paymentAmount,
        'aggregator'
      );

      expect(paymentResult).rejects.toThrow();
    });
  });

  describe('Error Handling', () => {
    it('should gracefully handle invalid QR code', () => {
      const invalidURLs = [
        'not-a-solana-url',
        'solana:',
        'https://example.com',
        '',
      ];

      invalidURLs.forEach((url) => {
        const result = parseSolanaPayURL(url);
        expect(result.success).toBe(false);
      });
    });

    it('should handle missing amount in QR code', () => {
      const urlWithoutAmount = buildSolanaPayURL({
        recipient: 'merchant-wallet',
      });

      const result = parseSolanaPayURL(urlWithoutAmount);

      expect(result.success).toBe(true);
      expect(result.data?.amount).toBeUndefined();
    });

    it('should validate amount ranges correctly', () => {
      const invalidAmounts = [
        new BigNumber('0'),
        new BigNumber('-1'),
        new BigNumber('0.0000001'), // Below minimum
        new BigNumber('2000000000'), // Above maximum
      ];

      invalidAmounts.forEach((amount) => {
        const result = validateAmountRange(amount);
        expect(result.valid).toBe(false);
      });
    });
  });

  describe('Security Tests', () => {
    it('should prevent replay attacks with nonce validation', async () => {
      const channelConfig = {
        userAddress: 'user-security',
        aggregatorAddress: 'aggregator-security',
        initialBalance: '1000000',
        userPercentage: 100,
      };

      const channelResult = await channelManager.openChannel(channelConfig);

      const paymentAmount = new BigNumber('10');

      // First payment succeeds
      await channelManager.updateChannel(
        channelResult.channelAddress,
        paymentAmount,
        'aggregator'
      );

      // Try to replay with old nonce
      const channel = channelManager.getChannel(channelResult.channelAddress);

      expect(() => {
        // Attempting to update with same or lower nonce should fail
        channelManager.updateChannel(
          channelResult.channelAddress,
          paymentAmount,
          'aggregator'
        );
      }).toThrow();
    });

    it('should maintain balance invariant throughout payment lifecycle', async () => {
      const channelConfig = {
        userAddress: 'user-invariant',
        aggregatorAddress: 'aggregator-invariant',
        initialBalance: '1000000',
        userPercentage: 100,
      };

      const channelResult = await channelManager.openChannel(channelConfig);

      // Verify initial invariant
      let channel = channelManager.getChannel(channelResult.channelAddress);
      const initialTotal = new BigNumber(channel!.balanceLamports);
      const initialSum = new BigNumber(channel!.userBalance).plus(new BigNumber(channel!.aggregatorBalance));

      expect(initialSum.isEqualTo(initialTotal)).toBe(true);

      // Process payment
      await channelManager.updateChannel(
        channelResult.channelAddress,
        new BigNumber('100'),
        'aggregator'
      );

      // Verify invariant still holds
      channel = channelManager.getChannel(channelResult.channelAddress);
      const finalTotal = new BigNumber(channel!.balanceLamports);
      const finalSum = new BigNumber(channel!.userBalance).plus(new BigNumber(channel!.aggregatorBalance));

      expect(finalSum.isEqualTo(finalTotal)).toBe(true);
      expect(finalTotal.isEqualTo(initialTotal)).toBe(true); // Total unchanged
    });
  });

  describe('Performance Tests', () => {
    it('should complete channel payment within acceptable time', async () => {
      const channelConfig = {
        userAddress: 'user-perf',
        aggregatorAddress: 'aggregator-perf',
        initialBalance: '1000000',
        userPercentage: 100,
      };

      const startTime = Date.now();
      await channelManager.openChannel(channelConfig);
      const openTime = Date.now() - startTime;

      expect(openTime).toBeLessThan(1000); // Should open in < 1 second

      const paymentStartTime = Date.now();
      await channelManager.updateChannel(
        channelConfig.userAddress,
        new BigNumber('10'),
        'aggregator'
      );
      const paymentTime = Date.now() - paymentStartTime;

      expect(paymentTime).toBeLessThan(500); // Should update in < 500ms
    });

    it('should handle multiple concurrent payments', async () => {
      const channelConfig = {
        userAddress: 'user-concurrent',
        aggregatorAddress: 'aggregator-concurrent',
        initialBalance: '100000000', // 100 USDC
        userPercentage: 100,
      };

      const channelResult = await channelManager.openChannel(channelConfig);

      const paymentPromises = [];
      const paymentCount = 10;

      for (let i = 0; i < paymentCount; i++) {
        paymentPromises.push(
          channelManager.updateChannel(
            channelResult.channelAddress,
            new BigNumber('1'), // 1 USDC each
            'aggregator'
          )
        );
      }

      const results = await Promise.allSettled(paymentPromises);

      const successCount = results.filter(r => r.status === 'fulfilled').length;

      expect(successCount).toBe(paymentCount);

      // Verify final nonce
      const finalChannel = channelManager.getChannel(channelResult.channelAddress);
      expect(finalChannel!.nonce).toBe(paymentCount);
    });
  });
});
