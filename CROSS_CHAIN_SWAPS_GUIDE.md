# Cross-Chain Atomic Transactions - Implementation Guide

## Overview

**Cross-chain atomic swaps** enable trustless exchange of assets across different blockchains using HTLC (Hashed Timelock Contracts).

---

## How It Works

### HTLC Flow

```
Initiator (User)                     Participant (Merchant)
     │                                    │
     │ 1. Lock funds on Solana           │
     │    (with hash H)                   │
     │                                    │
     │                                    │ 2. Lock funds on Ethereum
     │                                    │    (with same hash H)
     │                                    │
     │ 3. Claim funds (reveal secret S)   │
     │                                    │
     │                                    │ 4. Claim funds (using S)
     │                                    │
     ✅ Swap completed                     ✅ Swap completed
```

### Security Guarantees

**Atomicity**: Both chains lock funds with the same hash
- If initiator reveals secret → Both can claim
- If initiator times out → Both can refund
- No trust required between parties

---

## Supported Chains

| Chain | Network | Native Token | Chain ID |
|-------|---------|--------------|----------|
| **Solana** | Devnet/Mainnet | SOL | N/A |
| **Ethereum** | Goerli/Mainnet | ETH | 1 |
| **BSC** | Testnet/Mainnet | BNB | 56 |
| **Polygon** | Mumbai/Mainnet | MATIC | 137 |
| **Arbitrum** | Goerli/Mainnet | ETH | 42161 |
| **Optimism** | Goerli/Mainnet | ETH | 10 |
| **Avalanche** | Fuji/Mainnet | AVAX | 43114 |
| **Fantom** | Testnet/Mainnet | FTM | 250 |

---

## Implementation

### Rust Backend

**File**: `relayer-aggregator-rust/crates/aggregator-core/src/crosschain/mod.rs`

**Key Components**:

```rust
pub struct CrossChainManager {
    active_swaps: Arc<RwLock<HashMap<String, CrossChainSwapRequest>>>,
    swap_secrets: Arc<RwLock<HashMap<String, [u8; 32]>>>,
    rpc_endpoints: HashMap<BlockchainNetwork, String>,
}

pub enum BlockchainNetwork {
    Solana, Ethereum, BSC, Polygon, Arbitrum, Optimism, Avalanche, Fantom,
}

pub struct HTLCParams {
    pub swap_id: String,
    pub secret_hash: [u8; 32],
    pub timeout_sec: u64,
    pub amount: u64,
    pub initiator: String,
    pub participant: String,
}
```

**Key Methods**:

```rust
// Initiator: Start swap
pub async fn initiate_cross_chain_swap(
    &self,
    request: CrossChainSwapRequest,
) -> Result<CrossChainSwapResult, AggregatorError>

// Participant: Join swap
pub async fn participate_in_swap(
    &self,
    swap_id: &str,
    participant_address: &str,
) -> Result<CrossChainSwapResult, AggregatorError>

// Reveal secret and claim
pub async fn claim_dest_funds(
    &self,
    swap_id: &str,
) -> Result<CrossChainSwapResult, AggregatorError>

// Claim with revealed secret
pub async fn claim_source_funds(
    &self,
    swap_id: &str,
    secret: &[u8; 32],
) -> Result<CrossChainSwapResult, AggregatorError>

// Refund after timeout
pub async fn refund_swap(
    &self,
    swap_id: &str,
) -> Result<CrossChainSwapResult, AggregatorError>
```

---

### Mobile App

**File**: `mobile-app/src/services/crosschain/CrossChainSwap.ts`

**Key Methods**:

```typescript
class CrossChainSwapManager {
  // Initiate swap
  async initiateSwap(request: CrossChainSwapRequest): Promise<CrossChainSwapResult>

  // Participate in swap
  async participateInSwap(swapId: string, participantAddress: string): Promise<CrossChainSwapResult>

  // Claim destination funds
  async claimDestFunds(swapId: string): Promise<CrossChainSwapResult>

  // Claim source funds
  async claimSourceFunds(swapId: string, secretHex: string): Promise<CrossChainSwapResult>

  // Refund
  async refundSwap(swapId: string): Promise<CrossChainSwapResult>
}
```

---

## Usage Examples

### Example 1: Simple Cross-Chain Swap

**Scenario**: User wants to swap SOL on Solana for ETH on Ethereum

