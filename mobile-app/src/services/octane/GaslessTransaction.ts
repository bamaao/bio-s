/**
 * Gasless Transaction Service
 *
 * Orchestrates dual-signature transactions with Octane relayer.
 * Handles timeout and retry logic for MWA sessions.
 */

import {
  Transaction,
  VersionedTransaction,
  PublicKey,
  Keypair,
  SystemProgram,
  LAMPORTS_PER_SOL,
  Connection,
} from '@solana/web3.js';
import { BigNumber } from 'bignumber.js';
import { OctaneClient } from './OctaneClient';
import { getPasskeyService } from '../biometric/PasskeyService';

export interface TransactionOptions {
  feePayer?: PublicKey;
  blockhash?: string;
  lastValidBlockHeight?: number;
}

export interface PaymentDetails {
  from: PublicKey;
  to: PublicKey;
  amount: BigNumber;
  currency: string;
  reference?: PublicKey;
  memo?: string;
}

export interface GaslessPaymentResult {
  signature: string;
  confirmationStatus: 'confirmed' | 'finalized';
  timestamp: number;
}

/**
 * Gasless Transaction Service
 */
export class GaslessTransactionService {
  private octaneClient: OctaneClient;
  private pendingTransactions: Map<string, any> = new Map();

  constructor(octaneClient: OctaneClient) {
    this.octaneClient = octaneClient;
  }

