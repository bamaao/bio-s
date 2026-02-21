/**
 * Test script for Octane Relayer
 * Tests both TypeScript and Rust implementations
 */

const { Connection, Keypair, Transaction, SystemProgram } = require('@solana/web3.js');

// Configuration
const TS_RELAYER_URL = 'http://localhost:3000';
const RUST_RELAYER_URL = 'http://localhost:3001';
const SOLANA_RPC_URL = 'https://api.devnet.solana.com';

async function testRelayer(relayerUrl, relayerName) {
  console.log(`\n========================================`);
  console.log(`Testing ${relayerName}`);
  console.log(`URL: ${relayerUrl}`);
  console.log(`========================================\n`);

  const connection = new Connection(SOLANA_RPC_URL);

  // 1. Health check
  console.log('1. Health Check...');
  const healthResponse = await fetch(`${relayerUrl}/health`);
  const health = await healthResponse.json();
  console.log('   ✓ Status:', health.status);
  console.log('   ✓ Relayer:', health.relayer);

  // 2. Get fees
  console.log('\n2. Get Fees...');
  const feesResponse = await fetch(`${relayerUrl}/api/v1/fees`);
  const fees = await feesResponse.json();
  console.log('   ✓ Base fee:', fees.lamports, 'lamports');
  console.log('   ✓ Priority fee:', fees.priority_fee, 'lamports');

  // 3. Create and simulate transaction
  console.log('\n3. Simulate Transaction...');
  const fromKeypair = Keypair.generate();
  const toKeypair = Keypair.generate();

  const transaction = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: fromKeypair.publicKey,
      toPubkey: toKeypair.publicKey,
      lamports: 1_000_000,
    })
  );

  // Get recent blockhash
  const { blockhash } = await connection.getLatestBlockhash();
  transaction.recentBlockhash = blockhash;
  transaction.sign(fromKeypair);

  const serializedTx = transaction.serialize().toString('base64');

  const simulateResponse = await fetch(`${relayerUrl}/api/v1/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ transaction: serializedTx }),
  });

  const simulateResult = await simulateResponse.json();
  console.log('   ✓ Simulation success:', simulateResult.success);
  console.log('   ✓ Units consumed:', simulateResult.result?.units_consumed);

  // 4. Note: Actual relay requires funded relayer, skipping in test
  console.log('\n4. Relay Transaction...');
  console.log('   ⏭ Skipped (requires funded relayer)');
  console.log('   To test relay: fund the relayer address and run again');

  console.log(`\n✅ ${relayerName} tests completed!\n`);
}

async function main() {
  console.log('╔════════════════════════════════════════╗');
  console.log('║   Biø Octane Relayer Test Suite     ║');
  console.log('╚════════════════════════════════════════╝');

  try {
    // Test TypeScript version
    await testRelayer(TS_RELAYER_URL, 'TypeScript Relayer');
  } catch (error) {
    console.log(`\n❌ TypeScript Relayer not available (expected if not running)`);
  }

  try {
    // Test Rust version
    await testRelayer(RUST_RELAYER_URL, 'Rust Relayer');
  } catch (error) {
    console.log(`\n❌ Rust Relayer not available (expected if not running)`);
  }

  console.log('\n========================================');
  console.log('Test Summary');
  console.log('========================================');
  console.log('Make sure relayers are running:');
  console.log('  TypeScript: cd relayer-octane && npm start');
  console.log('  Rust:      cd relayer-octane-rust && cargo run');
  console.log('========================================\n');
}

main().catch(console.error);
