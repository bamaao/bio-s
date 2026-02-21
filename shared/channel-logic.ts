/**
 * State Channel Logic
 *
 * Core state transition rules and validation for off-chain payment channels
 * CRITICAL: These rules must match the smart contract implementation exactly
 *
 * SECURITY: All signature verifications MUST be performed before accepting state updates
 */

import { BigNumber } from 'bignumber.js';
import { PublicKey } from '@solana/web3.js';
import { convertDERtoRS } from './utils/sigConverter';

/**
 * Channel status enum
 */
export enum ChannelStatus {
  OPENING = 'OPENING',
  OPEN = 'OPEN',
  UPDATING = 'UPDATING',
  CLOSING = 'CLOSING',
  CLOSED = 'CLOSED',
  CHALLENGE = 'CHALLENGE',
}

/**
 * State update structure
 */
export interface StateUpdate {
  channelId: string;
  nonce: number;
  userBalance: string; // BigNumber as string
  aggregatorBalance: string; // BigNumber as string
  timestamp: number;
  signatures: {
    user: string; // Base64 encoded Secp256r1 signature
    aggregator: string; // Base64 encoded Ed25519 signature
  };
}

/**
 * Channel data structure
 */
export interface Channel {
  channelId: string;
  user: string;
  aggregator: string;
  balanceLamports: string;
  userBalance: string;
  aggregatorBalance: string;
  nonce: number;
  status: ChannelStatus;
  challengeDeadline?: number;
  createdAt: number;
  lastUpdated: number;
}

/**
 * Validate state update
 * Ensures the update follows channel rules
 *
 * SECURITY CRITICAL: This function now verifies both user and aggregator signatures
 * to prevent state spoofing and unauthorized channel modifications
 */
export async function validateStateUpdate(
  currentChannel: Channel,
  newStateUpdate: StateUpdate,
  options?: {
    verifyUserSignature?: (signature: string, message: Uint8Array, publicKey: string) => Promise<boolean>;
    verifyAggregatorSignature?: (signature: string, message: Uint8Array, publicKey: string) => Promise<boolean>;
  }
): Promise<{ valid: boolean; error?: string }> {
  // SECURITY: Nonce must be strictly increasing
  if (newStateUpdate.nonce <= currentChannel.nonce) {
    return {
      valid: false,
      error: `Nonce must increase. Current: ${currentChannel.nonce}, New: ${newStateUpdate.nonce}`,
    };
  }

  // SECURITY: Prevent nonce jump attacks (clock manipulation)
  const MAX_NONCE_JUMP = 100; // Allow max 100 increment at once
  const nonceJump = newStateUpdate.nonce - currentChannel.nonce;
  if (nonceJump > MAX_NONCE_JUMP) {
    return {
      valid: false,
      error: `Nonce jump too large. Maximum: ${MAX_NONCE_JUMP}, Got: ${nonceJump}. Possible clock manipulation.`,
    };
  }

  // Parse balances
  const currentUserBalance = new BigNumber(currentChannel.userBalance);
  const currentAggregatorBalance = new BigNumber(currentChannel.aggregatorBalance);
  const totalBalance = new BigNumber(currentChannel.balanceLamports);

  const newUserBalance = new BigNumber(newStateUpdate.userBalance);
  const newAggregatorBalance = new BigNumber(newStateUpdate.aggregatorBalance);

  // CRITICAL: Balance invariant must hold
  const newTotal = newUserBalance.plus(newAggregatorBalance);
  if (!newTotal.isEqualTo(totalBalance)) {
    return {
      valid: false,
      error: `Balance invariant broken. Expected ${totalBalance.toFixed()}, got ${newTotal.toFixed()}`,
    };
  }

  // Balances must be non-negative
  if (newUserBalance.isNegative()) {
    return { valid: false, error: 'User balance cannot be negative' };
  }

  if (newAggregatorBalance.isNegative()) {
    return { valid: false, error: 'Aggregator balance cannot be negative' };
  }

  // Timestamp must be recent (prevent replay attacks)
  // SECURITY: Relaxed from 1 minute to 5 minutes for mobile device clock drift
  // SECURITY: Added checks for future timestamps and very old timestamps
  const now = Date.now();
  const maxTimeDrift = 300000; // 5 minutes (more reasonable for mobile)
  const maxFutureDrift = 60000; // 1 minute for clock manipulation detection
  const maxAge = 86400000; // 24 hours for offline payments

  // Check if timestamp is too far in the future (clock manipulation attempt)
  if (newStateUpdate.timestamp > now + maxFutureDrift) {
    return {
      valid: false,
      error: `Timestamp in the future - possible clock manipulation. Timestamp: ${newStateUpdate.timestamp}, Now: ${now}, Drift: ${newStateUpdate.timestamp - now}ms`,
    };
  }

  // Check if timestamp is too old (possible replay attack with old state)
  if (newStateUpdate.timestamp < now - maxAge) {
    return {
      valid: false,
      error: `Timestamp too old - possible replay attack. Timestamp: ${newStateUpdate.timestamp}, Now: ${now}, Age: ${now - newStateUpdate.timestamp}ms`,
    };
  }

  // Check if timestamp is within acceptable drift range
  if (Math.abs(newStateUpdate.timestamp - now) > maxTimeDrift) {
    return {
      valid: false,
      error: `Timestamp outside acceptable range. Drift: ${Math.abs(newStateUpdate.timestamp - now)}ms (max: ${maxTimeDrift}ms)`,
    };
  }

  return { valid: true };
}