```typescript
const crossChainManager = getCrossChainManager({
  rpcEndpoints: {
    [BlockchainNetwork.SOLANA]: 'https://api.devnet.solana.com',
    [BlockchainNetwork.ETHEREUM]: 'https://eth-goerli.g.alchemy.com/v2/KEY',
  },
});

// Generate secret and hash
const secret = generateSecret();
const secretHash = hashSecret(secret);

// Initiate swap
const request: CrossChainSwapRequest = {
  swapId: uuidv4(),
  sourceChain: BlockchainNetwork.SOLANA,
  sourceAddress: 'user_solana_address',
  fromAsset: {
    network: BlockchainNetwork.SOLANA,
    tokenMint: 'native', // SOL
    amount: new BigNumber('100000000'), // 0.1 SOL
    decimals: 9,
  },
  toAsset: {
    network: BlockchainNetwork.ETHEREUM,
    tokenMint: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48c', // USDC
    amount: new BigNumber('150000000'), // ~150 USDC (estimated)
    decimals: 6,
  },
  secretHash: secretHash,
  sourceTimeoutSec: 3600, // 1 hour
  destTimeoutSec: 7200, // 2 hours
  timestamp: Date.now(),
};

const result = await crossChainManager.initiateSwap(request);

console.log('Swap initiated:', result.sourceTxSignature);
```

### Example 2: Participate in Swap

```typescript
// Merchant sees swap initiated
const result = await crossChainManager.participateInSwap(
  'swap_abc123',
  'merchant_ethereum_address'
);

if (result.success) {
  console.log('Locked funds on Ethereum:', result.destTxSignature);

  // Wait for initiator to claim (reveals secret)
  // Then claim on source chain
}
```

---

## Timeout & Refund

### Timeout Protection

```typescript
// Initiator can refund after timeout expires
try {
  await crossChainManager.refundSwap('swap_abc123');
  console.log('Funds refunded after timeout');
} catch (error) {
  console.error('Refund failed:', error);
}
```

### Timeout Rules

- **Source chain timeout**: 1-24 hours (configurable)
- **Destination chain timeout**: 1-24 hours
- **After timeout**: Original owner can refund
- **Before timeout**: Funds locked in HTLC

---

## Security Considerations

### 1. Secret Protection

```typescript
// Secret is kept private until claim
const secret = generateSecret(); // 32 random bytes
const secretHash = hashSecret(secret); // SHA-256 hash

// Only reveal secret when claiming
await claimDestFunds(swapId); // Reveals secret on-chain
```

### 2. Hash Verification

```typescript
// Both parties verify hash before locking
const expectedHash = hashSecret(secret);
if (htlc.secretHash !== expectedHash) {
  throw new Error('Hash mismatch! Possible scam attempt.');
}
```

### 3. Timeout Selection

```typescript
// Choose timeout based on:
// - Network congestion
// - Confirmation time
// - Risk tolerance

const sourceTimeout = 3600; // 1 hour for fast chain (Solana)
const destTimeout = 7200;  // 2 hours for slow chain (Ethereum)
```

---

## Best Practices

### ✅ DO

- **Use reasonable timeouts**: 1-24 hours
- **Verify hashes**: Always check secret_hash matches
- **Monitor swaps**: Track active swaps
- **Test on testnet**: Before mainnet
- **Keep backups**: Save swap IDs and secrets

### ❌ DON'T

- **Use too short timeouts**: <1 hour (risk of race conditions)
- **Share secret early**: Only reveal when claiming
- **Ignore testnet**: Always test first
- **Reuse secrets**: Generate new secret for each swap
- **Skip validation**: Always verify all parameters

---

## Limitations

| Limitation | Value | Notes |
|------------|-------|-------|
| Max timeout | 24 hours | Security consideration |
| Min timeout | 1 hour | Prevent front-running |
| Concurrent swaps | Unlimited | Per user |
| Swap volume | No limit | Per liquidity available |

---

## Comparison: Cross-Chain vs CEX

| Aspect | Cross-Chain Atomic | Centralized Exchange |
|--------|-------------------|---------------------|
| **Trust** | ✅ Trustless | ❌ Trust exchange |
| **Custody** | ✅ Self-custody | ❌ Exchange holds funds |
| **Speed** | ⏱ Minutes-hours | ⚡ Seconds |
| **Fees** | 💰 Network fees | 💰💰 Exchange fees |
| **Privacy** | ✅ Pseudo-anonymous | ❌ KYC required |
| **Complexity** | 🔧 High | 🟡 Low |

---

## Testing

### Test Case 1: Successful Swap

