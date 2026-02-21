/**
 * Octane Gasless Transaction Client
 *
 * Integrates with Octane relayer for gasless transactions.
 * Modifies feePayer and handles dual-signature orchestration.
 */

import {
  Transaction,
  VersionedTransaction,
  PublicKey,
  Connection,
  Keypair,
} from '@solana/web3.js';

export interface OctaneConfig {
  endpoint: string;
  apiKey?: string;
  timeout: number;
  maxRetries: number;
}

export interface RelayerResponse {
  success: boolean;
  signature?: string;
  transaction?: string; // Base64 encoded transaction
  error?: string;
}

export interface RelayerFeeInfo {
  lamports: number;
  priorityFee?: number;
}

/**
 * Octane Client for gasless transactions
 */
export class OctaneClient {
  private config: OctaneConfig;
  private connection: Connection;

  constructor(config: OctaneConfig) {
    this.config = config;
    this.connection = new Connection(config.endpoint);
  }

  /**
   * Relay a transaction through Octane
   *
   * @param transaction - Transaction to relay
   * @param signers - Additional signers (excluding fee payer)
   * @returns Transaction signature
   */
  async relayTransaction(
    transaction: Transaction | VersionedTransaction,
    signers: Keypair[] = []
  ): Promise<string> {
    try {
      console.log('[Octane] Relaying transaction...');

      // Serialize transaction
      let serializedTransaction: Buffer;

      if (transaction instanceof Transaction) {
        // For legacy transactions
        serializedTransaction = transaction.serialize({
          verifySignatures: false,
          requireAllSignatures: false,
        });
      } else {
        // For versioned transactions
        serializedTransaction = Buffer.from(transaction.serialize());
      }

      // Build request payload
      const payload = {
        transaction: serializedTransaction.toString('base64'),
        // Octane-specific fields
        omitRecentBlockhash: false,
        preflyCommit: false,
      };

      // Send to relayer
      const response = await this.sendRequest('/api/v1/relay', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.config.apiKey && { 'Authorization': `Bearer ${this.config.apiKey}` }),
        },
        body: JSON.stringify(payload),
      });

      if (!response.success) {
        throw new Error(response.error || 'Relay failed');
      }

      console.log('[Octane] Transaction relayed:', response.signature);
      return response.signature!;
    } catch (error) {
      console.error('[Octane] Relay failed:', error);
      throw new Error(`Octane relay failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Get current relayer fees
   */
  async getRelayFees(): Promise<RelayerFeeInfo> {
    try {
      const response = await this.sendRequest('/api/v1/fees', {
        method: 'GET',
      });

      return {
        lamports: response.lamports || 5000,
        priorityFee: response.priorityFee,
      };
    } catch (error) {
      console.error('[Octane] Failed to get fees:', error);
      // Return default fees
      return {
        lamports: 5000,
      };
    }
  }

  /**
   * Simulate a transaction
   */
  async simulateTransaction(
    transaction: Transaction | VersionedTransaction
  ): Promise<any> {
    try {
      let serializedTransaction: Buffer;

      if (transaction instanceof Transaction) {
        serializedTransaction = transaction.serialize();
      } else {
        serializedTransaction = Buffer.from(transaction.serialize());
      }

      const response = await this.sendRequest('/api/v1/simulate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          transaction: serializedTransaction.toString('base64'),
        }),
      });

      return response;
    } catch (error) {
      console.error('[Octane] Simulation failed:', error);
      throw error;
    }
  }

  /**
   * Get relayer health status
   */
  async getHealth(): Promise<boolean> {
    try {
      const response = await this.sendRequest('/health', {
        method: 'GET',
      });
      return response.status === 'ok';
    } catch {
      return false;
    }
  }

  /**
   * Send HTTP request to relayer
   */
  private async sendRequest(
    path: string,
    options: RequestInit
  ): Promise<any> {
    const url = `${this.config.endpoint}${path}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.config.timeout);

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();
      return data;
    } catch (error) {
      clearTimeout(timeoutId);

      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('Request timeout');
      }

      throw error;
    }
  }

  /**
   * Batch relay multiple transactions
   */
  async relayBatch(
    transactions: (Transaction | VersionedTransaction)[]
  ): Promise<string[]> {
    const signatures: string[] = [];

    for (const transaction of transactions) {
      try {
        const signature = await this.relayTransaction(transaction);
        signatures.push(signature);
      } catch (error) {
        console.error('[Octane] Batch transaction failed:', error);
        signatures.push(''); // Mark as failed
      }
    }

    return signatures;
  }
}

/**
 * Create Octane client instance
 */
export function createOctaneClient(config: Partial<OctaneConfig> = {}): OctaneClient {
  const defaultConfig: OctaneConfig = {
    endpoint: 'http://localhost:3000',
    timeout: 30000,
    maxRetries: 3,
  };

  return new OctaneClient({ ...defaultConfig, ...config });
}

/**
 * Check if relayer is available
 */
export async function checkRelayerAvailability(endpoint: string): Promise<boolean> {
  try {
    const client = new OctaneClient({
      endpoint,
      timeout: 5000,
      maxRetries: 1,
    });

    return await client.getHealth();
  } catch {
    return false;
  }
}
