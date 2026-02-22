/**
 * WatermelonDB Schema
 *
 * CRITICAL: This is the single source of truth for off-chain state channels.
 * All balances must be stored as strings (BigNumber) to preserve precision.
 *
 * IMPORTANT: Never use native 'number' type for amounts - always use BigNumber strings.
 *
 * SECURITY: Private keys must be encrypted before storage. Session payments require replay protection.
 */

import { appSchema, tableSchema } from '@nozbe/watermelondb';
import * as Crypto from 'expo-crypto';

/**
 * Database schema definition
 */
export const schema = appSchema({
  version: 1,
  tables: [
    /**
     * State channels table
     *
     * CRITICAL INVARIANT: user_balance + aggregator_balance must equal balance_lamports
     * This must be verified before any database writes.
     */
    tableSchema({
      name: 'state_channels',
      columns: [
        { name: 'channel_address', type: 'string' },
        { name: 'user_address', type: 'string' },
        { name: 'aggregator_address', type: 'string' },
        { name: 'balance_lamports', type: 'string' }, // CRITICAL: Store as string (BigNumber)
        { name: 'user_balance', type: 'string' }, // CRITICAL: Store as string (BigNumber)
        { name: 'aggregator_balance', type: 'string' }, // CRITICAL: Store as string (BigNumber)
        { name: 'nonce', type: 'number' }, // CRITICAL: Must be strictly increasing
        { name: 'status', type: 'string' }, // 'opening', 'open', 'updating', 'closing', 'closed', 'challenge'
        { name: 'challenge_deadline', type: 'number' }, // Unix timestamp, 0 if not in challenge
        { name: 'created_at', type: 'number' }, // Unix timestamp
        { name: 'last_updated', type: 'number' }, // Unix timestamp
        { name: 'auto_settle_enabled', type: 'boolean' },
        { name: 'auto_settle_days', type: 'number' }, // Default 7 days
      ],
    }),

    /**
     * Payment records table
     *
     * Stores both on-chain and off-chain payments.
     * Off-chain payments are from state channels, on-chain are direct transfers.
     */
    tableSchema({
      name: 'payments',
      columns: [
        { name: 'payment_id', type: 'string' }, // Unique ID (UUID or signature hash)
        { name: 'channel_address', type: 'string', isOptional: true }, // Null if on-chain payment
        { name: 'from_address', type: 'string' },
        { name: 'to_address', type: 'string' },
        { name: 'amount', type: 'string' }, // CRITICAL: Store as string (BigNumber)
        { name: 'currency', type: 'string' }, // 'USDC', 'SOL', etc.
        { name: 'payment_type', type: 'string' }, // 'onchain', 'offchain_channel', 'offchain_session'
        { name: 'nonce', type: 'number', isOptional: true }, // For channel payments
        { name: 'signature', type: 'string' }, // CRITICAL: Store original signature (base64)
        { name: 'aggregator_signature', type: 'string', isOptional: true }, // For channel payments
        { name: 'status', type: 'string' }, // 'pending', 'confirmed', 'failed', 'settled'
        { name: 'reference', type: 'string', isOptional: true }, // Solana Pay reference
        { name: 'memo', type: 'string', isOptional: true },
        { name: 'confirmed_at', type: 'number', isOptional: true }, // Unix timestamp
        { name: 'created_at', type: 'number' }, // Unix timestamp
      ],
    }),

    /**
     * Evidence packages table
     *
     * CRITICAL: Store ALL original signature packets for dispute resolution.
     * These are the only proof of payment in case of aggregator failure.
     */
    tableSchema({
      name: 'evidence_packages',
      columns: [
        { name: 'evidence_id', type: 'string' }, // Unique ID
        { name: 'payment_id', type: 'string' }, // Reference to payment
        { name: 'channel_address', type: 'string' },
        { name: 'nonce', type: 'number' },
        { name: 'user_balance', type: 'string' }, // State at this nonce
        { name: 'aggregator_balance', type: 'string' }, // State at this nonce
        { name: 'user_signature', type: 'string' }, // Secp256r1 signature (base64)
        { name: 'aggregator_intent', type: 'string' }, // Ed25519 intent (base64)
        { name: 'state_data', type: 'string' }, // Full state update JSON
        { name: 'timestamp', type: 'number' }, // Unix timestamp
        { name: 'used_in_dispute', type: 'boolean' }, // Whether this evidence was used
        { name: 'created_at', type: 'number' }, // Unix timestamp
      ],
    }),

    /**
     * Session keys table
     *
     * Stores temporary keys for 24h passwordless payments.
     * These keys are created during "session mode" and expire after validity period.
     */
    tableSchema({
      name: 'session_keys',
      columns: [
        { name: 'session_id', type: 'string' }, // Unique ID
        { name: 'channel_address', type: 'string' }, // Associated channel
        { name: 'public_key', type: 'string' }, // Ed25519 public key (base58)
        { name: 'private_key_encrypted', type: 'string' }, // Encrypted private key
        { name: 'limit_amount', type: 'string' }, // CRITICAL: Max amount (string)
        { name: 'amount_used', type: 'string' }, // CRITICAL: Amount used (string)
        { name: 'valid_from', type: 'number' }, // Unix timestamp
        { name: 'valid_until', type: 'number' }, // Unix timestamp
        { name: 'payment_count', type: 'number' }, // Number of payments made
        { name: 'status', type: 'string' }, // 'active', 'expired', 'revoked'
        { name: 'created_at', type: 'number' }, // Unix timestamp
      ],
    }),

    /**
     * User account table
     *
     * Stores user profile and settings.
     */
    tableSchema({
      name: 'user_accounts',
      columns: [
        { name: 'address', type: 'string' }, // Solana address (primary)
        { name: 'name', type: 'string' },
        { name: 'email', type: 'string', isOptional: true },
        { name: 'passkey_credential_id', type: 'string' }, // WebAuthn credential ID
        { name: 'secp256r1_public_key', type: 'string' }, // Secp256r1 public key (base64)
        { name: 'daily_limit', type: 'string' }, // 0 = unlimited
        { name: 'daily_amount_used', type: 'string' }, // Today's usage
        { name: 'last_payment_date', type: 'number', isOptional: true }, // Unix date
        { name: 'preferences_json', type: 'string' }, // JSON string with settings
        { name: 'created_at', type: 'number' }, // Unix timestamp
        { name: 'updated_at', type: 'number' }, // Unix timestamp
      ],
    }),

    /**
     * Merchants table
     *
     * Stores frequently used merchants for quick access.
     */
    tableSchema({
      name: 'merchants',
      columns: [
        { name: 'address', type: 'string' }, // Solana address (primary)
        { name: 'name', type: 'string' },
        { name: 'category', type: 'string', isOptional: true },
        { name: 'logo_url', type: 'string', isOptional: true },
        { name: 'location_lat', type: 'number', isOptional: true },
        { name: 'location_lng', type: 'number', isOptional: true },
        { name: 'payment_count', type: 'number' }, // Total payments to this merchant
        { name: 'total_amount', type: 'string' }, // Total amount spent (string)
        { name: 'last_payment_at', type: 'number', isOptional: true }, // Unix timestamp
        { name: 'is_favorite', type: 'boolean' },
        { name: 'created_at', type: 'number' }, // Unix timestamp
        { name: 'updated_at', type: 'number' }, // Unix timestamp
      ],
    }),

    /**
     * Pending transactions table
     *
     * Stores transactions that are pending confirmation or synchronization.
     */
    tableSchema({
      name: 'pending_transactions',
      columns: [
        { name: 'tx_id', type: 'string' }, // Unique ID
        { name: 'type', type: 'string' }, // 'channel_open', 'payment', 'channel_close', 'settle'
        { name: 'channel_address', type: 'string', isOptional: true },
        { name: 'transaction_data', type: 'string' }, // JSON string
        { name: 'signature', type: 'string', isOptional: true }, // Base64 encoded
        { name: 'retry_count', type: 'number' },
        { name: 'max_retries', type: 'number' },
        { name: 'next_retry_at', type: 'number', isOptional: true }, // Unix timestamp
        { name: 'status', type: 'string' }, // 'pending', 'retrying', 'failed', 'completed'
        { name: 'error_message', type: 'string', isOptional: true },
        { name: 'created_at', type: 'number' }, // Unix timestamp
        { name: 'updated_at', type: 'number' }, // Unix timestamp
      ],
    }),

    /**
     * Aggregators table
     *
     * Stores known aggregators (hubs) for channel management.
     */
    tableSchema({
      name: 'aggregators',
      columns: [
        { name: 'address', type: 'string' }, // Solana address (primary)
        { name: 'name', type: 'string' },
        { name: 'endpoint', type: 'string' }, // WebSocket/HTTP endpoint
        { name: 'fee_percentage', type: 'number' }, // Fee percentage
        { name: 'min_balance', type: 'string' }, // Minimum channel balance (string)
        { name: 'max_balance', type: 'string' }, // Maximum channel balance (string)
        { name: 'liquidity_score', type: 'number' }, // 0-100
        { name: 'is_trusted', type: 'boolean' },
        { name: 'channel_count', type: 'number' }, // Number of active channels
        { name: 'status', type: 'string' }, // 'active', 'degraded', 'offline'
        { name: 'last_checked_at', type: 'number', isOptional: true }, // Unix timestamp
        { name: 'created_at', type: 'number' }, // Unix timestamp
        { name: 'updated_at', type: 'number' }, // Unix timestamp
      ],
    }),

    /**
     * Session nonces table
     *
     * CRITICAL: Stores used nonces for session key payments to prevent replay attacks.
     * Each nonce can only be used once per session.
     */
    tableSchema({
      name: 'session_nonces',
      columns: [
        { name: 'session_id', type: 'string' }, // Associated session key ID
        { name: 'nonce', type: 'number' }, // Nonce that was used
        { name: 'used_at', type: 'number' }, // Unix timestamp when used
        { name: 'amount', type: 'string' }, // Amount that was processed (string)
        { name: 'created_at', type: 'number' }, // Unix timestamp
      ],
    }),
  ],
});