```typescript
it('should complete cross-chain swap', async () => {
  // 1. Initiate on Solana
  const result1 = await crossChainManager.initiateSwap(request);
  expect(result1.status).toBe(SwapStatus.SOURCE_LOCKED);

  // 2. Participate on Ethereum
  const result2 = await crossChainManager.participateInSwap(swapId, participant);
  expect(result2.status).toBe(SwapStatus.DEST_LOCKED);

  // 3. Claim on Ethereum (reveals secret)
  const result3 = await crossChainManager.claimDestFunds(swapId);
  expect(result3.status).toBe(SwapStatus.SECRET_REVEALED);

  // 4. Claim on Solana (using secret)
  const result4 = await crossChainManager.claimSourceFunds(swapId, secret);
  expect(result4.status).toBe(SwapStatus.COMPLETED);
});
```

### Test Case 2: Timeout & Refund

```typescript
it('should refund after timeout', async () => {
  // 1. Initiate swap
  await crossChainManager.initiateSwap(request);

  // 2. Wait for timeout (in test, simulate)
  await advanceTime(3600); // 1 hour

  // 3. Refund
  const result = await crossChainManager.refundSwap(swapId);
  expect(result.status).toBe(SwapStatus.REFUNDED);

  // 4. Verify no funds lost
  const balance = await getBalance(userAddress);
  expect(balance).toEqual(originalBalance);
});
```

---

## RPC Endpoints

### Configuration

```typescript
const config: SwapConfig = {
  rpcEndpoints: {
    [BlockchainNetwork.SOLANA]: 'https://api.devnet.solana.com',
    [BlockchainNetwork.ETHEREUM]: 'https://eth-goerli.g.alchemy.com/v2/YOUR_KEY',
    [BlockchainNetwork.BSC]: 'https://data-seed-prebsc-1-s1.binance.org:8545',
    [BlockchainNetwork.POLYGON]: 'https://rpc-mumbai.maticvigil.com',
  },
  minTimeout: 3600,  // 1 hour
  maxTimeout: 86400, // 24 hours
  requiredConfirmations: 3,
};
```

---

## Troubleshooting

### Issue: "Timeout not expired"

**Cause**: Trying to refund before timeout expires

**Solution**:
```typescript
const now = Date.now() / 1000;
const timeout = swap.timestamp / 1000 + swap.sourceTimeoutSec;

console.log('Current time:', new Date(now * 1000));
console.log('Timeout expires:', new Date(timeout * 1000));
console.log('Seconds remaining:', timeout - now);
```

### Issue: "Hash mismatch"

**Cause**: Secret doesn't match hash

**Solution**:
```typescript
// Verify secret before claiming
const testHash = hashSecret(secret);
if (testHash !== swap.secretHash) {
  throw new Error('Secret does not match hash!');
}
```

### Issue: "Insufficient funds"

**Cause**: Trying to swap more than balance

**Solution**:
```typescript
const balance = await getBalance(userAddress, asset.network);
if (balance.isLessThan(asset.amount)) {
  throw new Error(`Insufficient balance: need ${asset.amount}, have ${balance}`);
}
```

---

## Integration with State Channels

Cross-chain swaps can be combined with state channel payments:

```typescript
// Step 1: Cross-chain swap to get merchant's preferred currency
const swapResult = await crossChainManager.initiateSwap({
  fromAsset: {
    network: BlockchainNetwork.SOLANA,
    tokenMint: 'native',
    amount: new BigNumber('100000000'), // 0.1 SOL
  },
  toAsset: {
    network: BlockchainNetwork.SOLANA,
    tokenMint: USDC_MINT,
    amount: new BigNumber('15000000'), // 15 USDC (estimated)
  },
  // ...
});

// Step 2: Pay merchant with swapped tokens via state channel
const paymentResult = await paymentFlow.executePayment({
  merchantAddress: merchantAddress,
  amount: swapResult.receivedAmount,
  currency: 'USDC',
  aggregatorAddress: aggregatorAddress,
});
```

---

## Summary

Cross-chain atomic swaps provide **trustless** exchange across blockchains:

✅ **No custody risk** - Always in control of funds
✅ **No counterparty risk** - HTLC guarantees atomicity
✅ **Trustless** - No need for centralized exchange
✅ **Non-custodial** - Funds always in your control

**Trade-offs**:
- Slower than CEX (minutes vs seconds)
- Higher complexity
- Network fees on both chains
- Requires understanding of HTLC

---

**Version**: 1.0.0
**Status**: ✅ Implemented
**Date**: 2026-02-18
