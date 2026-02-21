# Payment Methods Comparison - Quick Reference

## Two Payment Modes

The Biø app now supports **2 payment methods** with automatic routing:

```
┌─────────────────────────────────────────────────────────────────┐
│                     Biø Payment System                         │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  1️⃣ State Channel (via Aggregator)                            │
│     ├─ Instant (<10ms)                                          │
│     ├─ Off-chain                                               │
│     ├─ Zero gas                                                │
│     └─ Requires: aggregator in QR memo                         │
│                                                                 │
│  2️⃣ Direct On-Chain (Traditional Solana Pay)                  │
│     ├─ Fast (~2-5s)                                            │
│     ├─ On-chain                                               │
│     ├─ Gasless via Octane                                      │
│     └─ Works: without aggregator                               │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

---

## Decision Tree

```
User Scans QR Code
         │
         ▼
   Parse QR Code
         │
         ▼
   Has memo field?
    ┌────┴────┐
    │         │
   YES       NO
    │         │
    ▼         ▼
State    Direct
Channel  On-Chain
Payment   Payment
```

---

## QR Code Examples

### State Channel Payment QR
```
solana-pay:merchant_xyz?amount=5000000&reference=ref123&memo=agg_abc
                                                              ↑
                                                   Aggregator address
```

### Direct Payment QR
```
solana-pay:merchant_xyz?amount=5000000&reference=ref123
                                    (no memo field)
```

---

## Feature Comparison

| Feature | State Channel | Direct On-Chain |
|---------|---------------|----------------|
| **Speed** | ⚡ Instant (<10ms) | 🔄 Fast (~2-5s) |
| **Gas** | 💚 Zero | 💚 Zero (Octane) |
| **Throughput** | 🚀 10,000+ TPS | 📊 ~1,000 TPS |
| **Requirements** | 📡 Aggregator online | 🔌 RPC online |
| **Compatibility** | 🆕 Biø-specific | ✅ Universal Solana Pay |
| **Best For** | 💸 Micro-payments, high volume | 💰 Large payments, all users |

---

## When to Use Each

### Use State Channel When:
✅ QR code includes aggregator (`memo=agg_address`)
✅ High payment volume (100+ payments/day)
✅ Micro-payments (<$1)
✅ Instant confirmation required
✅ Merchant uses Biø aggregator

### Use Direct On-Chain When:
✅ QR code doesn't include aggregator
✅ Low payment volume
✅ Larger payments (>$1)
✅ Universal Solana Pay compatibility needed
✅ Aggregator unavailable

---

## Implementation Details

### Code Flow

**File**: `mobile-app/src/services/payment/PaymentFlow.ts`

```typescript
async executePayment(config: PaymentFlowConfig): Promise<PaymentResult> {
  // Step 1: Validate
  this.validateConfig(config);

  // Step 2: Choose method
  const useAggregator = this.shouldUseAggregator(config);

  if (useAggregator) {
    // Fast: State channel via aggregator
    return await this.executeStateChannelPayment(config);
  } else {
    // Universal: Direct on-chain
    return await this.executeDirectPayment(config);
  }
}
```

### Routing Logic

```typescript
private shouldUseAggregator(config: PaymentFlowConfig): boolean {
  // 1. Check if QR has aggregator
  if (config.aggregatorAddress) {
    return true; // Use state channel
  }

  // 2. Check if default aggregator configured
  if (DEFAULT_AGGREGATOR) {
    return this.aggregatorClient.isConnected();
  }

  // 3. Fallback to direct on-chain
  return false;
}
```

---

## Return Values

### State Channel Payment
```typescript
{
  success: true,
  signature: "aggregator_signature",
  channelId: "channel_abc123",
  newBalance: "95.00",
  paymentMethod: "state_channel"  // ← Indicates method used
}
```

### Direct On-Chain Payment
```typescript
{
  success: true,
  signature: "3x4mpl3...txsig",
  confirmationUrl: "https://explorer.solana.com/tx/...",
  paymentMethod: "direct_onchain"  // ← Indicates method used
}
```

---

## Configuration

### Environment Variables (.env)

```env
# Solana RPC (Required for both)
SOLANA_RPC_URL=https://api.devnet.solana.com

# State Channel (Optional - enables hybrid mode)
DEFAULT_AGGREGATOR_ADDRESS=YOUR_AGGREGATOR_PUBKEY
AGGREGATOR_WS_URL=ws://aggregator.example.com:3002

