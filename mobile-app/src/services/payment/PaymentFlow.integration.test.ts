/**
 * PaymentFlow Integration Tests
 *
 * Comprehensive tests for all 5 payment modes:
 * 1. State channel payment (instant)
 * 2. Direct on-chain payment (universal)
 * 3. Atomic batch payment (multi-merchant)
 * 4. DEX swap + payment (currency conversion)
 * 5. Cross-chain swap (multi-blockchain)
 */

import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import BigNumber from 'bignumber.js';
import { PaymentFlow, PaymentFlowConfig } from './PaymentFlow';
import { BlockchainNetwork } from '../crosschain/CrossChainSwap';

describe('PaymentFlow - Complete Integration Tests', () => {
  let paymentFlow: PaymentFlow;

  beforeEach(() => {
    paymentFlow = new PaymentFlow();
  });

  describe('1. State Channel Payment', () => {
    it('should execute payment via state channel when aggregator is available', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_pubkey',
        amount: new BigNumber('5000000'), // 5 USDC
        currency: 'USDC',
        reference: 'ref_123',
        aggregatorAddress: 'aggregator_pubkey',
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.success).toBe(true);
      expect(result.paymentMethod).toBe('state_channel');
      expect(result.channelId).toBeDefined();
      expect(result.signature).toBeDefined();
    });

    it('should open new channel when balance is insufficient', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_pubkey',
        amount: new BigNumber('100000000'), // 100 USDC
        currency: 'USDC',
        reference: 'ref_456',
        aggregatorAddress: 'aggregator_pubkey',
        channelId: 'existing_channel_with_low_balance',
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.success).toBe(true);
      expect(result.paymentMethod).toBe('state_channel');
    });
  });

  describe('2. Direct On-Chain Payment', () => {
    it('should execute direct payment when no aggregator is available', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_pubkey',
        amount: new BigNumber('5000000'), // 5 USDC
        currency: 'USDC',
        reference: 'ref_789',
        // No aggregatorAddress
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.success).toBe(true);
      expect(result.paymentMethod).toBe('direct_onchain');
      expect(result.signature).toBeDefined();
    });

    it('should handle SOL payments natively', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_pubkey',
        amount: new BigNumber('100000000'), // 0.1 SOL
        currency: 'SOL',
        reference: 'ref_sol',
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.success).toBe(true);
      expect(result.paymentMethod).toBe('direct_onchain');
    });

    it('should handle USDC payments via SPL token', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_pubkey',
        amount: new BigNumber('10000000'), // 10 USDC
        currency: 'USDC',
        reference: 'ref_usdc',
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.success).toBe(true);
      expect(result.paymentMethod).toBe('direct_onchain');
    });
  });

  describe('3. Atomic Batch Payment', () => {
    it('should execute atomic batch payment to multiple merchants', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: '', // Not used for batch
        amount: new BigNumber(0), // Not used for batch
        currency: 'USDC',
        reference: 'batch_ref',
        aggregatorAddress: 'aggregator_pubkey',
        channelId: 'channel_123',
        isMultiMerchant: true,
        batchPayments: [
          {
            merchantAddress: 'merchant_1',
            amount: new BigNumber('4000000'), // 4 USDC
            reference: 'batch_ref_1',
          },
          {
            merchantAddress: 'merchant_2',
            amount: new BigNumber('3500000'), // 3.5 USDC
            reference: 'batch_ref_2',
          },
          {
            merchantAddress: 'merchant_3',
            amount: new BigNumber('2500000'), // 2.5 USDC
            reference: 'batch_ref_3',
          },
        ],
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.success).toBe(true);
      expect(result.paymentMethod).toBe('atomic_batch');
      expect(result.signature).toBeDefined();
    });

    it('should fail entire batch if any payment fails', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: '',
        amount: new BigNumber(0),
        currency: 'USDC',
        reference: 'batch_fail_ref',
        aggregatorAddress: 'aggregator_pubkey',
        channelId: 'channel_invalid',
        isMultiMerchant: true,
        batchPayments: [
          {
            merchantAddress: 'merchant_1',
            amount: new BigNumber('4000000'),
            reference: 'batch_fail_1',
          },
          {
            merchantAddress: 'invalid_merchant', // This will cause failure
            amount: new BigNumber('3500000'),
            reference: 'batch_fail_2',
          },
        ],
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.success).toBe(false);
      expect(result.paymentMethod).toBe('atomic_batch');
      expect(result.error).toBeDefined();
    });
  });

  describe('4. DEX Swap + Payment', () => {
    it('should swap SOL for USDC and pay merchant', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_pubkey',
        amount: new BigNumber('10000000'), // 10 USDC
        currency: 'USDC',
        reference: 'dex_ref_1',
        aggregatorAddress: 'aggregator_pubkey',
        userToken: 'native', // User has SOL
        slippageTolerance: 100, // 1%
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.success).toBe(true);
      expect(result.paymentMethod).toBe('dex_swap');
      expect(result.swapDetails).toBeDefined();
      expect(result.signature).toBeDefined();
    });

    it('should swap USDC for SOL and pay merchant', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_pubkey',
        amount: new BigNumber('100000000'), // 0.1 SOL
        currency: 'native',
        reference: 'dex_ref_2',
        aggregatorAddress: 'aggregator_pubkey',
        userToken: 'USDC',
        slippageTolerance: 100,
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.success).toBe(true);
      expect(result.paymentMethod).toBe('dex_swap');
      expect(result.swapDetails).toBeDefined();
    });

    it('should handle high slippage tolerance', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_pubkey',
        amount: new BigNumber('50000000'), // 50 USDC
        currency: 'USDC',
        reference: 'dex_ref_3',
        aggregatorAddress: 'aggregator_pubkey',
        userToken: 'native',
        slippageTolerance: 500, // 5%
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.success).toBe(true);
      expect(result.paymentMethod).toBe('dex_swap');
    });
  });

  describe('5. Cross-Chain Swap', () => {
    it('should initiate cross-chain swap from Solana to Ethereum', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_ethereum_address',
        amount: new BigNumber('10000000'), // 10 USDC
        currency: 'USDC',
        reference: 'xchain_ref_1',
        fromNetwork: BlockchainNetwork.SOLANA,
        toNetwork: BlockchainNetwork.ETHEREUM,
        userToken: 'native',
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.success).toBe(true);
      expect(result.paymentMethod).toBe('cross_chain_swap');
      expect(result.crossChainDetails).toBeDefined();
      expect(result.signature).toBeDefined();
    });

    it('should initiate cross-chain swap from Solana to BSC', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_bsc_address',
        amount: new BigNumber('10000000'), // 10 USDC
        currency: 'USDC',
        reference: 'xchain_ref_2',
        fromNetwork: BlockchainNetwork.SOLANA,
        toNetwork: BlockchainNetwork.BSC,
        userToken: 'native',
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.success).toBe(true);
      expect(result.paymentMethod).toBe('cross_chain_swap');
    });
  });

  describe('Payment Routing Logic', () => {
    it('should prioritize atomic batch over other methods', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: '',
        amount: new BigNumber(0),
        currency: 'USDC',
        reference: 'route_test_1',
        aggregatorAddress: 'aggregator_pubkey',
        channelId: 'channel_123',
        isMultiMerchant: true,
        batchPayments: [
          {
            merchantAddress: 'merchant_1',
            amount: new BigNumber('5000000'),
            reference: 'route_1',
          },
        ],
        // Even with these set, atomic batch should take priority
        fromNetwork: BlockchainNetwork.SOLANA,
        toNetwork: BlockchainNetwork.ETHEREUM,
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.paymentMethod).toBe('atomic_batch');
    });

    it('should prioritize cross-chain over DEX and state channel', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_pubkey',
        amount: new BigNumber('10000000'),
        currency: 'USDC',
        reference: 'route_test_2',
        aggregatorAddress: 'aggregator_pubkey',
        fromNetwork: BlockchainNetwork.SOLANA,
        toNetwork: BlockchainNetwork.ETHEREUM,
        userToken: 'native',
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.paymentMethod).toBe('cross_chain_swap');
    });

    it('should use DEX when currency mismatch with aggregator', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_pubkey',
        amount: new BigNumber('10000000'),
        currency: 'USDC',
        reference: 'route_test_3',
        aggregatorAddress: 'aggregator_pubkey',
        userToken: 'native', // SOL ≠ USDC
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.paymentMethod).toBe('dex_swap');
    });

    it('should use state channel when aggregator available and no currency mismatch', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_pubkey',
        amount: new BigNumber('10000000'),
        currency: 'USDC',
        reference: 'route_test_4',
        aggregatorAddress: 'aggregator_pubkey',
        userToken: 'USDC', // Same currency
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.paymentMethod).toBe('state_channel');
    });

    it('should use direct payment when no aggregator and no currency mismatch', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_pubkey',
        amount: new BigNumber('10000000'),
        currency: 'USDC',
        reference: 'route_test_5',
        userToken: 'USDC', // Same currency
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.paymentMethod).toBe('direct_onchain');
    });
  });

  describe('Error Handling', () => {
    it('should handle invalid merchant address', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'invalid_address',
        amount: new BigNumber('10000000'),
        currency: 'USDC',
        reference: 'error_test_1',
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle zero amount', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_pubkey',
        amount: new BigNumber(0),
        currency: 'USDC',
        reference: 'error_test_2',
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.success).toBe(false);
      expect(result.error).toContain('greater than 0');
    });

    it('should handle missing reference', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_pubkey',
        amount: new BigNumber('10000000'),
        currency: 'USDC',
        reference: '',
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.success).toBe(false);
      expect(result.error).toContain('required');
    });

    it('should handle DEX swap failures gracefully', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_pubkey',
        amount: new BigNumber('999999999999'), // Extremely large amount
        currency: 'USDC',
        reference: 'error_test_dex',
        aggregatorAddress: 'aggregator_pubkey',
        userToken: 'native',
      };

      const result = await paymentFlow.executePayment(config);

      // Should fail gracefully with meaningful error
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('Edge Cases', () => {
    it('should handle very small payments (micro-payments)', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_pubkey',
        amount: new BigNumber('1'), // 0.000001 USDC
        currency: 'USDC',
        reference: 'edge_test_1',
        aggregatorAddress: 'aggregator_pubkey',
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.success).toBe(true);
    });

    it('should handle very large payments', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_pubkey',
        amount: new BigNumber('1000000000000'), // 1,000,000 USDC
        currency: 'USDC',
        reference: 'edge_test_2',
        aggregatorAddress: 'aggregator_pubkey',
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.success).toBe(true);
    });

    it('should handle maximum batch size (10 merchants)', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: '',
        amount: new BigNumber(0),
        currency: 'USDC',
        reference: 'edge_test_3',
        aggregatorAddress: 'aggregator_pubkey',
        channelId: 'channel_123',
        isMultiMerchant: true,
        batchPayments: Array.from({ length: 10 }, (_, i) => ({
          merchantAddress: `merchant_${i}`,
          amount: new BigNumber('1000000'),
          reference: `edge_batch_${i}`,
        })),
      };

      const result = await paymentFlow.executePayment(config);

      expect(result.success).toBe(true);
      expect(result.paymentMethod).toBe('atomic_batch');
    });
  });

  describe('Performance', () => {
    it('should complete state channel payment in under 100ms', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_pubkey',
        amount: new BigNumber('10000000'),
        currency: 'USDC',
        reference: 'perf_test_1',
        aggregatorAddress: 'aggregator_pubkey',
      };

      const startTime = Date.now();
      const result = await paymentFlow.executePayment(config);
      const duration = Date.now() - startTime;

      expect(result.success).toBe(true);
      expect(duration).toBeLessThan(100);
    });

    it('should complete direct payment in under 5 seconds', async () => {
      const config: PaymentFlowConfig = {
        merchantAddress: 'merchant_pubkey',
        amount: new BigNumber('10000000'),
        currency: 'USDC',
        reference: 'perf_test_2',
      };

      const startTime = Date.now();
      const result = await paymentFlow.executePayment(config);
      const duration = Date.now() - startTime;

      expect(result.success).toBe(true);
      expect(duration).toBeLessThan(5000);
    });
  });
});
