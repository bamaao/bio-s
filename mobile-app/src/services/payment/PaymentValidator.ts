/**
 * Payment Validator
 *
 * Validates payments before processing.
 * Checks balance, amount, and channel availability.
 */

import { PublicKey, Connection, ParsedAccountData } from '@solana/web3.js';
import { BigNumber } from 'bignumber.js';
import { getChannelManager, findBestChannelForPayment } from '../channels/ChannelManager';
import { SOLANA_RPC_URL, USDC_MINT } from '@shared/constants';

export interface ValidationResult {
  valid: boolean;
  error?: string;
  warning?: string;
  suggestedAmount?: BigNumber;
  useChannel?: boolean;
  channelId?: string;
}

export interface BalanceInfo {
  usdcBalance: BigNumber;
  solBalance: BigNumber;
  availableBalance: BigNumber;
  stakedBalance: BigNumber;
}

export interface PaymentValidationParams {
  from: string;
  to: string;
  amount: BigNumber;
  currency: string;
  forceOnChain?: boolean;
}

/**
 * Payment Validator Service
 */
export class PaymentValidator {
  private channelManager = getChannelManager();
  private connection: Connection;
  private balanceCache: Map<string, { data: BalanceInfo; timestamp: number }> = new Map();
  private readonly CACHE_TTL = 10000; // 10 seconds
  private readonly USDC_DECIMALS = 6;

  constructor(rpcEndpoint?: string) {
    this.connection = new Connection(rpcEndpoint || SOLANA_RPC_URL, 'confirmed');
  }

