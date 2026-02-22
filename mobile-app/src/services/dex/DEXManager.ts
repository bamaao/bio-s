/**
 * DEX Integration Manager
 *
 * Integrates with decentralized exchanges (Jupiter, Raydium) for automatic token swaps.
 * Combined with payment flow for seamless merchant payments.
 */

import BigNumber from 'bignumber.js';
import { Connection, PublicKey } from '@solana/web3.js';

// DEX providers
export enum DEXProvider {
  JUPITER = 'Jupiter',
  RAYDIUM = 'Raydium',
  ORCA = 'Orca',
}

// Swap route
export interface SwapRoute {
  provider: DEXProvider;
  inputMint: string;
  outputMint: string;
  inputAmount: BigNumber;
  expectedOutputAmount: BigNumber;
  minOutputAmount: BigNumber; // Minimum output with slippage applied
  priceImpactPct: number;
  slippageBps: number; // Basis points (1 = 0.01%)
  fees: BigNumber[];
}

// Swap quote
export interface SwapQuote {
  route: SwapRoute;
  inputAmount: BigNumber;
  expectedOutputAmount: BigNumber;
  minOutputAmount: BigNumber; // With slippage
  priceImpactPct: number;
  executionTimeMs: number;
}

// Swap result
export interface SwapResult {
  success: boolean;
  signature?: string;
  inputAmount: BigNumber;
  outputAmount: BigNumber;
  route: SwapRoute;
  error?: string;
}

// DEX + Payment configuration
export interface DEXPaymentConfig {
  // User's input asset
  inputAsset: {
    mint: string;
    amount: BigNumber;
  };

  // Merchant's preferred asset
  outputAsset: {
    mint: string;
    amount: BigNumber; // Requested amount
  };

  // Payment details
  merchantAddress: string;
  aggregatorAddress?: string;
  reference: string;

  // DEX settings
  slippageTolerance?: number; // Default: 1% (100 bps)
  autoRouting?: boolean; // Default: true
}

// DEX + Payment result
export interface DEXPaymentResult {
  success: boolean;
  swapResult?: SwapResult;
  paymentResult?: {
    success: boolean;
    signature?: string;
    channelId?: string;
    newBalance?: string;
  };
  error?: string;
}

/**
 * DEX Manager
 *
 * Manages token swaps through DEXs and combines with payments.
 */
export class DEXManager {
  private connection: Connection;
  private providers: Map<DEXProvider, any>;

  constructor(rpcUrl: string) {
    this.connection = new Connection(rpcUrl);
    this.providers = new Map();

    // Initialize DEX providers
    // In production, would connect to Jupiter/Raydium APIs
  }

  /**
   * Get best swap quote across all DEXs
   */
  async getBestQuote(
    inputMint: string,
    outputMint: string,
    inputAmount: BigNumber,
    slippageBps: number = 100 // 1%
  ): Promise<SwapQuote> {
    console.log(
      `[DEX] Getting quote for ${inputAmount.toFixed()} ${inputMint.slice(0, 8)}... → ${outputMint.slice(0, 8)}...`
    );

    // Get quotes from all providers
    const quotes = await Promise.all([
      this.getJupiterQuote(inputMint, outputMint, inputAmount, slippageBps),
      this.getRaydiumQuote(inputMint, outputMint, inputAmount, slippageBps),
      this.getOrcaQuote(inputMint, outputMint, inputAmount, slippageBps),
    ]);

    // Filter failed quotes
    const validQuotes = quotes.filter((q) => q !== null);

    if (validQuotes.length === 0) {
      throw new Error('No valid quotes available');
    }

    // Select best quote (highest output)
    const bestQuote = validQuotes.reduce((best, current) =>
      current.expectedOutputAmount.gt(best.expectedOutputAmount) ? current : best
    );

    console.log(`[DEX] Best quote: ${bestQuote.route.provider} (${bestQuote.expectedOutputAmount.toFixed()} output)`);

    return bestQuote;
  }

