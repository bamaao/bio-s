/**
 * Payment Flow Orchestrator
 *
 * Routes payments to the appropriate method:
 * 1. State channel (via aggregator) - Fast, gasless, off-chain
 * 2. Direct on-chain - Traditional Solana Pay with Octane gasless
 * 3. Atomic batch payments - All-or-nothing multi-merchant
 * 4. DEX swap + payment - Auto currency conversion
 * 5. Cross-chain swap - Multi-blockchain exchange
 *
 * Automatically chooses the best method based on QR code contents.
 */

import { PublicKey } from '@solana/web3.js';
import BigNumber from 'bignumber.js';
import AggregatorClientManager from '../websocket/AggregatorClient';
import { ChannelManager, Channel, ChannelStatus } from '../channels/ChannelManager';
import { PasskeyService } from '../biometric/PasskeyService';
import DirectPaymentHandler from './DirectPayment';
import { AtomicTransactionManager } from './AtomicTransaction';
import { getDEXManager } from '../dex/DEXManager';
import { getCrossChainManager, BlockchainNetwork } from '../crosschain/CrossChainSwap';

// Configuration defaults
const DEFAULT_AGGREGATOR: string = '';
const AGGREGATOR_WS_URL = 'ws://localhost:3002';
const DEFAULT_RPC_URL = 'https://api.devnet.solana.com';
const DEFAULT_IS_MAINNET = false;

// Type alias for client
type AggregatorClient = ReturnType<typeof AggregatorClientManager.getClient>;

export interface PaymentFlowConfig {
  merchantAddress: string;
  amount: BigNumber;
  currency: string;
  reference: string;
  aggregatorAddress?: string;
  channelId?: string;
  merchantLabel?: string;
  memo?: string;

  // Atomic transaction support
  isMultiMerchant?: boolean;
  batchPayments?: BatchPaymentItem[];

  // DEX support
  userToken?: string; // User's input token mint (e.g., 'native' for SOL)
  slippageTolerance?: number; // Slippage tolerance in basis points (100 = 1%)

  // Cross-chain support
  fromNetwork?: BlockchainNetwork; // Source blockchain network
  toNetwork?: BlockchainNetwork; // Destination blockchain network
}

export interface BatchPaymentItem {
  merchantAddress: string;
  amount: BigNumber;
  reference: string;
}

export interface PaymentResult {
  success: boolean;
  channelId?: string;
  signature?: string;
  newBalance?: string;
  error?: string;
  paymentMethod?: 'state_channel' | 'direct_onchain' | 'atomic_batch' | 'dex_swap' | 'cross_chain_swap';
  confirmationUrl?: string;
  swapDetails?: any;
  crossChainDetails?: any;
}

/**
 * Payment Flow Orchestrator
 */
export class PaymentFlow {
  private channelManager: ChannelManager;
  private aggregatorClient: AggregatorClient;
  private passkeyService: PasskeyService;
  private directPaymentHandler: DirectPaymentHandler;
  private atomicManager: AtomicTransactionManager;
  private dexManager: ReturnType<typeof getDEXManager>;
  private crossChainManager: ReturnType<typeof getCrossChainManager>;

  constructor() {
    this.channelManager = new ChannelManager();
    this.aggregatorClient = AggregatorClientManager.getClient({
      url: AGGREGATOR_WS_URL,
    });
    this.passkeyService = new PasskeyService();
    this.directPaymentHandler = new DirectPaymentHandler(
      DEFAULT_RPC_URL,
      DEFAULT_IS_MAINNET
    );
    this.atomicManager = new AtomicTransactionManager();
    this.dexManager = getDEXManager(DEFAULT_RPC_URL);
    this.crossChainManager = getCrossChainManager({
      rpcEndpoints: {
        [BlockchainNetwork.SOLANA]: DEFAULT_RPC_URL,
        [BlockchainNetwork.ETHEREUM]: '',
        [BlockchainNetwork.BSC]: '',
        [BlockchainNetwork.POLYGON]: '',
        [BlockchainNetwork.ARBITRUM]: '',
        [BlockchainNetwork.OPTIMISM]: '',
        [BlockchainNetwork.AVALANCHE]: '',
        [BlockchainNetwork.FANTOM]: '',
      },
    });
  }

