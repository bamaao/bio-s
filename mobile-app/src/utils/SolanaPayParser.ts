/**
 * Solana Pay URL Parser
 *
 * Parses Solana Pay URLs from QR codes.
 * Format: solana:<recipient>?amount=<amount>&reference=<reference>&...
 */

import { PublicKey } from '@solana/web3.js';
import { BigNumber } from 'bignumber.js';

export interface SolanaPayURL {
  recipient: PublicKey;
  amount?: BigNumber;
  reference?: PublicKey;
  memo?: string;
  label?: string;
  message?: string;
  splToken?: PublicKey; // For token payments (e.g., USDC)
  currency?: string;
  otherParams: Map<string, string>;
}

export interface ParseResult {
  success: boolean;
  data?: SolanaPayURL;
  error?: string;
}

/**
 * Parse Solana Pay URL
 *
 * @param url - Solana Pay URL string
 * @returns Parse result
 */
export function parseSolanaPayURL(url: string): ParseResult {
  try {
    console.log('[SolanaPayParser] Parsing URL:', url);

    // Validate URL format
    if (!url.startsWith('solana:')) {
      return {
        success: false,
        error: 'Invalid Solana Pay URL format',
      };
    }

    // Extract recipient and parameters
    const urlObj = new URL(url);

    // Get recipient (first part after "solana:")
    const recipientStr = urlObj.pathname;
    if (!recipientStr) {
      return {
        success: false,
        error: 'Missing recipient address',
      };
    }

    let recipient: PublicKey;
    try {
      recipient = new PublicKey(recipientStr);
    } catch {
      return {
        success: false,
        error: 'Invalid recipient address',
      };
    }

    // Parse query parameters
    const params = new URLSearchParams(urlObj.search);
    const otherParams = new Map<string, string>();

    // Amount
    let amount: BigNumber | undefined;
    const amountStr = params.get('amount');
    if (amountStr) {
      try {
        amount = new BigNumber(amountStr);
        if (amount.isLessThanOrEqualTo(0)) {
          return {
            success: false,
            error: 'Amount must be positive',
          };
        }
      } catch {
        return {
          success: false,
          error: 'Invalid amount format',
        };
      }
    }

    // Reference
    let reference: PublicKey | undefined;
    const referenceStr = params.get('reference');
    if (referenceStr) {
      try {
        reference = new PublicKey(referenceStr);
      } catch {
        // Invalid reference, but don't fail the entire parse
        console.warn('[SolanaPayParser] Invalid reference address');
      }
    }

    // SPL Token
    let splToken: PublicKey | undefined;
    const splTokenStr = params.get('spl-token');
    if (splTokenStr) {
      try {
        splToken = new PublicKey(splTokenStr);
      } catch {
        console.warn('[SolanaPayParser] Invalid SPL token address');
      }
    }

    // Other parameters
    const memo = params.get('memo') || undefined;
    const label = params.get('label') || undefined;
    const message = params.get('message') || undefined;
    const currency = params.get('currency') || undefined;

    // Collect other params
    for (const [key, value] of params) {
      if (
        !['amount', 'reference', 'spl-token', 'memo', 'label', 'message', 'currency'].includes(
          key
        )
      ) {
        otherParams.set(key, value);
      }
    }

    const result: SolanaPayURL = {
      recipient,
      amount,
      reference,
      memo,
      label,
      message,
      splToken,
      currency,
      otherParams,
    };

    console.log('[SolanaPayParser] Parse successful:', result);

    return {
      success: true,
      data: result,
    };
  } catch (error) {
    console.error('[SolanaPayParser] Parse error:', error);
    return {
      success: false,
      error: `Parse error: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/**
 * Validate Solana Pay URL data
 */
export function validateSolanaPayData(data: SolanaPayURL): {
  valid: boolean;
  error?: string;
} {
  // Validate recipient
  if (!data.recipient) {
    return { valid: false, error: 'Recipient is required' };
  }

  // Validate amount if present
  if (data.amount !== undefined) {
    if (data.amount.isLessThanOrEqualTo(0)) {
      return { valid: false, error: 'Amount must be positive' };
    }

    const maxAmount = new BigNumber('1000000000'); // 1 billion
    if (data.amount.isGreaterThan(maxAmount)) {
      return { valid: false, error: 'Amount exceeds maximum' };
    }
  }

  return { valid: true };
}

/**
 * Build Solana Pay URL
 */
export function buildSolanaPayURL(params: {
  recipient: string | PublicKey;
  amount?: BigNumber | number | string;
  reference?: string | PublicKey;
  memo?: string;
  label?: string;
  splToken?: string | PublicKey;
}): string {
  const recipient =
    params.recipient instanceof PublicKey
      ? params.recipient.toBase58()
      : params.recipient;

  const urlParams = new URLSearchParams();

  if (params.amount !== undefined) {
    const amountStr =
      params.amount instanceof BigNumber
        ? params.amount.toFixed()
        : String(params.amount);
    urlParams.set('amount', amountStr);
  }

  if (params.reference !== undefined) {
    const referenceStr =
      params.reference instanceof PublicKey
        ? params.reference.toBase58()
        : params.reference;
    urlParams.set('reference', referenceStr);
  }

  if (params.memo) {
    urlParams.set('memo', params.memo);
  }

  if (params.label) {
    urlParams.set('label', params.label);
  }

  if (params.splToken !== undefined) {
    const splTokenStr =
      params.splToken instanceof PublicKey
        ? params.splToken.toBase58()
        : params.splToken;
    urlParams.set('spl-token', splTokenStr);
  }

  const queryString = urlParams.toString();
  return `solana:${recipient}${queryString ? `?${queryString}` : ''}`;
}

/**
 * Check if URL is a Solana Pay URL
 */
export function isSolanaPayURL(url: string): boolean {
  return url.startsWith('solana:');
}

/**
 * Extract payment amount from URL (as BigNumber)
 */
export function extractAmount(url: string): BigNumber | null {
  const result = parseSolanaPayURL(url);
  if (result.success && result.data?.amount) {
    return result.data.amount;
  }
  return null;
}

/**
 * Format amount for display
 */
export function formatDisplayAmount(amount: BigNumber, currency = 'USD'): string {
  return `${currency} ${amount.toFixed(2)}`;
}

/**
 * Calculate fee for payment
 */
export function calculatePaymentFee(
  amount: BigNumber,
  feePercentage: number = 0
): BigNumber {
  return amount.times(feePercentage).div(100);
}
