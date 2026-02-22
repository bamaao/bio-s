/**
 * Direct Payment Handler
 *
 * Handles direct on-chain Solana Pay transactions without state channels.
 * Used when no aggregator is available or merchant prefers direct settlement.
 */

import { PublicKey, Transaction, SystemProgram, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { Connection, Keypair } from '@solana/web3.js';
import BigNumber from 'bignumber.js';
import { PasskeyService } from '../biometric/PasskeyService';
import { OctaneClient } from '../octane/OctaneClient';
import { createTransferInstruction, getAssociatedTokenAddress, createAssociatedTokenAccountInstruction, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID } from '@solana/spl-token';

// USDC Mint on Devnet
const USDC_MINT_DEVNET = new PublicKey('Gh9ZwEmdLJ8DscKLTkadXfL8PyKvBvYxpvMLTBsGizBz');
// USDC Mint on Mainnet
const USDC_MINT_MAINNET = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');

export interface DirectPaymentConfig {
  recipient: string;
  amount: BigNumber;
  currency: string;
  reference: string;
  memo?: string;
}

export interface DirectPaymentResult {
  success: boolean;
  signature?: string;
  error?: string;
  confirmationUrl?: string;
}

/**
 * Direct Payment Handler
 *
 * Processes payments directly on-chain without state channels.
 * Uses Octane for gasless transactions when available.
 */
export class DirectPaymentHandler {
  private connection: Connection;
  private passkeyService: PasskeyService;
  private octaneClient: OctaneClient;
  private isMainnet: boolean;

  constructor(rpcUrl: string, isMainnet: boolean = false) {
    this.connection = new Connection(rpcUrl, 'confirmed');
    this.passkeyService = new PasskeyService();
    this.octaneClient = new OctaneClient({
      endpoint: rpcUrl,
      timeout: 30000,
      maxRetries: 3,
    });
    this.isMainnet = isMainnet;
  }

  /**
   * Execute direct payment on-chain
   *
   * Flow:
   * 1. Build transfer transaction
   * 2. Request biometric signature
   * 3. Submit via Octane (gasless) or directly
   * 4. Confirm transaction
   */
  async executePayment(config: DirectPaymentConfig): Promise<DirectPaymentResult> {
    try {
      console.log('[DirectPayment] Starting direct payment', config);

      // Step 1: Validate input
      this.validateConfig(config);

      // Step 2: Determine payment method (SOL vs USDC)
      const isUSDC = config.currency.toUpperCase() === 'USDC';

      // Step 3: Build transaction
      const transaction = await this.buildTransaction(config, isUSDC);

      console.log('[DirectPayment] Transaction built');

      // Step 4: Serialize transaction for signing
      const serializedTransaction = transaction.serializeMessage();

      // Step 5: Request biometric signature
      console.log('[DirectPayment] Requesting biometric signature');
      const authResult = await this.passkeyService.authenticate(
        serializedTransaction
      );

      // Step 6: Add signature to transaction
      transaction.addSignature(
        new PublicKey(config.recipient), // This would be user's pubkey
        Buffer.from(authResult.signature)
      );

      // Step 7: Submit transaction
      const txSignature = await this.submitTransaction(transaction, config);

      console.log('[DirectPayment] Transaction submitted:', txSignature);

      // Step 8: Wait for confirmation
      await this.connection.confirmTransaction(txSignature, 'confirmed');

      return {
        success: true,
        signature: txSignature,
        confirmationUrl: this.getExplorerUrl(txSignature),
      };
    } catch (error) {
      console.error('[DirectPayment] Payment failed:', error);

      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Build transfer transaction
   */
  private async buildTransaction(
    config: DirectPaymentConfig,
    isUSDC: boolean
  ): Promise<Transaction> {
    const recipient = new PublicKey(config.recipient);
    const amount = config.amount.toNumber();

    // Get user's public key
    const userPublicKey = await this.getUserPublicKey();

    const transaction = new Transaction();

    // Add reference key through instruction if provided
    // Note: references are handled at the instruction level in Solana Pay

    if (isUSDC) {
      // USDC Token Transfer
      const usdcMint = this.isMainnet ? USDC_MINT_MAINNET : USDC_MINT_DEVNET;

      // Get or create ATA for sender
      const senderATA = await getAssociatedTokenAddress(usdcMint, userPublicKey);
      const recipientATA = await getAssociatedTokenAddress(usdcMint, recipient);

      // Check if sender ATA exists, if not add instruction to create it
      const senderATAAccount = await this.connection.getAccountInfo(senderATA).catch(() => null);

      if (!senderATAAccount) {
        transaction.add(
          createAssociatedTokenAccountInstruction(
            userPublicKey,
            senderATA,
            userPublicKey,
            usdcMint
          )
        );
      }

      // Check if recipient ATA exists
      const recipientATAAccount = await this.connection.getAccountInfo(recipientATA).catch(() => null);

      if (!recipientATAAccount) {
        transaction.add(
          createAssociatedTokenAccountInstruction(
            userPublicKey,
            recipientATA,
            recipient,
            usdcMint
          )
        );
      }

      // Add transfer instruction
      transaction.add(
        createTransferInstruction(
          senderATA,
          recipientATA,
          userPublicKey,
          amount,
          [],
          TOKEN_PROGRAM_ID
        )
      );
    } else {
      // SOL Transfer
      transaction.add(
        SystemProgram.transfer({
          fromPubkey: userPublicKey,
          toPubkey: recipient,
          lamports: amount,
        })
      );
    }

    // Add memo if provided
    if (config.memo) {
      const { MemoProgram, SystemProgram } = require('@solana/web3.js');
      transaction.add(
        MemoProgram.newMemo(
          new MemoProgram.MemoParams({
            programId: MemoProgram.programId,
            signer: userPublicKey,
            memo: config.memo,
          })
        )
      );
    }

    // Get recent blockhash
    const { blockhash } = await this.connection.getLatestBlockhash();
    transaction.recentBlockhash = blockhash;
    transaction.feePayer = userPublicKey;

    return transaction;
  }

  /**
   * Submit transaction (try Octane first, fallback to direct)
   */
  private async submitTransaction(
    transaction: Transaction,
    config: DirectPaymentConfig
  ): Promise<string> {
    // Try Octane gasless first
    try {
      console.log('[DirectPayment] Attempting gasless via Octane');
      const signature = await this.octaneClient.relayTransaction(transaction);
      console.log('[DirectPayment] Octane relay successful');
      return signature;
    } catch (octaneError) {
      console.warn('[DirectPayment] Octane failed, falling back to direct:', octaneError);

      // Fallback to direct RPC submission
      const signature = await this.connection.sendRawTransaction(
        transaction.serialize()
      );

      return signature;
    }
  }

  /**
   * Get user's public key
   */
  private async getUserPublicKey(): Promise<PublicKey> {
    // In production, get from MWA (Mobile Wallet Adapter)
    // For now, return placeholder
    // TODO: Integrate with MWA to get actual wallet address

    const storedAddress = await this.getWalletAddress();
    return new PublicKey(storedAddress);
  }

  /**
   * Get stored wallet address
   */
  private async getWalletAddress(): Promise<string> {
    // In production, this would:
    // 1. Check if MWA wallet is connected
    // 2. Get address from secure storage
    // 3. Prompt user to connect wallet if needed

    // Placeholder
    return 'user_placeholder_address';
  }

  /**
   * Validate payment configuration
   */
  private validateConfig(config: DirectPaymentConfig): void {
    if (!config.recipient) {
      throw new Error('Recipient address is required');
    }

    if (!config.amount || config.amount.isLessThanOrEqualTo(0)) {
      throw new Error('Amount must be greater than 0');
    }

    // Validate recipient address
    try {
      new PublicKey(config.recipient);
    } catch {
      throw new Error('Invalid recipient address');
    }

    // Validate reference if provided
    if (config.reference) {
      try {
        new PublicKey(config.reference);
      } catch {
        throw new Error('Invalid reference address');
      }
    }
  }

  /**
   * Get block explorer URL for transaction
   */
  private getExplorerUrl(signature: string): string {
    const cluster = this.isMainnet ? 'mainnet-beta' : 'devnet';
    return `https://explorer.solana.com/tx/${signature}?cluster=${cluster}`;
  }

  /**
   * Estimate transaction fee
   */
  async estimateFee(config: DirectPaymentConfig): Promise<BigNumber> {
    const isUSDC = config.currency.toUpperCase() === 'USDC';
    const transaction = await this.buildTransaction(config, isUSDC);

    const fee = await this.connection.getFeeForMessage(
      transaction.compileMessage(),
      'confirmed'
    );

    // Convert lamports to SOL/USDC equivalent
    return new BigNumber(fee.value || 0);
  }

  /**
   * Get balance for address
   */
  async getBalance(address: string, currency: string): Promise<BigNumber> {
    const pubkey = new PublicKey(address);

    if (currency.toUpperCase() === 'USDC') {
      // Get token account balance
      const usdcMint = this.isMainnet ? USDC_MINT_MAINNET : USDC_MINT_DEVNET;
      const ata = await getAssociatedTokenAddress(usdcMint, pubkey);

      try {
        const balance = await this.connection.getTokenAccountBalance(ata);
        return new BigNumber(balance.value.amount);
      } catch {
        // ATA doesn't exist, balance is 0
        return new BigNumber(0);
      }
    } else {
      // Get SOL balance
      const balance = await this.connection.getBalance(pubkey);
      return new BigNumber(balance);
    }
  }

  /**
   * Check if transaction is confirmed
   */
  async isTransactionConfirmed(signature: string): Promise<boolean> {
    const status = await this.connection.getSignatureStatus(signature);

    return (
      status.value !== null &&
      status.value?.confirmationStatus === 'confirmed'
    );
  }
}

/**
 * Singleton instance
 */
let directPaymentInstance: DirectPaymentHandler | null = null;

// Default configuration
const DEFAULT_RPC_URL = 'https://api.devnet.solana.com';
const DEFAULT_IS_MAINNET = false;

export const getDirectPaymentHandler = (
  rpcUrl?: string,
  isMainnet?: boolean
): DirectPaymentHandler => {
  if (!directPaymentInstance) {
    const url = rpcUrl || DEFAULT_RPC_URL;
    const mainnet = isMainnet || DEFAULT_IS_MAINNET;

    directPaymentInstance = new DirectPaymentHandler(url, mainnet);
  }

  return directPaymentInstance;
};

export default DirectPaymentHandler;