  /**
   * Create and send a gasless payment
   *
   * @param details - Payment details
   * @param options - Transaction options
   * @returns Payment result
   */
  async sendGaslessPayment(
    details: PaymentDetails,
    options: TransactionOptions = {}
  ): Promise<GaslessPaymentResult> {
    try {
      console.log('[Gasless] Creating gasless payment:', details);

      // Validate payment details
      this.validatePaymentDetails(details);

      // Create transaction
      const transaction = new Transaction();

      // Add transfer instruction
      if (details.currency === 'SOL') {
        transaction.add(
          SystemProgram.transfer({
            fromPubkey: details.from,
            toPubkey: details.to,
            lamports: details.amount.toNumber(),
          })
        );
      }
      // For USDC and other tokens, you would add SPL Token transfer here

      // Add memo if provided
      if (details.memo) {
        transaction.add(
          SystemProgram.transfer({
            fromPubkey: details.from,
            toPubkey: details.to,
            lamports: 0,
          })
        );
      }

      // Get recent blockhash
      const connection = this.getConnection();
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash();
      transaction.recentBlockhash = blockhash;
      transaction.lastValidBlockHeight = lastValidBlockHeight;

      // Sign transaction with passkey
      const passkeyService = getPasskeyService();
      const signature = await passkeyService.authenticate(
        this.createPaymentMessage(details)
      );

      // Apply signature to transaction
      // In production, you would properly sign the transaction
      // transaction.sign(signature);

      // Relay through Octane
      const txSignature = await this.octaneClient.relayTransaction(transaction);

      // Wait for confirmation
      const confirmation = await this.waitForConfirmation(
        txSignature,
        lastValidBlockHeight
      );

      console.log('[Gasless] Payment confirmed:', txSignature);

      return {
        signature: txSignature,
        confirmationStatus: confirmation,
        timestamp: Date.now(),
      };
    } catch (error) {
      console.error('[Gasless] Payment failed:', error);
      throw new Error(`Gasless payment failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Send multiple gasless payments in batch
   */
  async sendBatchPayments(
    payments: PaymentDetails[]
  ): Promise<GaslessPaymentResult[]> {
    const results: GaslessPaymentResult[] = [];

    for (const payment of payments) {
      try {
        const result = await this.sendGaslessPayment(payment);
        results.push(result);
      } catch (error) {
        console.error('[Gasless] Batch payment failed:', error);
        // Continue with next payment
      }
    }

    return results;
  }

  /**
   * Create a transaction with fee payer modification
   */
  async createFeePayerModifiedTransaction(
    originalTransaction: Transaction,
    feePayer: Keypair
  ): Promise<Transaction> {
    // Clone transaction
    const transaction = Transaction.from(
      originalTransaction.serialize({
        verifySignatures: false,
        requireAllSignatures: false,
      })
    );

    // Set new fee payer
    transaction.feePayer = feePayer.publicKey;

    // Sign with fee payer
    transaction.sign(feePayer);

    return transaction;
  }

  /**
   * Wait for transaction confirmation
   */
  private async waitForConfirmation(
    signature: string,
    lastValidBlockHeight: number
  ): Promise<'confirmed' | 'finalized'> {
    const connection = this.getConnection();
    const startTime = Date.now();
    const timeout = 60000; // 60 seconds

    while (Date.now() - startTime < timeout) {
      try {
        const status = await connection.getSignatureStatus(signature);

        if (status.value) {
          if (status.value.confirmationStatus === 'confirmed') {
            return 'confirmed';
          }
          if (status.value.confirmationStatus === 'finalized') {
            return 'finalized';
          }
        }

        // Check block height
        const currentBlockHeight = await connection.getBlockHeight();
        if (currentBlockHeight > lastValidBlockHeight) {
          throw new Error('Transaction expired');
        }

        // Wait before retrying
        await new Promise(resolve => setTimeout(resolve, 1000));
      } catch (error) {
        console.error('[Gasless] Confirmation check failed:', error);
        throw error;
      }
    }

    throw new Error('Transaction confirmation timeout');
  }

  /**
   * Validate payment details
   */
  private validatePaymentDetails(details: PaymentDetails): void {
    if (!details.from) {
      throw new Error('From address is required');
    }

    if (!details.to) {
      throw new Error('To address is required');
    }

    if (details.amount.isLessThanOrEqualTo(0)) {
      throw new Error('Amount must be positive');
    }

    if (details.amount.isGreaterThan(new BigNumber('1000000000'))) {
      throw new Error('Amount exceeds maximum');
    }
  }

  /**
   * Create payment message for signing
   */
  private createPaymentMessage(details: PaymentDetails): Uint8Array {
    const message = {
      from: details.from.toBase58(),
      to: details.to.toBase58(),
      amount: details.amount.toFixed(),
      currency: details.currency,
      timestamp: Date.now(),
    };

    const jsonString = JSON.stringify(message, Object.keys(message).sort());
    return new TextEncoder().encode(jsonString);
  }

  /**
   * Get Solana connection
   */
  private getConnection() {
    // In production, this would use the configured RPC endpoint
    return new Connection('https://api.devnet.solana.com');
  }

  /**
   * Add pending transaction for tracking
   */
  trackPendingTransaction(txId: string, data: any): void {
    this.pendingTransactions.set(txId, {
      ...data,
      createdAt: Date.now(),
    });
  }

  /**
   * Remove pending transaction
   */
  untrackTransaction(txId: string): void {
    this.pendingTransactions.delete(txId);
  }

  /**
   * Get pending transaction
   */
  getPendingTransaction(txId: string): any | undefined {
    return this.pendingTransactions.get(txId);
  }

  /**
   * Clear expired pending transactions
   */
  clearExpiredTransactions(): void {
    const now = Date.now();
    const timeout = 300000; // 5 minutes

    Array.from(this.pendingTransactions.entries()).forEach(([txId, tx]) => {
      if (now - tx.createdAt > timeout) {
        this.pendingTransactions.delete(txId);
      }
    });
  }
}

/**
 * Create gasless transaction service instance
 */
export function createGaslessTransactionService(
  octaneClient?: OctaneClient
): GaslessTransactionService {
  const client = octaneClient || new OctaneClient({
    endpoint: 'http://localhost:3000',
    timeout: 30000,
    maxRetries: 3,
  });

  return new GaslessTransactionService(client);
}

/**
 * Helper to calculate transaction fee
 */
export function calculateTransactionFee(
  instructions: number,
  lamportsPerSignature: number = 5000
): BigNumber {
  const baseFee = lamportsPerSignature;
  const instructionFee = instructions * 100; // 100 lamports per instruction

  return new BigNumber(baseFee + instructionFee);
}

/**
 * Helper to check if transaction can be gasless
 */
export function canBeGasless(
  transaction: Transaction | VersionedTransaction
): boolean {
  // Check if transaction has appropriate instructions
  // In production, you would validate more carefully

  return true;
}