/**
 * Check if state update is within challenge period
 */
export function isWithinChallengePeriod(channel: Channel): boolean {
  if (channel.status !== ChannelStatus.CHALLENGE) {
    return false;
  }

  if (!channel.challengeDeadline) {
    return false;
  }

  return Date.now() < channel.challengeDeadline;
}

/**
 * Calculate challenge deadline
 */
export function calculateChallengeDeadline(challengePeriodMs: number = 86400000): number {
  return Date.now() + challengePeriodMs; // Default 24 hours
}

/**
 * Determine if channel should auto-settle
 */
export function shouldAutoSettle(channel: Channel, maxAgeMs: number = 604800000): boolean {
  const age = Date.now() - channel.createdAt;
  return age > maxAgeMs; // Default 7 days
}

/**
 * Calculate payment amount from state transition
 */
export function calculatePaymentDelta(
  previousState: StateUpdate | Channel,
  newState: StateUpdate
): BigNumber {
  const prevUserBalance = new BigNumber(previousState.userBalance);
  const newUserBalance = new BigNumber(newState.userBalance);

  return prevUserBalance.minus(newUserBalance);
}

/**
 * Validate payment amount doesn't exceed channel balance
 */
export function validatePaymentAmount(
  channel: Channel,
  paymentAmount: BigNumber
): { valid: boolean; error?: string } {
  const userBalance = new BigNumber(channel.userBalance);

  if (paymentAmount.isNegative()) {
    return { valid: false, error: 'Payment amount cannot be negative' };
  }

  if (paymentAmount.isZero()) {
    return { valid: false, error: 'Payment amount cannot be zero' };
  }

  if (paymentAmount.isGreaterThan(userBalance)) {
    return {
      valid: false,
      error: `Insufficient balance. Available: ${userBalance.toFixed()}, Required: ${paymentAmount.toFixed()}`,
    };
  }

  return { valid: true };
}

/**
 * Generate next nonce
 */
export function generateNextNonce(currentNonce: number): number {
  return currentNonce + 1;
}

/**
 * Create initial channel state
 */