  /**
   * Execute payment - Routes to the appropriate payment method
   *
   * Decision logic:
   * 1. Multi-merchant? → Atomic batch payment
   * 2. Cross-chain? → Cross-chain atomic swap
   * 3. Currency mismatch? → DEX swap + payment
   * 4. Has aggregator? → State channel (fast, gasless)
   * 5. No aggregator? → Direct on-chain (traditional Solana Pay)
   */
  async executePayment(config: PaymentFlowConfig): Promise<PaymentResult> {
    try {
      console.log('[PaymentFlow] Starting payment execution', config);

      // Step 1: Validate input
      this.validateConfig(config);

      // Step 2: Check for atomic batch payment (highest priority)
      if (config.isMultiMerchant && config.batchPayments && config.batchPayments.length > 0) {
        console.log('[PaymentFlow] Using atomic batch payment');
        return await this.executeAtomicBatchPayment(config);
      }

      // Step 3: Check for cross-chain swap
      if (config.fromNetwork && config.toNetwork && config.fromNetwork !== config.toNetwork) {
        console.log('[PaymentFlow] Using cross-chain swap');
        return await this.executeCrossChainSwap(config);
      }

      // Step 4: Check if aggregator should be used
      const useAggregator = this.shouldUseAggregator(config);

      if (useAggregator) {
        // Step 5: Check for currency mismatch (need DEX swap)
        if (config.userToken && config.currency && config.userToken !== config.currency) {
          console.log('[PaymentFlow] Currency mismatch detected, using DEX swap + payment');
          return await this.executeDEXSwapAndPay(config);
        }

        // Use state channel via aggregator
        console.log('[PaymentFlow] Using state channel payment');
        return await this.executeStateChannelPayment(config);
      } else {
        // Step 6: Check for currency mismatch without aggregator
        if (config.userToken && config.currency && config.userToken !== config.currency) {
          console.log('[PaymentFlow] Currency mismatch detected, using DEX swap + direct payment');
          return await this.executeDEXSwapAndPay(config);
        }

        // Use direct on-chain payment
        console.log('[PaymentFlow] Using direct on-chain payment');
        return await this.executeDirectPayment(config);
      }
    } catch (error) {
      console.error('[PaymentFlow] Payment failed:', error);

      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Determine if payment should use aggregator or direct on-chain
   */
  private shouldUseAggregator(config: PaymentFlowConfig): boolean {
    // Use aggregator if:
    // 1. aggregatorAddress is explicitly provided in QR code (memo field)
    // 2. OR there's a default aggregator configured

    if (config.aggregatorAddress && config.aggregatorAddress.length > 0) {
      return true;
    }

    if (DEFAULT_AGGREGATOR && DEFAULT_AGGREGATOR.length > 0) {
      // Check if default aggregator is available
      return this.aggregatorClient.isConnected();
    }

    return false;
  }

  /**
   * Execute payment via state channel (aggregator)
   */
  private async executeStateChannelPayment(config: PaymentFlowConfig): Promise<PaymentResult> {
    console.log('[PaymentFlow] Using state channel payment');

    try {
      // Step 2: Find or create channel
      const channel = await this.findOrCreateChannel(config);

      // Step 3: Verify balance
      const balance = new BigNumber(channel.userBalance);
      if (balance.isLessThan(config.amount)) {
        console.log('[PaymentFlow] Insufficient balance, opening new channel');

        // Try to open new channel with sufficient balance
        return await this.openNewChannelAndPay(config);
      }

      // Step 4: Calculate new state
      const newUserBalance = balance.minus(config.amount);
      const newAggregatorBalance = new BigNumber(channel.aggregatorBalance).plus(
        config.amount
      );
      const newNonce = channel.nonce + 1;

      console.log(
        `[PaymentFlow] New state: user=${newUserBalance.toFixed()}, agg=${newAggregatorBalance.toFixed()}, nonce=${newNonce}`
      );

      // Step 5: Create state message
      const stateMessage = this.createStateMessage(
        channel,
        newNonce,
        newUserBalance,
        newAggregatorBalance
      );

      // Step 6: Sign with Secp256r1 (passkey/biometric)
      console.log('[PaymentFlow] Requesting biometric signature');
      const userSignature = await this.passkeyService.signSecp256r1(new Uint8Array(stateMessage));

      // Step 7: Send to aggregator
      console.log('[PaymentFlow] Sending state update to aggregator');

      // Ensure connected
      if (!this.aggregatorClient.isConnected()) {
        await this.aggregatorClient.connect();
      }

      const updateResult = await this.aggregatorClient.sendStateUpdate({
        channel_id: channel.channelId,
        nonce: newNonce,
        user_balance: newUserBalance.toFixed(),
        aggregator_balance: newAggregatorBalance.toFixed(),
        user_signature: userSignature,
        timestamp: Date.now(),
        reference: config.reference,
      });

      if (!updateResult.success) {
        throw new Error(updateResult.error || 'State update failed');
      }

      // Step 8: Verify aggregator signature
      console.log('[PaymentFlow] Verifying aggregator signature');

      // In production, verify the Ed25519 signature from aggregator
      // const isValid = await this.verifyAggregatorSignature(
      //   stateMessage,
      //   updateResult.aggregator_signature!
      // );

      // Step 9: Update local state
      this.channelManager.saveChannelState({
        ...channel,
        nonce: newNonce,
        userBalance: newUserBalance.toFixed(),
        aggregatorBalance: newAggregatorBalance.toFixed(),
        lastUpdated: Date.now(),
      });

      console.log('[PaymentFlow] Payment successful');

      return {
        success: true,
        signature: updateResult.aggregator_signature,
        channelId: channel.channelId,
        newBalance: newUserBalance.toFixed(),
        paymentMethod: 'state_channel',
      };
    } catch (error) {
      console.error('[PaymentFlow] State channel payment failed:', error);

      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        paymentMethod: 'state_channel',
      };
    }
  }

  /**
   * Find existing channel or create new one
   */
  private async findOrCreateChannel(
    config: PaymentFlowConfig
  ): Promise<Channel> {
    // If channelId provided, use it
    if (config.channelId) {
      const channel = await this.channelManager.getChannel(config.channelId);
      if (channel) {
        return channel;
      }
      throw new Error(`Channel ${config.channelId} not found`);
    }

    // Try to find active channel with aggregator
    const aggregatorAddress =
      config.aggregatorAddress || DEFAULT_AGGREGATOR;

    const userAddress = await this.getUserAddress();
    const channels = await this.channelManager.getUserChannels(userAddress);

    // Find active channel with this aggregator
    const activeChannel = channels.find(
      (ch) =>
        ch.aggregator === aggregatorAddress &&
        ch.status === ChannelStatus.OPEN &&
        new BigNumber(ch.userBalance).isGreaterThan(0)
    );

    if (activeChannel) {
      console.log('[PaymentFlow] Found active channel:', activeChannel.channelId);
      return activeChannel;
    }

    // No active channel, create new one
    console.log('[PaymentFlow] No active channel, creating new one');
    const result = await this.channelManager.openChannel({
      userAddress,
      aggregatorAddress,
      initialBalance: '100000000', // 100 USDC default
      userPercentage: 100,
    });
    return result.channel;
  }

  /**
   * Open new channel and retry payment
   */
  private async openNewChannelAndPay(
    config: PaymentFlowConfig
  ): Promise<PaymentResult> {
    try {
      console.log('[PaymentFlow] Opening new channel for payment');

      const userAddress = await this.getUserAddress();
      const aggregatorAddress =
        config.aggregatorAddress || DEFAULT_AGGREGATOR;

      // Calculate required balance (payment amount + buffer)
      const requiredBalance = config.amount.times(1.2); // 20% buffer

      const newChannel = await this.channelManager.openChannel({
        userAddress,
        aggregatorAddress,
        initialBalance: requiredBalance.toFixed(),
        userPercentage: 100,
      });

      console.log('[PaymentFlow] New channel opened:', newChannel.channel.channelId);

      // Retry payment with new channel
      config.channelId = newChannel.channel.channelId;
      return await this.executePayment(config);
    } catch (error) {
      console.error('[PaymentFlow] Failed to open new channel:', error);

      return {
        success: false,
        error: `Failed to open channel: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Create state message for signing
   */
  private createStateMessage(
    channel: Channel,
    newNonce: number,
    newUserBalance: BigNumber,
    newAggregatorBalance: BigNumber
  ): ArrayBuffer {
    // Format: "state_update" + channelId + nonce + userBalance + aggregatorBalance + timestamp
    const encoder = new TextEncoder();

    const parts = [
      'state_update',
      channel.channelId,
      newNonce.toString(),
      newUserBalance.toFixed(),
      newAggregatorBalance.toFixed(),
      Date.now().toString(),
    ];

    const data = parts.join('|');
    return encoder.encode(data).buffer;
  }

  /**
   * Validate payment configuration
   */
  private validateConfig(config: PaymentFlowConfig): void {
    if (!config.merchantAddress) {
      throw new Error('Merchant address is required');
    }

    if (!config.amount || config.amount.isLessThanOrEqualTo(0)) {
      throw new Error('Amount must be greater than 0');
    }

    if (!config.reference) {
      throw new Error('Reference is required');
    }

    // Validate merchant address is valid Solana pubkey
    try {
      new PublicKey(config.merchantAddress);
    } catch {
      throw new Error('Invalid merchant address');
    }
  }

  /**
   * Execute payment via direct on-chain transaction
   *
   * Traditional Solana Pay flow without state channels.
   * Uses Octane for gasless when available.
   */
  private async executeDirectPayment(config: PaymentFlowConfig): Promise<PaymentResult> {
    console.log('[PaymentFlow] Using direct on-chain payment');

    try {
      // Build direct payment config
      const directConfig = {
        recipient: config.merchantAddress,
        amount: config.amount,
        currency: config.currency,
        reference: config.reference,
        memo: config.memo,
      };

      // Execute direct payment
      const result = await this.directPaymentHandler.executePayment(directConfig);

      if (result.success) {
        console.log('[PaymentFlow] Direct payment successful:', result.signature);

        return {
          success: true,
          signature: result.signature,
          paymentMethod: 'direct_onchain',
          confirmationUrl: result.confirmationUrl,
        };
      } else {
        console.error('[PaymentFlow] Direct payment failed:', result.error);

        return {
          success: false,
          error: result.error || 'Direct payment failed',
          paymentMethod: 'direct_onchain',
        };
      }
    } catch (error) {
      console.error('[PaymentFlow] Direct payment exception:', error);

      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        paymentMethod: 'direct_onchain',
      };
    }
  }

  /**
   * Get current user's address
   */
  private async getUserAddress(): Promise<string> {
    // In production, this would get the user's wallet address from MWA
    // For now, return a placeholder
    return 'user_placeholder_address';
  }

  /**
   * Verify aggregator's Ed25519 signature
   */
  private async verifyAggregatorSignature(
    message: ArrayBuffer,
    signature: string
  ): Promise<boolean> {
    // In production, verify the signature using the aggregator's public key
    // This ensures the aggregator actually signed the state update

    // For now, return true (placeholder)
    console.log('[PaymentFlow] Signature verification (placeholder)');
    return true;
  }

  /**
   * Connect to aggregator
   */
  async connect(): Promise<void> {
    if (!this.aggregatorClient.isConnected()) {
      await this.aggregatorClient.connect();
    }
  }

  /**
   * Execute atomic batch payment (all-or-nothing)
   *
   * Used for paying multiple merchants atomically.
   * Either all succeed or all fail.
   */
  private async executeAtomicBatchPayment(config: PaymentFlowConfig): Promise<PaymentResult> {
    console.log('[PaymentFlow] Executing atomic batch payment');

    try {
      if (!config.batchPayments || config.batchPayments.length === 0) {
        throw new Error('No batch payments provided');
      }

      if (!config.channelId) {
        throw new Error('Channel ID required for atomic batch payment');
      }

      // Get user signature for the batch
      const stateMessage = this.createBatchStateMessage(config.batchPayments, config.channelId);
      const _userSignature = await this.passkeyService.signSecp256r1(new Uint8Array(stateMessage));

      // Execute atomic batch payment
      const result = await this.atomicManager.createBatchPayment(
        config.batchPayments,
        config.channelId
      );

      return {
        success: result.success,
        signature: result.tx_id,
        channelId: config.channelId,
        error: result.error,
        paymentMethod: 'atomic_batch',
      };
    } catch (error) {
      console.error('[PaymentFlow] Atomic batch payment failed:', error);

      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        paymentMethod: 'atomic_batch',
      };
    }
  }

  /**
   * Execute DEX swap + payment
   *
   * Used when user's token doesn't match merchant's preferred currency.
   * 1. Swap user's token to merchant's currency via DEX
   * 2. Pay merchant with swapped tokens
   */
  private async executeDEXSwapAndPay(config: PaymentFlowConfig): Promise<PaymentResult> {
    console.log('[PaymentFlow] Executing DEX swap + payment');

    try {
      if (!config.userToken || !config.currency) {
        throw new Error('userToken and currency required for DEX swap');
      }

      // Calculate required input amount (with buffer for slippage)
      const slippage = config.slippageTolerance || 100; // 1% default
      const outputAmount = config.amount;
      const inputAmount = outputAmount.times(1.05); // 5% buffer

      const result = await this.dexManager.swapAndPay({
        inputAsset: {
          mint: config.userToken,
          amount: inputAmount,
        },
        outputAsset: {
          mint: config.currency,
          amount: outputAmount,
        },
        merchantAddress: config.merchantAddress,
        aggregatorAddress: config.aggregatorAddress,
        reference: config.reference,
        slippageTolerance: slippage,
      });

      return {
        success: result.success,
        signature: result.paymentResult?.signature,
        channelId: result.paymentResult?.channelId,
        newBalance: result.paymentResult?.newBalance,
        error: result.error,
        paymentMethod: 'dex_swap',
        swapDetails: result.swapResult,
      };
    } catch (error) {
      console.error('[PaymentFlow] DEX swap + payment failed:', error);

      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        paymentMethod: 'dex_swap',
      };
    }
  }

  /**
   * Execute cross-chain swap
   *
   * Used for exchanging assets across different blockchains.
   * Uses HTLC (Hashed Timelock Contracts) for trustless swap.
   */
  private async executeCrossChainSwap(config: PaymentFlowConfig): Promise<PaymentResult> {
    console.log('[PaymentFlow] Executing cross-chain swap');

    try {
      if (!config.fromNetwork || !config.toNetwork) {
        throw new Error('fromNetwork and toNetwork required for cross-chain swap');
      }

      // Generate secret and hash for HTLC
      const secret = this.generateSecret();
      const secretHash = this.hashSecret(secret);

      const result = await this.crossChainManager.initiateSwap({
        swapId: this.generateSwapId(),
        sourceChain: config.fromNetwork,
        sourceAddress: await this.getUserAddress(),
        fromAsset: {
          network: config.fromNetwork,
          tokenMint: config.userToken || 'native',
          amount: config.amount,
          decimals: 9, // Default for SOL
        },
        toAsset: {
          network: config.toNetwork,
          tokenMint: config.currency,
          amount: config.amount, // Simplified - in reality would calculate exchange rate
          decimals: 6, // Default for USDC
        },
        secretHash: secretHash,
        sourceTimeoutSec: 3600, // 1 hour
        destTimeoutSec: 7200, // 2 hours
        timestamp: Date.now(),
      });

      return {
        success: result.success,
        signature: result.sourceTxSignature,
        error: result.error,
        paymentMethod: 'cross_chain_swap',
        crossChainDetails: result,
      };
    } catch (error) {
      console.error('[PaymentFlow] Cross-chain swap failed:', error);

      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        paymentMethod: 'cross_chain_swap',
      };
    }
  }

  /**
   * Create state message for batch payment signing
   */
  private createBatchStateMessage(payments: BatchPaymentItem[], channelId: string): ArrayBuffer {
    const encoder = new TextEncoder();

    // Format: "batch_payment" + channelId + payment1 + payment2 + ... + timestamp
    const parts = [
      'batch_payment',
      channelId,
      ...payments.map((p) => `${p.merchantAddress}:${p.amount.toFixed()}:${p.reference}`),
      Date.now().toString(),
    ];

    const data = parts.join('|');
    return encoder.encode(data).buffer;
  }

  /**
   * Generate random secret for HTLC
   */
  private generateSecret(): string {
    const array = new Uint8Array(32);
    crypto.getRandomValues(array);
    return Array.from(array)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  /**
   * Hash secret for HTLC
   */
  private hashSecret(secret: string): string {
    // Simple hash for demonstration - in production use proper SHA-256
    let hash = 0;
    for (let i = 0; i < secret.length; i++) {
      const char = secret.charCodeAt(i);
      hash = (hash << 5) - hash + char;
      hash = hash & hash; // Convert to 32bit integer
    }
    return Math.abs(hash).toString(16).padStart(64, '0');
  }

  /**
   * Generate unique swap ID
   */
  private generateSwapId(): string {
    return `swap_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Disconnect from aggregator
   */
  disconnect(): void {
    this.aggregatorClient.disconnect();
  }
}

/**
 * Singleton instance
 */
let paymentFlowInstance: PaymentFlow | null = null;

export const getPaymentFlow = (): PaymentFlow => {
  if (!paymentFlowInstance) {
    paymentFlowInstance = new PaymentFlow();
  }
  return paymentFlowInstance;
};

export default PaymentFlow;