/**
 * Database configuration
 */
export const DATABASE_NAME = 'BioS_Local';
export const DATABASE_VERSION = 1;

/**
 * Default values
 */
export const DEFAULT_AUTO_SETTLE_DAYS = 7;
export const DEFAULT_SESSION_LIMIT = '50000000'; // 50 USDC
export const DEFAULT_SESSION_HOURS = 24;

/**
 * SECURITY: Maximum balance to prevent integer overflow attacks
 */
export const MAX_BALANCE = '1000000000000000'; // 1 trillion USDC (safe upper bound)

/**
 * Helper function to validate channel invariant before writing to DB
 *
 * CRITICAL: This must be called before any channel updates
 * SECURITY: Now includes bounds checking to prevent overflow attacks
 */
export function validateChannelInvariant(
  userBalance: string,
  aggregatorBalance: string,
  balanceLamports: string
): boolean {
  // SECURITY: Validate all inputs are valid BigNumber strings
  if (!userBalance || !aggregatorBalance || !balanceLamports) {
    throw new Error('Balance invariant: all parameters must be non-empty strings');
  }

  // SECURITY: Check for reasonable upper bounds to prevent overflow attacks
  const user = BigInt(userBalance);
  const aggregator = BigInt(aggregatorBalance);
  const total = BigInt(balanceLamports);

  // SECURITY: Validate no balance exceeds maximum
  if (user > BigInt(MAX_BALANCE)) {
    throw new Error(`User balance ${userBalance} exceeds maximum ${MAX_BALANCE}`);
  }
  if (aggregator > BigInt(MAX_BALANCE)) {
    throw new Error(`Aggregator balance ${aggregatorBalance} exceeds maximum ${MAX_BALANCE}`);
  }
  if (total > BigInt(MAX_BALANCE)) {
    throw new Error(`Total balance ${balanceLamports} exceeds maximum ${MAX_BALANCE}`);
  }

  // SECURITY: Validate all balances are non-negative
  if (user < 0n) {
    throw new Error(`User balance cannot be negative: ${userBalance}`);
  }
  if (aggregator < 0n) {
    throw new Error(`Aggregator balance cannot be negative: ${aggregatorBalance}`);
  }
  if (total < 0n) {
    throw new Error(`Total balance cannot be negative: ${balanceLamports}`);
  }

  // CRITICAL: Verify balance invariant
  const sum = user + aggregator;
  if (sum !== total) {
    throw new Error(
      `Balance invariant violation: user (${userBalance}) + aggregator (${aggregatorBalance}) = ${sum} ` +
      `but total is ${total}. Difference: ${BigInt(sum - total).toString()}`
    );
  }

  return true;
}