  /**
   * Validate payment before processing
   */
  async validatePayment(params: PaymentValidationParams): Promise<ValidationResult> {
    try {
      console.log('[PaymentValidator] Validating payment:', params);

      // Basic validation
      const basicResult = this.validateBasicParams(params);
      if (!basicResult.valid) {
        return basicResult;
      }

      // Check balance
      const balanceResult = await this.validateBalance(params);
      if (!balanceResult.valid) {
        return balanceResult;
      }

      // Check channel availability (if not forced on-chain)
      if (!params.forceOnChain) {
        const channelResult = await this.validateChannelAvailability(params);
        if (channelResult.valid) {
          return {
            ...channelResult,
            useChannel: true,
          };
        }

        // If channel not available but on-chain is fine, use on-chain with warning
        if (balanceResult.valid) {
          return {
            ...balanceResult,
            warning: channelResult.error || 'Channel not available, using on-chain payment',
            useChannel: false,
          };
        }
      }

      return balanceResult;
    } catch (error) {
      console.error('[PaymentValidator] Validation error:', error);
      return {
        valid: false,
        error: `Validation failed: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Validate basic parameters
   */
  private validateBasicParams(params: PaymentValidationParams): ValidationResult {
    // Validate addresses
    if (!params.from) {
      return { valid: false, error: 'From address is required' };
    }

    if (!params.to) {
      return { valid: false, error: 'To address is required' };
    }

    try {
      new PublicKey(params.from);
    } catch {
      return { valid: false, error: 'Invalid from address' };
    }

    try {
      new PublicKey(params.to);
    } catch {
      return { valid: false, error: 'Invalid to address' };
    }

    // Validate amount
    if (!params.amount || params.amount.isLessThanOrEqualTo(0)) {
      return { valid: false, error: 'Amount must be positive' };
    }

    if (params.amount.isGreaterThan(new BigNumber('1000000000'))) {
      return { valid: false, error: 'Amount exceeds maximum (1B)' };
    }

    // Validate currency
    const supportedCurrencies = ['USDC', 'SOL', 'USDT'];
    if (!supportedCurrencies.includes(params.currency)) {
      return {
        valid: false,
        error: `Unsupported currency: ${params.currency}`,
      };
    }

    return { valid: true };
  }

  /**
   * Validate balance
   */
  private async validateBalance(
    params: PaymentValidationParams
  ): Promise<ValidationResult> {
    // In production, fetch actual balance from RPC or local cache
    const balanceInfo = await this.fetchBalanceInfo(params.from);

    const requiredBalance = params.amount;

    if (balanceInfo.availableBalance.isLessThan(requiredBalance)) {
      // Check if total balance is sufficient
      if (balanceInfo.usdcBalance.isGreaterThanOrEqualTo(requiredBalance)) {
        return {
          valid: true,
          warning: 'Insufficient available balance (some funds in channels)',
          suggestedAmount: balanceInfo.availableBalance,
        };
      }

      return {
        valid: false,
        error: `Insufficient balance. Required: ${requiredBalance.toFixed()}, Available: ${balanceInfo.availableBalance.toFixed()}`,
        suggestedAmount: balanceInfo.availableBalance,
      };
    }

    return { valid: true };
  }

  /**
   * Validate channel availability
   */
  private async validateChannelAvailability(
    params: PaymentValidationParams
  ): Promise<ValidationResult> {
    try {
      const activeChannels = this.channelManager.getActiveChannels();

      if (activeChannels.length === 0) {
        return {
          valid: false,
          error: 'No active channels available',
        };
      }

      // Find best channel for this payment
      const bestChannel = findBestChannelForPayment(params.amount, activeChannels);

      if (!bestChannel) {
        // Check if we should suggest opening a channel
        const totalChannelBalance = activeChannels.reduce((sum, ch) => {
          return sum.plus(new BigNumber(ch.userBalance));
        }, new BigNumber(0));

        if (totalChannelBalance.isGreaterThan(0)) {
          return {
            valid: false,
            error: `No channel with sufficient balance. Total channel balance: ${totalChannelBalance.toFixed()}`,
          };
        }

        return {
          valid: false,
          error: 'No active channels. Consider opening a channel for faster payments.',
        };
      }

      // Check channel health
      const utilization = this.channelManager.getUtilization(bestChannel.channelId);

      if (utilization < 10) {
        return {
          valid: true,
          warning: 'Channel balance low. Consider refilling.',
          channelId: bestChannel.channelId,
        };
      }

      return {
        valid: true,
        channelId: bestChannel.channelId,
      };
    } catch (error) {
      console.error('[PaymentValidator] Channel validation error:', error);
      return {
        valid: false,
        error: 'Channel validation failed',
      };
    }
  }

  /**
   * Fetch balance information from RPC
   * Implements caching to avoid redundant RPC calls
   */
  private async fetchBalanceInfo(address: string): Promise<BalanceInfo> {
    try {
      // Check cache first
      const cached = this.balanceCache.get(address);
      if (cached && Date.now() - cached.timestamp < this.CACHE_TTL) {
        console.log('[PaymentValidator] Using cached balance for', address);
        return cached.data;
      }

      console.log('[PaymentValidator] Fetching balance from RPC for', address);

      // Validate address format
      let publicKey: PublicKey;
      try {
        publicKey = new PublicKey(address);
      } catch (error) {
        throw new Error(`Invalid address format: ${address}`);
      }

      // Fetch SOL balance (in lamports)
      const solBalanceLamports = await this.connection.getBalance(publicKey, 'confirmed');
      const solBalance = new BigNumber(solBalanceLamports).div(1e9); // Convert to SOL

      // Fetch USDC balance
      const usdcBalance = await this.fetchTokenBalance(publicKey, USDC_MINT);

      // Calculate available balance (SOL - minimum rent)
      const minimumRentForAccount = await this.connection.getMinimumBalanceForRentExemption(0);
      const reservedLamports = minimumRentForAccount * 2; // Reserve for 2 accounts
      const availableSol = new BigNumber(Math.max(0, solBalanceLamports - reservedLamports)).div(1e9);

      // For now, available balance is USDC balance (can be enhanced with staked balance calculation)
      const availableBalance = usdcBalance;
      const stakedBalance = new BigNumber('0'); // TODO: Implement staked balance calculation

      const balanceInfo: BalanceInfo = {
        usdcBalance,
        solBalance,
        availableBalance,
        stakedBalance,
      };

      // Cache the result
      this.balanceCache.set(address, {
        data: balanceInfo,
        timestamp: Date.now(),
      });

      console.log('[PaymentValidator] Balance fetched:', {
        usdc: usdcBalance.toFixed(),
        sol: solBalance.toFixed(),
        available: availableBalance.toFixed(),
      });

      return balanceInfo;
    } catch (error) {
      console.error('[PaymentValidator] Failed to fetch balance:', error);

      // If RPC call fails, provide more helpful error
      if (error instanceof Error) {
        if (error.message.includes('fetch')) {
          throw new Error('Unable to connect to Solana network. Please check your connection.');
        }
        throw new Error(`Failed to fetch balance: ${error.message}`);
      }

      throw new Error('Unable to fetch balance information');
    }
  }

  /**
   * Fetch token balance for a specific mint
   *
   * @param owner - Owner's public key
   * @param mintAddress - Token mint address
   * @returns Token balance as BigNumber
   */
  private async fetchTokenBalance(owner: PublicKey, mintAddress: string): Promise<BigNumber> {
    try {
      const mintPubkey = new PublicKey(mintAddress);

      // Get all token accounts for the owner
      const tokenAccounts = await this.connection.getParsedTokenAccountsByOwner(
        owner,
        { mint: mintPubkey },
        'confirmed'
      );

      // Sum up balances from all accounts
      let totalBalance = new BigNumber(0);

      for (const accountInfo of tokenAccounts.value) {
        const parsedData = accountInfo.account.data.parsed as { info?: { tokenAmount?: { uiAmountString?: string } } };
        if (parsedData?.info?.tokenAmount) {
          const amount = parsedData.info.tokenAmount;
          if (amount.uiAmountString) {
            totalBalance = totalBalance.plus(new BigNumber(amount.uiAmountString));
          }
        }
      }

      return totalBalance;
    } catch (error) {
      console.error(`[PaymentValidator] Failed to fetch token balance for ${mintAddress}:`, error);

      // If token account fetch fails, return 0 (no balance)
      return new BigNumber(0);
    }
  }

  /**
   * Clear balance cache (call after transactions)
   */
  clearBalanceCache(address?: string): void {
    if (address) {
      this.balanceCache.delete(address);
      console.log('[PaymentValidator] Cleared cache for', address);
    } else {
      this.balanceCache.clear();
      console.log('[PaymentValidator] Cleared all cache');
    }
  }

  /**
   * Fetch balance information
   * In production, this would query RPC or local cache
   */
  private async fetchBalanceInfoOld(address: string): Promise<BalanceInfo> {
    // Mock data - in production, fetch from RPC
    return {
      usdcBalance: new BigNumber('1000'),
      solBalance: new BigNumber('2'),
      availableBalance: new BigNumber('1000'),
      stakedBalance: new BigNumber('0'),
    };
  }

  /**
   * Validate session key payment
   */
  async validateSessionKeyPayment(
    sessionId: string,
    amount: BigNumber,
    currency: string
  ): Promise<ValidationResult> {
    // In production, check session key validity and limits
    return {
      valid: true,
    };
  }

  /**
   * Calculate payment fees
   */
  calculateFees(
    amount: BigNumber,
    useChannel: boolean,
    currency: string
  ): BigNumber {
    if (useChannel) {
      // Channel payments are off-chain, minimal fee
      return new BigNumber('0'); // Or aggregator fee
    } else {
      // On-chain payments require gas
      // Estimate based on network conditions
      const baseFee = new BigNumber('0.000005'); // 5000 lamports
      return baseFee;
    }
  }

  /**
   * Suggest payment method
   */
  suggestPaymentMethod(params: PaymentValidationParams): {
    method: 'channel' | 'onchain' | 'session';
    reason: string;
  } {
    // If amount is small, use channel
    if (params.amount.isLessThan(new BigNumber('100'))) {
      return {
        method: 'channel',
        reason: 'Small payment - use state channel for instant confirmation',
      };
    }

    // If amount is large, use on-chain for security
    if (params.amount.isGreaterThan(new BigNumber('1000'))) {
      return {
        method: 'onchain',
        reason: 'Large payment - use on-chain for finality',
      };
    }

    // Default to channel
    return {
      method: 'channel',
      reason: 'Recommended - instant confirmation with state channel',
    };
  }
}

/**
 * Create payment validator instance
 */
let paymentValidatorInstance: PaymentValidator | null = null;

export function getPaymentValidator(rpcEndpoint?: string): PaymentValidator {
  if (!paymentValidatorInstance) {
    paymentValidatorInstance = new PaymentValidator(rpcEndpoint);
  }
  return paymentValidatorInstance;
}

/**
 * Reset payment validator instance (useful for testing or RPC endpoint changes)
 */
export function resetPaymentValidator(): void {
  paymentValidatorInstance = null;
}

/**
 * Validate amount range
 */
export function validateAmountRange(amount: BigNumber): {
  valid: boolean;
  error?: string;
} {
  const MIN_AMOUNT = new BigNumber('0.000001');
  const MAX_AMOUNT = new BigNumber('1000000000');

  if (amount.isLessThan(MIN_AMOUNT)) {
    return {
      valid: false,
      error: `Amount below minimum (${MIN_AMOUNT.toFixed()})`,
    };
  }

  if (amount.isGreaterThan(MAX_AMOUNT)) {
    return {
      valid: false,
      error: `Amount above maximum (${MAX_AMOUNT.toFixed()})`,
    };
  }

  return { valid: true };
}
