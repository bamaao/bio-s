/**
 * Amount Handling Utilities
 *
 * CRITICAL: NEVER use native 'number' type for amounts
 * Always use BigNumber.js for precision
 */

import BigNumber from 'bignumber.js';

// Configure BigNumber for USDC (6 decimals)
BigNumber.set({
  DECIMAL_PLACES: 6,
  ROUNDING_MODE: BigNumber.ROUND_DOWN,
  EXPONENTIAL_AT: [-6, 20],
});

/**
 * Type alias for amount values
 * Always use this instead of number
 */
export type Amount = BigNumber;

/**
 * Create an Amount from a number or string
 */
export function createAmount(value: number | string | BigNumber): Amount {
  return new BigNumber(value);
}

/**
 * Convert USDC amount (human-readable) to smallest units (lamports/smallest unit)
 * USDC has 6 decimals, so 1 USDC = 1,000,000 units
 *
 * @param usdcAmount - Amount in USDC (e.g., "1.5" for 1.5 USDC)
 * @returns Amount in smallest units as BigInt
 */
export function usdcToSmallestUnit(usdcAmount: string | number | BigNumber): bigint {
  const amount = new BigNumber(usdcAmount);
  if (amount.isNegative()) {
    throw new Error('Amount cannot be negative');
  }

  const smallestUnits = amount.times(1_000_000);
  return BigInt(smallestUnits.toFixed(0));
}

/**
 * Convert smallest units to USDC (human-readable)
 *
 * @param smallestUnits - Amount in smallest units
 * @returns Amount in USDC as BigNumber
 */
export function smallestUnitToUSDC(smallestUnits: bigint | number | string): Amount {
  const units = new BigNumber(smallestUnits.toString());
  return units.div(1_000_000);
}

/**
 * Format amount for display (with currency symbol)
 *
 * @param amount - Amount to format
 * @param decimals - Number of decimals to show (default: 2 for UI, 6 for precision)
 * @returns Formatted string (e.g., "$1.50")
 */
export function formatUSDCAmount(amount: Amount | BigNumber, decimals: number = 2): string {
  return `$${amount.toFixed(decimals)}`;
}

/**
 * Format amount in smallest units for display
 *
 * @param smallestUnits - Amount in smallest units
 * @param decimals - Number of decimals to show
 * @returns Formatted string
 */
export function formatSmallestUnits(smallestUnits: bigint | number | string, decimals: number = 2): string {
  const usdcAmount = smallestUnitToUSDC(smallestUnits);
  return formatUSDCAmount(usdcAmount, decimals);
}

/**
 * Add two amounts
 */
export function addAmounts(a: Amount | BigNumber, b: Amount | BigNumber): Amount {
  return a.plus(b);
}

/**
 * Subtract two amounts
 * @throws Error if result is negative
 */
export function subtractAmounts(a: Amount | BigNumber, b: Amount | BigNumber): Amount {
  const result = a.minus(b);
  if (result.isNegative()) {
    throw new Error('Subtraction result is negative');
  }
  return result;
}

/**
 * Compare two amounts
 * @returns -1 if a < b, 0 if a === b, 1 if a > b
 */
export function compareAmounts(a: Amount | BigNumber, b: Amount | BigNumber): number {
  if (a.isLessThan(b)) return -1;
  if (a.isGreaterThan(b)) return 1;
  return 0;
}

/**
 * Check if amount is zero
 */
export function isZero(amount: Amount | BigNumber): boolean {
  return amount.isZero();
}

/**
 * Check if amount is positive
 */
export function isPositive(amount: Amount | BigNumber): boolean {
  return amount.isPositive();
}

/**
 * Calculate percentage of an amount
 */
export function calculatePercentage(amount: Amount | BigNumber, percentage: number): Amount {
  return amount.times(percentage).div(100);
}

/**
 * Calculate fee amount
 */
export function calculateFee(amount: Amount | BigNumber, feePercentage: number): Amount {
  return calculatePercentage(amount, feePercentage);
}

/**
 * Validate amount is within acceptable range
 */
export function validateAmount(amount: Amount | BigNumber): { valid: boolean; error?: string } {
  if (amount.isNegative()) {
    return { valid: false, error: 'Amount cannot be negative' };
  }

  if (amount.isZero()) {
    return { valid: false, error: 'Amount cannot be zero' };
  }

  const maxAmount = new BigNumber('1000000000'); // 1 billion USDC max
  if (amount.isGreaterThan(maxAmount)) {
    return { valid: false, error: 'Amount exceeds maximum allowed' };
  }

  return { valid: true };
}

/**
 * Parse amount from Solana Pay URL or user input
 * Handles various formats: "1.5", "1.5 USDC", "$1.50"
 */
export function parseAmount(input: string): Amount {
  // Remove currency symbols and whitespace
  const cleaned = input.replace(/[$\sUSDC]/gi, '');

  const amount = new BigNumber(cleaned);
  if (!amount.isFinite()) {
    throw new Error(`Invalid amount format: ${input}`);
  }

  return amount;
}

/**
 * Convert amount to string for storage (e.g., in database)
 */
export function serializeAmount(amount: Amount | BigNumber): string {
  return amount.toFixed();
}

/**
 * Deserialize amount from storage
 */
export function deserializeAmount(value: string): Amount {
  return new BigNumber(value);
}

/**
 * Calculate channel balance split
 * Ensures user_balance + aggregator_balance = total_balance
 */
export function calculateChannelBalance(
  totalBalance: Amount | BigNumber,
  userPercentage: number
): { userBalance: Amount; aggregatorBalance: Amount } {
  const userBalance = calculatePercentage(totalBalance, userPercentage);
  const aggregatorBalance = totalBalance.minus(userBalance);

  return { userBalance, aggregatorBalance };
}

/**
 * Validate channel balance invariant
 * CRITICAL: user_balance + aggregator_balance must equal total_balance
 */
export function validateChannelInvariant(
  userBalance: Amount | BigNumber,
  aggregatorBalance: Amount | BigNumber,
  totalBalance: Amount | BigNumber
): boolean {
  const sum = userBalance.plus(aggregatorBalance);
  return sum.isEqualTo(totalBalance);
}
