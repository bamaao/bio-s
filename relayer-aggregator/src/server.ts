/**
 * Aggregator Server Entry Point
 *
 * Main server for the aggregator (state channel hub).
 * Handles WebSocket connections and channel management.
 */

import { createChannelService } from './ChannelService';
import { Keypair } from '@solana/web3.js';

// Configuration
const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3001;
const WS_PORT = process.env.WS_PORT ? parseInt(process.env.WS_PORT) : 3002;
const SOLANA_RPC_URL = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
const AGGREGATOR_PRIVATE_KEY = process.env.AGGREGATOR_PRIVATE_KEY;

// Validate environment
if (!AGGREGATOR_PRIVATE_KEY) {
  console.error('AGGREGATOR_PRIVATE_KEY environment variable is required');
  process.exit(1);
}

// Create aggregator keypair
const aggregatorKeypair = Keypair.fromSecretKey(
  Buffer.from(AGGREGATOR_PRIVATE_KEY, 'base64')
);

console.log('==========================================');
console.log('  Biø Aggregator Server');
console.log('==========================================');
console.log(`Aggregator Address: ${aggregatorKeypair.publicKey.toBase58()}`);
console.log(`WebSocket Port: ${WS_PORT}`);
console.log(`Solana RPC: ${SOLANA_RPC_URL}`);
console.log('==========================================\n');

// Create channel service
const channelService = createChannelService(
  aggregatorKeypair.secretKey,
  SOLANA_RPC_URL
);

// Start WebSocket server
channelService.startWebSocketServer(WS_PORT);

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n[Aggregator] Shutting down gracefully...');
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n[Aggregator] Shutting down gracefully...');
  process.exit(0);
});

// Keep process alive
console.log('[Aggregator] Server running. Press Ctrl+C to stop.\n');

// Periodic statistics logging
setInterval(() => {
  const stats = channelService.getStatistics();
  console.log('[Aggregator] Statistics:', {
    totalChannels: stats.totalChannels,
    activeChannels: stats.activeChannels,
    totalBalance: stats.totalBalance.toFixed(),
  });
}, 60000); // Every minute

export { channelService };
