/**
 * Shared constants for Bio-S ecosystem
 * Used across mobile app, merchant portal, and SDKs
 */

import { PublicKey } from '@solana/web3.js';

// Solana Network Configuration
export type SolanaCluster = 'devnet' | 'mainnet' | 'testnet' | 'localnet';

export const SOLANA_CLUSTER: SolanaCluster = 'devnet';
export const SOLANA_RPC_URL = 'https://api.devnet.solana.com'; // Alias for RPC_ENDPOINT
export const RPC_ENDPOINT = 'https://api.devnet.solana.com';
export const WS_ENDPOINT = 'wss://api.devnet.solana.com';

// USDC Configuration
export const USDC_MINT_DEVNET = 'Gh9ZwEmdLJ8DekKTrtvTZuUi69yhA3qR1EoQMmmmQ9rR';
export const USDC_MINT_MAINNET = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const USDC_MINT = USDC_MINT_DEVNET; // Default to devnet
export const USDC_DECIMALS = 6;

// Program IDs
// CRITICAL: These MUST be updated after deploying the smart contracts
// The values below are placeholder IDs that will be replaced with actual deployed program IDs
// After deployment, run `anchor deploy --provider.cluster devnet` and update these values
export const BIOMETRIC_PAY_PROGRAM_ID = new PublicKey('B1oP4y111111111111111111111111111111111111');
export const STATE_CHANNEL_PROGRAM_ID = new PublicKey('B1oSChAnNeL111111111111111111111111111111');

// Octane Relayer Configuration
export const OCTANE_RELAYER_ENDPOINT = 'http://localhost:3000/api/v1/relay';
export const OCTANE_MAX_RETRIES = 3;
export const OCTANE_TIMEOUT_MS = 30000;

// State Channel Configuration
export const CHANNEL_LAMPORTS = 10000000; // 0.01 SOL minimum
export const CHALLENGE_PERIOD_MS = 24 * 60 * 60 * 1000; // 24 hours
export const MAX_CHANNEL_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days auto-settle

// Session Key Configuration
export const SESSION_KEY_VALIDITY_MS = 24 * 60 * 60 * 1000; // 24 hours
export const SESSION_KEY_LIMIT_DEFAULT = 50_000_000; // 50 USDC default limit

// Payment Configuration
export const MIN_PAYMENT_AMOUNT = 1; // 1 smallest unit (0.000001 USDC)
export const MAX_PAYMENT_AMOUNT = 1_000_000_000_000; // 1M USDC

// BLE Configuration
export const BLE_SERVICE_UUID = '0000FFE0-0000-1000-8000-00805F9B34FB';
export const BLE_CHARACTERISTIC_UUID = '0000FFE1-0000-1000-8000-00805F9B34FB';
export const BLE_PACKET_SIZE = 1000; // Max 1KB packet size
export const BLE_TIMEOUT_MS = 5000;

// WebSocket Configuration
export const WS_RECONNECT_DELAY_MS = 2000;
export const WS_PING_INTERVAL_MS = 30000;
export const WS_MAX_RECONNECTS = 10;

// WatermelonDB Configuration
export const DB_NAME = 'BioS_Local';
export const DB_VERSION = 1;

// PDA Seeds
export const CHANNEL_SEED = 'channel';
export const USER_SEED = 'user';
export const MERCHANT_SEED = 'merchant';
export const AGGREGATOR_SEED = 'aggregator';

// Error Types
export enum ErrorCode {
  INVALID_SIGNATURE = 'INVALID_SIGNATURE',
  INSUFFICIENT_BALANCE = 'INSUFFICIENT_BALANCE',
  CHANNEL_EXPIRED = 'CHANNEL_EXPIRED',
  NONCE_MISMATCH = 'NONCE_MISMATCH',
  INVALID_AMOUNT = 'INVALID_AMOUNT',
  TIMEOUT = 'TIMEOUT',
  NETWORK_ERROR = 'NETWORK_ERROR',
  BIOMETRIC_FAILED = 'BIOMETRIC_FAILED',
  WALLET_NOT_FOUND = 'WALLET_NOT_FOUND',
}

// Helper to get USDC mint based on cluster
export function getUSDCMint(): string {
  return USDC_MINT;
}