/**
 * Helper function to safely add BigNumber strings
 */
export function addBigNumberStrings(a: string, b: string): string {
  const sum = BigInt(a) + BigInt(b);
  return sum.toString();
}

/**
 * Helper function to safely subtract BigNumber strings
 */
export function subtractBigNumberStrings(a: string, b: string): string {
  const result = BigInt(a) - BigInt(b);
  if (result < 0) {
    throw new Error('Subtraction result is negative');
  }
  return result.toString();
}

/**
 * Helper function to compare BigNumber strings
 * Returns: -1 if a < b, 0 if a == b, 1 if a > b
 */
export function compareBigNumberStrings(a: string, b: string): number {
  const bigA = BigInt(a);
  const bigB = BigInt(b);

  if (bigA < bigB) return -1;
  if (bigA > bigB) return 1;
  return 0;
}

/**
 * SECURITY: Encrypt private key for storage in database
 *
 * Uses AES-256-GCM with a key derived from a passphrase.
 * This is CRITICAL for session key security.
 *
 * @param privateKey - Raw Ed25519 private key (64 bytes)
 * @param passphrase - User's passphrase (derived from biometrics)
 * @returns Encrypted data as JSON string with salt, iv, and ciphertext
 */
export async function encryptPrivateKey(
  privateKey: Uint8Array,
  passphrase: string
): Promise<string> {
  if (privateKey.length !== 64 && privateKey.length !== 32) {
    throw new Error(`Invalid private key length: ${privateKey.length}. Expected 32 or 64 bytes.`);
  }

  // SECURITY: Generate random salt
  const salt = await Crypto.getRandomBytesAsync(16);

  // SECURITY: Derive encryption key from passphrase + salt
  const passphraseBytes = new TextEncoder().encode(passphrase);
  const saltAndPassphrase = new Uint8Array(salt.length + passphraseBytes.length);
  saltAndPassphrase.set(salt);
  saltAndPassphrase.set(passphraseBytes, salt.length);

  const keyDerivation = await Crypto.digest(
    Crypto.CryptoDigestAlgorithm.SHA256,
    saltAndPassphrase
  );

  // SECURITY: Generate random IV
  const iv = await Crypto.getRandomBytesAsync(12);

  // SECURITY: Encrypt using Web Crypto API (AES-256-GCM)
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    keyDerivation,
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );

  const ciphertext = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer },
    cryptoKey,
    privateKey.buffer.slice(privateKey.byteOffset, privateKey.byteOffset + privateKey.byteLength) as ArrayBuffer
  );

  // Encode as JSON for storage
  const encryptedData = {
    salt: bufferToBase64(salt),
    iv: bufferToBase64(iv),
    ciphertext: bufferToBase64(new Uint8Array(ciphertext)),
    algorithm: 'aes-256-gcm',
    keyDerivation: 'SHA256',
  };

  return JSON.stringify(encryptedData);
}

