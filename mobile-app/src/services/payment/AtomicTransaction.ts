/**
 * Atomic Transaction Client
 *
 * Manages atomic multi-operation transactions in state channels.
 * Ensures all operations succeed atomically or none do.
 */

import BigNumber from 'bignumber.js';
import { v4 as uuidv4 } from 'uuid';
import AggregatorClientManager from '../websocket/AggregatorClient';

// Default aggregator URL
const DEFAULT_AGGREGATOR_URL = 'ws://localhost:3002';

// Operation types
export enum AtomicOperationType {
  STATE_UPDATE = 'STATE_UPDATE',
  CLOSE_CHANNEL = 'CLOSE_CHANNEL',
  SETTLE_CHANNEL = 'SETTLE_CHANNEL',
}

// Atomic operation
export interface AtomicOperation {
  type: AtomicOperationType;
  channel_id?: string;
  nonce?: number;
  user_balance?: number;
  aggregator_balance?: number;
  merchant_balance?: number;
  user_signature?: string;
  final_user_signature?: string;
  final_aggregator_signature?: string;
}

// Atomic transaction request
export interface AtomicTransactionRequest {
  tx_id: string;
  operations: AtomicOperation[];
  timestamp: number;
  timeout_sec: number;
}

// Atomic transaction result
export interface AtomicTransactionResult {
  tx_id: string;
  success: boolean;
  executed_operations: string[];
  aggregator_signatures: string[];
  error?: string;
  execution_time_ms: number;
}

/**
 * Atomic Transaction Manager
 *
 * Manages atomic multi-operation transactions.
 */
export class AtomicTransactionManager {
  private aggregatorClient: ReturnType<typeof AggregatorClientManager.getClient>;
  private pendingTransactions: Map<string, AtomicTransactionRequest> = new Map();
  private maxOperations: number = 10;
  private maxTimeout: number = 60; // seconds

  constructor() {
    this.aggregatorClient = AggregatorClientManager.getClient({
      url: DEFAULT_AGGREGATOR_URL,
    });
  }

  /**
   * Execute atomic transaction
   *
   * All operations succeed or none do.
   */
  async executeAtomicTransaction(
    request: AtomicTransactionRequest
  ): Promise<AtomicTransactionResult> {
    try {
      console.log('[AtomicTransaction] Executing atomic transaction:', request.tx_id);

      // Step 1: Validate request
      this.validateRequest(request);

      // Step 2: Store as pending
      this.pendingTransactions.set(request.tx_id, request);

      // Step 3: Send to aggregator via WebSocket
      if (!this.aggregatorClient.isConnected()) {
        await this.aggregatorClient.connect();
      }

      // Step 4: Send atomic transaction request
      // Note: This would use a new WebSocket message type
      const result = await this.sendAtomicTransaction(request);

      // Step 5: Remove from pending
      this.pendingTransactions.delete(request.tx_id);

      console.log('[AtomicTransaction] Result:', result);

      return result;
    } catch (error) {
      console.error('[AtomicTransaction] Failed:', error);

      // Remove from pending
      this.pendingTransactions.delete(request.tx_id);

      return {
        tx_id: request.tx_id,
        success: false,
        executed_operations: [],
        aggregator_signatures: [],
        error: error instanceof Error ? error.message : String(error),
        execution_time_ms: 0,
      };
    }
  }

  /**
   * Create atomic batch payment
   *
   * Pay multiple merchants atomically.
   */
  async createBatchPayment(
    payments: BatchPaymentItem[],
    channelId: string
  ): Promise<AtomicTransactionResult> {
    console.log(`[AtomicTransaction] Creating batch payment for ${payments.length} merchants`);

    // Calculate total amount
    const totalAmount = payments.reduce(
      (sum, p) => sum.plus(p.amount),
      new BigNumber(0)
    );

    // Validate all payments
    for (const payment of payments) {
      if (!payment.merchantAddress) {
        throw new Error('Merchant address required for all payments');
      }
      if (payment.amount.isLessThanOrEqualTo(0)) {
        throw new Error('All amounts must be greater than 0');
      }
    }

    // Get current channel state
    const currentChannel = await this.getCurrentChannelState(channelId);
    const currentBalance = new BigNumber(currentChannel.userBalance);

    if (currentBalance.isLessThan(totalAmount)) {
      throw new Error(`Insufficient balance: required ${totalAmount.toFixed()}, available ${currentBalance.toFixed()}`);
    }

    // Create atomic operations for each payment
    const operations: AtomicOperation[] = [];
    let runningBalance = currentBalance;
    let nonce = currentChannel.nonce;

    for (const payment of payments) {
      const newBalance = runningBalance.minus(payment.amount);
      const aggregatorIncrease = payment.amount; // Full amount goes to aggregator

      operations.push({
        type: AtomicOperationType.STATE_UPDATE,
        channel_id: channelId,
        nonce: nonce + 1,
        user_balance: newBalance.toNumber(),
        aggregator_balance: currentChannel.aggregator_balance + aggregatorIncrease.toNumber(),
        merchant_balance: payment.merchantBalance?.toNumber(),
        user_signature: '', // Will be filled during execution
      });

      runningBalance = newBalance;
      nonce += 1;
    }

    // Create and execute atomic transaction
    const request: AtomicTransactionRequest = {
      tx_id: uuidv4(),
      operations,
      timestamp: Date.now(),
      timeout_sec: 30,
    };

    return await this.executeAtomicTransaction(request);
  }