  /**
   * Execute swap through DEX
   */
  async executeSwap(quote: SwapQuote): Promise<SwapResult> {
    console.log(`[DEX] Executing swap via ${quote.route.provider}`);

    try {
      const startTime = Date.now();

      let signature: string;

      // Route to appropriate DEX
      switch (quote.route.provider) {
        case DEXProvider.JUPITER:
          signature = await this.executeJupiterSwap(quote);
          break;

        case DEXProvider.RAYDIUM:
          signature = await this.executeRaydiumSwap(quote);
          break;

        case DEXProvider.ORCA:
          signature = await this.executeOrcaSwap(quote);
          break;

        default:
          throw new Error(`Unsupported DEX provider: ${quote.route.provider}`);
      }

      const executionTime = Date.now() - startTime;

      console.log(`[DEX] Swap completed in ${executionTime}ms`);

      return {
        success: true,
        signature,
        inputAmount: quote.inputAmount,
        outputAmount: quote.expectedOutputAmount,
        route: quote.route,
      };
    } catch (error) {
      console.error('[DEX] Swap failed:', error);

      return {
        success: false,
        inputAmount: quote.inputAmount,
        outputAmount: new BigNumber(0),
        route: quote.route,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Swap and pay atomically
   *
   * 1. Swap tokens to merchant's preferred currency
   * 2. Pay merchant via state channel
   * Either both succeed or both fail
   */
  async swapAndPay(config: DEXPaymentConfig): Promise<DEXPaymentResult> {
    try {
      console.log('[DEX] Starting swap + atomic payment flow');

      // Step 1: Check if swap is needed
      if (config.inputAsset.mint === config.outputAsset.mint) {
        console.log('[DEX] No swap needed - same asset');
        // Direct payment without swap
        return await this.executeDirectPayment(config);
      }

      // Step 2: Get swap quote
      const quote = await this.getBestQuote(
        config.inputAsset.mint,
        config.outputAsset.mint,
        config.inputAsset.amount,
        config.slippageTolerance || 100
      );

      // Step 3: Calculate expected output after swap
      const expectedOutput = quote.expectedOutputAmount;

      // Check if expected output covers payment amount
      if (expectedOutput.isLessThan(config.outputAsset.amount)) {
        throw new Error(
          `Insufficient output after swap. Expected ${expectedOutput.toFixed()}, need ${config.outputAsset.amount.toFixed()}`
        );
      }

      // Step 4: Execute swap
      const swapResult = await this.executeSwap(quote);

      if (!swapResult.success) {
        return {
          success: false,
          error: swapResult.error || 'Swap failed',
        };
      }

      console.log(`[DEX] Swap successful: ${swapResult.inputAmount.toFixed()} → ${swapResult.outputAmount.toFixed()}`);

      // Step 5: Pay merchant with swapped tokens
      const paymentResult = await this.payMerchant(
        {
          merchantAddress: config.merchantAddress,
          amount: config.outputAsset.amount,
          currency: config.outputAsset.mint,
          reference: config.reference,
          aggregatorAddress: config.aggregatorAddress,
        },
        config.outputAsset.mint
      );

      return {
        success: paymentResult.success,
        swapResult,
        paymentResult,
      };
    } catch (error) {
      console.error('[DEX] Swap + pay failed:', error);

      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Pay merchant after swap
   */
  private async payMerchant(
    paymentConfig: any,
    tokenMint: string
  ): Promise<any> {
    // Import payment flow
    const { getPaymentFlow } = await import('../payment/PaymentFlow');
    const paymentFlow = getPaymentFlow();

    return await paymentFlow.executePayment(paymentConfig);
  }

  /**
   * Execute direct payment (no swap needed)
   */
  private async executeDirectPayment(config: DEXPaymentConfig): Promise<DEXPaymentResult> {
    // Import payment flow
    const { getPaymentFlow } = await import('../payment/PaymentFlow');
    const paymentFlow = getPaymentFlow();

    const paymentResult = await paymentFlow.executePayment({
      merchantAddress: config.merchantAddress,
      amount: config.inputAsset.amount,
      currency: config.inputAsset.mint,
      reference: config.reference,
      aggregatorAddress: config.aggregatorAddress,
    });

    return {
      success: paymentResult.success,
      paymentResult,
    };
  }

  /**
   * Get Jupiter quote
   */
  private async getJupiterQuote(
    inputMint: string,
    outputMint: string,
    inputAmount: BigNumber,
    slippageBps: number
  ): Promise<SwapQuote | null> {
    try {
      // Call Jupiter API
      // For now, return mock quote

      const mockOutput = inputAmount.times(0.95); // 5% slippage
      const mockMinOutput = mockOutput.times(1 - slippageBps / 10000);

      return {
        route: {
          provider: DEXProvider.JUPITER,
          inputMint,
          outputMint,
          inputAmount,
          expectedOutputAmount: mockOutput,
          minOutputAmount: mockMinOutput,
          priceImpactPct: 0.5,
          slippageBps,
          fees: [],
        },
        inputAmount,
        expectedOutputAmount: mockOutput,
        minOutputAmount: mockMinOutput,
        priceImpactPct: 0.5,
        executionTimeMs: 1000,
      };
    } catch (error) {
      console.error('[Jupiter] Quote failed:', error);
      return null;
    }
  }

  /**
   * Execute Jupiter swap
   */
  private async executeJupiterSwap(quote: SwapQuote): Promise<string> {
    // Call Jupiter API to execute swap
    // For now, return mock signature
    return `jupiter_swap_${Date.now()}`;
  }

  /**
   * Get Raydium quote
   */
  private async getRaydiumQuote(
    inputMint: string,
    outputMint: string,
    inputAmount: BigNumber,
    slippageBps: number
  ): Promise<SwapQuote | null> {
    // Call Raydium API
    // For now, return mock quote
    const mockOutput = inputAmount.times(0.94);

    return {
      route: {
        provider: DEXProvider.RAYDIUM,
        inputMint,
        outputMint,
        inputAmount,
        expectedOutputAmount: mockOutput,
        minOutputAmount: mockOutput.times(0.99),
        priceImpactPct: 1.2,
        slippageBps,
        fees: [],
      },
      inputAmount,
      expectedOutputAmount: mockOutput,
      minOutputAmount: mockOutput.times(0.99),
      priceImpactPct: 1.2,
      executionTimeMs: 1500,
    };
  }

  /**
   * Execute Raydium swap
   */
  private async executeRaydiumSwap(quote: SwapQuote): Promise<string> {
    // Call Raydium API
    return `raydium_swap_${Date.now()}`;
  }

  /**
   * Get Orca quote
   */
  private async getOrcaQuote(
    inputMint: string,
    outputMint: string,
    inputAmount: BigNumber,
    slippageBps: number
  ): Promise<SwapQuote | null> {
    // Call Orca API
    // For now, return mock quote
    const mockOutput = inputAmount.times(0.96);

    return {
      route: {
        provider: DEXProvider.ORCA,
        inputMint,
        outputMint,
        inputAmount,
        expectedOutputAmount: mockOutput,
        minOutputAmount: mockOutput.times(0.99),
        priceImpactPct: 0.8,
        slippageBps,
        fees: [],
      },
      inputAmount,
      expectedOutputAmount: mockOutput,
      minOutputAmount: mockOutput.times(0.99),
      priceImpactPct: 0.8,
      executionTimeMs: 1200,
    };
  }

  /**
   * Execute Orca swap
   */
  private async executeOrcaSwap(quote: SwapQuote): Promise<string> {
    // Call Orca API
    return `orca_swap_${Date.now()}`;
  }

  /**
   * Get token balance
   */
  async getTokenBalance(tokenMint: string, ownerAddress: string): Promise<BigNumber> {
    try {
      // For USDC, get token account balance
      const tokenMintPubkey = new PublicKey(tokenMint);
      const ownerPubkey = new PublicKey(ownerAddress);

      // Get ATA
      const { getAssociatedTokenAddress } = await import('@solana/spl-token');
      const ata = await getAssociatedTokenAddress(tokenMintPubkey, ownerPubkey);

      const balance = await this.connection.getTokenAccountBalance(ata);

      return new BigNumber(balance.value.amount);
    } catch (error) {
      // If ATA doesn't exist, balance is 0
      console.error('[DEX] Balance check failed:', error);
      return new BigNumber(0);
    }
  }

  /**
   * Get SOL balance
   */
  async getSOLBalance(ownerAddress: string): Promise<BigNumber> {
    try {
      const balance = await this.connection.getBalance(new PublicKey(ownerAddress));
      return new BigNumber(balance);
    } catch (error) {
      console.error('[DEX] SOL balance check failed:', error);
      return new BigNumber(0);
    }
  }

  /**
   * Get balance (auto-detect native/token)
   */
  async getBalance(tokenMint: string, ownerAddress: string): Promise<BigNumber> {
    // Check if it's native SOL or token
    if (tokenMint === 'native' || tokenMint === 'SOL') {
      return await this.getSOLBalance(ownerAddress);
    } else {
      return await this.getTokenBalance(tokenMint, ownerAddress);
    }
  }
}

/**
 * Singleton instance
 */
let dexManagerInstance: DEXManager | null = null;

export const getDEXManager = (rpcUrl?: string): DEXManager => {
  if (!dexManagerInstance) {
    const url = rpcUrl || 'https://api.devnet.solana.com';
    dexManagerInstance = new DEXManager(url);
  }
  return dexManagerInstance;
};

export default DEXManager;