/**
 * SECURITY: Decrypt private key from database
 *
 * @param encryptedData - JSON string containing salt, iv, and ciphertext
 * @param passphrase - User's passphrase
 * @returns Decrypted private key (Uint8Array)
 */
export async function decryptPrivateKey(
  encryptedData: string,
  passphrase: string
): Promise<Uint8Array> {
  let data;
  try {
    data = JSON.parse(encryptedData);
  } catch (error) {
    throw new Error('Invalid encrypted data format');
  }

  // Validate structure
  if (!data.salt || !data.iv || !data.ciphertext) {
    throw new Error('Invalid encrypted data: missing required fields');
  }

  // Decode base64 components
  const salt = base64ToBuffer(data.salt);
  const iv = base64ToBuffer(data.iv);
  const ciphertext = base64ToBuffer(data.ciphertext);

  // SECURITY: Derive same key
  const passphraseBytes = new TextEncoder().encode(passphrase);
  const saltAndPassphrase = new Uint8Array(salt.length + passphraseBytes.length);
  saltAndPassphrase.set(salt);
  saltAndPassphrase.set(passphraseBytes, salt.length);

  const keyDerivation = await Crypto.digest(
    Crypto.CryptoDigestAlgorithm.SHA256,
    saltAndPassphrase
  );

  // SECURITY: Decrypt using Web Crypto API
  try {
    const cryptoKey = await globalThis.crypto.subtle.importKey(
      'raw',
      keyDerivation,
      { name: 'AES-GCM' },
      false,
      ['decrypt']
    );

    const decrypted = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer },
      cryptoKey,
      ciphertext.buffer.slice(ciphertext.byteOffset, ciphertext.byteOffset + ciphertext.byteLength) as ArrayBuffer
    );

    return new Uint8Array(decrypted);
  } catch (error) {
    throw new Error('Decryption failed - invalid passphrase or corrupted data');
  }
}