  /**
   * Create atomic payment with channel closure
   *
   * Execute final payment and close channel atomically.
   */
  async createPaymentWithClose(
    paymentAmount: BigNumber,
    channelId: string,
    userSignature: string
  ): Promise<AtomicTransactionResult> {
    console.log('[AtomicTransaction] Creating payment with channel close');

    // Get current channel state
    const currentChannel = await this.getCurrentChannelState(channelId);

    // Calculate final balances
    const finalUserBalance = new BigNumber(currentChannel.userBalance).minus(paymentAmount);
    const finalAggregatorBalance = new BigNumber(currentChannel.aggregatorBalance).plus(paymentAmount);

    // Create operations
    const operations: AtomicOperation[] = [
      // Operation 1: Final state update
      {
        type: AtomicOperationType.STATE_UPDATE,
        channel_id: channelId,
        nonce: currentChannel.nonce + 1,
        user_balance: finalUserBalance.toNumber(),
        aggregator_balance: finalAggregatorBalance.toNumber(),
        user_signature: userSignature,
      },
      // Operation 2: Close channel
      {
        type: AtomicOperationType.CLOSE_CHANNEL,
        channel_id: channelId,
        user_signature: userSignature, // Same signature for both
      },
    ];

    const request: AtomicTransactionRequest = {
      tx_id: uuidv4(),
      operations,
      timestamp: Date.now(),
      timeout_sec: 30,
    };

    return await this.executeAtomicTransaction(request);
  }

  /**
   * Validate atomic transaction request
   */
  private validateRequest(request: AtomicTransactionRequest): void {
    if (!request.tx_id) {
      throw new Error('Transaction ID is required');
    }

    if (request.operations.length === 0) {
      throw new Error('Atomic transaction must have at least one operation');
    }

    if (request.operations.length > this.maxOperations) {
      throw new Error(
        `Too many operations: ${request.operations.length} (max ${this.maxOperations})`
      );
    }

    if (request.timeout_sec > this.maxTimeout) {
      throw new Error(
        `Timeout too large: ${request.timeout_sec}s (max ${this.maxTimeout}s)`
      );
    }

    // Validate each operation
    for (const op of request.operations) {
      if (!op.type) {
        throw new Error('Operation type is required');
      }

      switch (op.type) {
        case AtomicOperationType.STATE_UPDATE:
          if (!op.channel_id || !op.nonce) {
            throw new Error('State update requires channel_id and nonce');
          }
          if (op.user_balance === undefined || op.aggregator_balance === undefined) {
            throw new Error('State update requires balances');
          }
          break;

        case AtomicOperationType.CLOSE_CHANNEL:
          if (!op.channel_id) {
            throw new Error('Close channel requires channel_id');
          }
          break;

        case AtomicOperationType.SETTLE_CHANNEL:
          if (!op.channel_id) {
            throw new Error('Settle channel requires channel_id');
          }
          if (!op.final_user_signature || !op.final_aggregator_signature) {
            throw new Error('Settle requires both signatures');
          }
          break;
      }
    }
  }

  /**
   * Send atomic transaction to aggregator
   */
  private async sendAtomicTransaction(
    request: AtomicTransactionRequest
  ): Promise<AtomicTransactionResult> {
    // In production, this would use WebSocket to send atomic transaction
    // For now, simulate the response

    const startTime = Date.now();

    // Simulate execution
    await new Promise((resolve) => setTimeout(resolve, 100));

    return {
      tx_id: request.tx_id,
      success: true,
      executed_operations: request.operations.map((_, i) => `op_${i}`),
      aggregator_signatures: ['mock_signature_1', 'mock_signature_2'],
      error: undefined,
      execution_time_ms: Date.now() - startTime,
    };
  }

  /**
   * Get current channel state
   */
  private async getCurrentChannelState(channelId: string): Promise<any> {
    // In production, fetch from channel manager
    // For now, return mock state
    return {
      channel_id: channelId,
      user_balance: 100000000, // 100 USDC
      aggregator_balance: 0,
      nonce: 0,
    };
  }

  /**
   * Get pending transaction
   */
  getPendingTransaction(txId: string): AtomicTransactionRequest | undefined {
    return this.pendingTransactions.get(txId);
  }

  /**
   * Get all pending transactions
   */
  getAllPendingTransactions(): AtomicTransactionRequest[] {
    return Array.from(this.pendingTransactions.values());
  }

  /**
   * Cancel pending transaction
   */
  cancelTransaction(txId: string): boolean {
    return this.pendingTransactions.delete(txId);
  }
}

// Batch payment item
export interface BatchPaymentItem {
  merchantAddress: string;
  amount: BigNumber;
  reference?: string;
  merchantBalance?: BigNumber; // For hub-and-spoke model
}

/**
 * Singleton instance
 */
let atomicTxManagerInstance: AtomicTransactionManager | null = null;

export const getAtomicTransactionManager = (): AtomicTransactionManager => {
  if (!atomicTxManagerInstance) {
    atomicTxManagerInstance = new AtomicTransactionManager();
  }
  return atomicTxManagerInstance;
};

export default AtomicTransactionManager;