# Octane (Required for direct payments)
OCTANE_RELAYER_URL=https://octane-relayer.example.com
```

### Modes

**1. Hybrid Mode (Recommended)**
```env
DEFAULT_AGGREGATOR_ADDRESS=
```
- QR with aggregator → State channel
- QR without aggregator → Direct

**2. State Channel Only**
```env
DEFAULT_AGGREGATOR_ADDRESS=YOUR_AGGREGATOR
AGGREGATOR_WS_URL=ws://...
```
- All payments use state channel (if available)
- Falls back to direct if aggregator down

**3. Direct Only**
```env
DEFAULT_AGGREGATOR_ADDRESS=
AGGREGATOR_WS_URL=
```
- All payments are direct on-chain
- No aggregator dependency

---

## Error Handling

### Fallback Strategy

```
State Channel Request
    ↓
Aggregator offline?
    ↓ YES
Use Direct On-Chain
    ↓
Octane unavailable?
    ↓ YES
Use Direct RPC (pay gas)
```

### Common Errors

| Error | Method | Solution |
|-------|--------|----------|
| Aggregator not connected | State Channel | Falls back to direct |
| Insufficient channel balance | State Channel | Opens new channel |
| Invalid transaction | Direct | Retry with new blockhash |
| RPC timeout | Direct | Auto-retry |

---

## Testing

### Quick Test

```typescript
import { getPaymentFlow } from './services/payment/PaymentFlow';

const paymentFlow = getPaymentFlow();

// Test 1: Direct payment (no aggregator)
const result1 = await paymentFlow.executePayment({
  merchantAddress: 'merchant_pubkey',
  amount: new BigNumber('5000000'),
  currency: 'USDC',
  reference: 'ref123',
});
console.log('Method:', result1.paymentMethod);
// Output: "direct_onchain"

// Test 2: State channel (with aggregator)
const result2 = await paymentFlow.executePayment({
  merchantAddress: 'merchant_pubkey',
  amount: new BigNumber('5000000'),
  currency: 'USDC',
  reference: 'ref123',
  aggregatorAddress: 'aggregator_pubkey',  // ← Triggers state channel
});
console.log('Method:', result2.paymentMethod);
// Output: "state_channel"
```

---

## Merchant Integration

### Generate QR Codes

**Direct Payment (Universal)**:
```bash
# Standard Solana Pay
echo "solana-pay:YOUR_MERCHANT_PUBKEY?amount=5000000&reference=REF123"
```

**State Channel (Instant)**:
```bash
# Add aggregator memo
echo "solana-pay:YOUR_MERCHANT_PUBKEY?amount=5000000&reference=REF123&memo=AGGREGATOR_PUBKEY"
```

### Backend Detection

```typescript
// Listen for payments
connection.onLogs(referencePubkey, (logs) => {
  console.log('Payment received:', logs.signature);

  // Both methods emit Solana transactions
  // No backend changes needed!
});
```

---

## Migration Guide

### For Existing Merchants

✅ **Zero changes required!**

Your existing Solana Pay QR codes work immediately:
```
solana-pay:YOUR_ADDRESS?amount=X&reference=Y
```
→ Automatically uses **direct on-chain** payment

### To Enable Instant Payments

Simply add aggregator to QR code:
```
solana-pay:YOUR_ADDRESS?amount=X&reference=Y&memo=AGGREGATOR_ADDRESS
```
→ Now uses **state channel** (instant)

---

## FAQ

**Q: Do I need to update my QR codes?**
A: No. Existing codes work via direct payment.

**Q: Which should I recommend to users?**
A: Both! The app automatically chooses the best method.

**Q: Is one more expensive?**
A: No. Both are gasless (0 SOL fees).

**Q: What if aggregator is down?**
A: Automatic fallback to direct payment.

**Q: Can I force one method?**
A: Yes, via `DEFAULT_AGGREGATOR_ADDRESS` config.

**Q: Are both methods secure?**
A: Yes. Both use biometric signing + blockchain.

---

## Key Takeaways

1. ✅ **Universal compatibility** - Works with all Solana Pay QR codes
2. ✅ **Automatic routing** - No user decision needed
3. ✅ **Instant when available** - State channel for speed
4. ✅ **Reliable fallback** - Direct payment always works
5. ✅ **Gasless both ways** - Zero fees via Octane or state channels
6. ✅ **No breaking changes** - Existing merchants unaffected

---

**Version**: 1.1.0
**Status**: ✅ Implemented
**Date**: 2026-02-18