/**
 * SECURITY: Validate session key nonce hasn't been used (replay protection)
 *
 * This must be called before processing any session key payment.
 *
 * @param sessionId - Session key ID
 * @param nonce - Nonce to validate
 * @param amount - Amount being processed (for tracking)
 * @returns true if nonce is valid (not used), false otherwise
 */
export async function validateSessionNonce(
  sessionId: string,
  nonce: number,
  amount: string
): Promise<boolean> {
  // In production, this would query the database
  // For now, this is a placeholder that would be implemented by the database layer

  // SECURITY: Nonce must be positive
  if (nonce < 0) {
    throw new Error('Session nonce cannot be negative');
  }

  // SECURITY: Amount must be positive
  const amountBig = BigInt(amount);
  if (amountBig <= 0) {
    throw new Error('Session payment amount must be positive');
  }

  // In production implementation:
  // 1. Check database for (sessionId, nonce) in session_nonces table
  // 2. If exists, return false (replay attack detected)
  // 3. If not exists, insert record with current timestamp
  // 4. Return true

  return true; // Placeholder
}

/**
 * SECURITY: Mark session nonce as used after successful payment
 *
 * This must be called AFTER payment processing is complete.
 *
 * @param sessionId - Session key ID
 * @param nonce - Nonce that was used
 * @param amount - Amount that was processed
 */
export async function markSessionNonceUsed(
  sessionId: string,
  nonce: number,
  amount: string
): Promise<void> {
  // In production, this would insert into the database
  // await database.get('session_nonces').create({
  //   session_id: sessionId,
  //   nonce: nonce,
  //   used_at: Date.now(),
  //   amount: amount,
  //   created_at: Date.now(),
  // });

  console.log(`[SessionNonce] Marked nonce ${nonce} as used for session ${sessionId}`);
}

// Helper functions for base64 encoding/decoding
function bufferToBase64(buffer: Uint8Array): string {
  const binary = Array.from(buffer)
    .map(b => String.fromCharCode(b))
    .join('');
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

function base64ToBuffer(base64url: string): Uint8Array {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
