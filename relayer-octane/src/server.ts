/**
 * Octane Relayer Server
 *
 * Gasless transaction relayer for Solana payments.
 * Modifies feePayer and signs transactions.
 */

import express from 'express';
import cors from 'cors';
import { Transaction, VersionedTransaction, Keypair, Connection } from '@solana/web3.js';

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Configuration
const SOLANA_RPC_URL = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
const RELAYER_PRIVATE_KEY = process.env.RELAYER_PRIVATE_KEY;

if (!RELAYER_PRIVATE_KEY) {
  console.error('RELAYER_PRIVATE_KEY environment variable is required');
  process.exit(1);
}

// Create relayer keypair
const relayerKeypair = Keypair.fromSecretKey(Buffer.from(RELAYER_PRIVATE_KEY, 'base64'));
const connection = new Connection(SOLANA_RPC_URL);

console.log('==========================================');
console.log('  Biø Octane Relayer');
console.log('==========================================');
console.log(`Relayer Address: ${relayerKeypair.publicKey.toBase58()}`);
console.log(`Port: ${PORT}`);
console.log(`Solana RPC: ${SOLANA_RPC_URL}`);
console.log('==========================================\n');

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', relayer: relayerKeypair.publicKey.toBase58() });
});

// Get fees
app.get('/api/v1/fees', (req, res) => {
  res.json({
    lamports: 5000,
    priorityFee: 0,
  });
});

// Relay transaction
app.post('/api/v1/relay', async (req, res) => {
  try {
    const { transaction } = req.body;

    if (!transaction) {
      return res.status(400).json({ error: 'Missing transaction' });
    }

    console.log('[Octane] Relaying transaction...');

    // Deserialize transaction
    let tx: Transaction | VersionedTransaction;
    try {
      const buffer = Buffer.from(transaction, 'base64');
      tx = Transaction.from(buffer);
    } catch (error) {
      return res.status(400).json({ error: 'Invalid transaction' });
    }

    // Set fee payer
    tx.feePayer = relayerKeypair.publicKey;

    // Sign transaction
    tx.sign(relayerKeypair);

    // Send transaction
    const signature = await connection.sendTransaction(tx);

    console.log('[Octane] Transaction relayed:', signature);

    res.json({
      success: true,
      signature,
    });
  } catch (error) {
    console.error('[Octane] Relay error:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
});

// Simulate transaction
app.post('/api/v1/simulate', async (req, res) => {
  try {
    const { transaction } = req.body;

    if (!transaction) {
      return res.status(400).json({ error: 'Missing transaction' });
    }

    const buffer = Buffer.from(transaction, 'base64');
    const tx = Transaction.from(buffer);

    const simulation = await connection.simulateTransaction(tx);

    res.json({
      success: true,
      result: simulation.value,
    });
  } catch (error) {
    console.error('[Octane] Simulation error:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`[Octane] Server listening on port ${PORT}\n`);
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n[Octane] Shutting down gracefully...');
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n[Octane] Shutting down gracefully...');
  process.exit(0);
});