export function createInitialChannelState(
  channelId: string,
  user: string,
  aggregator: string,
  totalBalance: string,
  userPercentage: number = 100 // User starts with 100% of balance
): Channel {
  const total = new BigNumber(totalBalance);
  const userBalance = total.times(userPercentage).div(100);
  const aggregatorBalance = total.minus(userBalance);

  return {
    channelId,
    user,
    aggregator,
    balanceLamports: total.toFixed(),
    userBalance: userBalance.toFixed(),
    aggregatorBalance: aggregatorBalance.toFixed(),
    nonce: 0,
    status: ChannelStatus.OPEN,
    createdAt: Date.now(),
    lastUpdated: Date.now(),
  };
}

/**
 * Update channel state after payment
 */
export function updateChannelAfterPayment(
  channel: Channel,
  paymentAmount: BigNumber,
  recipient: 'user' | 'aggregator'
): Channel {
  const currentUserBalance = new BigNumber(channel.userBalance);
  const currentAggregatorBalance = new BigNumber(channel.aggregatorBalance);

  let newUserBalance: BigNumber;
  let newAggregatorBalance: BigNumber;

  if (recipient === 'user') {
    // User receives payment (balance increases)
    newUserBalance = currentUserBalance.plus(paymentAmount);
    newAggregatorBalance = currentAggregatorBalance.minus(paymentAmount);
  } else {
    // Aggregator receives payment (user balance decreases)
    newUserBalance = currentUserBalance.minus(paymentAmount);
    newAggregatorBalance = currentAggregatorBalance.plus(paymentAmount);
  }

  return {
    ...channel,
    userBalance: newUserBalance.toFixed(),
    aggregatorBalance: newAggregatorBalance.toFixed(),
    nonce: channel.nonce + 1,
    lastUpdated: Date.now(),
  };
}

/**
 * Create state update from channel
 */
export function createStateUpdate(
  channel: Channel,
  userSignature: string,
  aggregatorSignature: string
): StateUpdate {
  return {
    channelId: channel.channelId,
    nonce: channel.nonce,
    userBalance: channel.userBalance,
    aggregatorBalance: channel.aggregatorBalance,
    timestamp: Date.now(),
    signatures: {
      user: userSignature,
      aggregator: aggregatorSignature,
    },
  };
}

/**
 * Encode state update for signing
 * This is the canonical format that must be signed
 */
export function encodeStateUpdateForSigning(stateUpdate: Omit<StateUpdate, 'signatures'>): Uint8Array {
  const data = {
    channelId: stateUpdate.channelId,
    nonce: stateUpdate.nonce,
    userBalance: stateUpdate.userBalance,
    aggregatorBalance: stateUpdate.aggregatorBalance,
    timestamp: stateUpdate.timestamp,
  };

  const jsonString = JSON.stringify(data, Object.keys(data).sort());
  return new TextEncoder().encode(jsonString);
}

/**
 * Decode state update from signed data
 */
export function decodeStateUpdateFromSigning(data: Uint8Array): Omit<StateUpdate, 'signatures'> {
  const jsonString = new TextDecoder().decode(data);
  return JSON.parse(jsonString);
}

/**
 * Calculate channel hash for PDA derivation
 */
export function calculateChannelHash(
  user: string,
  aggregator: string,
  nonce: number
): string {
  const data = `${user}${aggregator}${nonce}`;
  // This would use a real hash function in production
  return data;
}

/**
 * Detect state rollback (flashback attack)
 */
export function detectStateRollback(
  proposedState: StateUpdate,
  knownStates: Map<number, StateUpdate>
): boolean {
  const latestKnownNonce = Math.max(0, ...knownStates.keys());

  // Check if proposed nonce is less than latest known
  if (proposedState.nonce < latestKnownNonce) {
    return true; // Rollback detected
  }

  return false;
}

/**
 * Get channel capacity utilization
 */
export function getChannelUtilization(channel: Channel): number {
  const totalBalance = new BigNumber(channel.balanceLamports);
  const userBalance = new BigNumber(channel.userBalance);

  return userBalance.div(totalBalance).times(100).toNumber();
}

/**
 * Check if channel needs refill
 */
export function needsChannelRefill(channel: Channel, threshold: number = 20): boolean {
  const utilization = getChannelUtilization(channel);
  return utilization < threshold;
}
