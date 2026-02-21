# Atomic Transactions - Quick Reference

## What are Atomic Transactions?

**Atomic = All-or-Nothing**

Multiple operations in state channels execute **as a single unit**. Either all succeed, or all fail.

---

## Common Scenarios

### Scenario 1: Batch Payment 📦

**Use Case**: Pay multiple merchants in one transaction

**Example**: Split $100 across 3 merchants
```
├─ Merchant A: $40 ✅
├─ Merchant B: $35 ✅
└─ Merchant C: $25 ✅

All succeed → $100 deducted
Any fails → $0 deducted (rollback)
```

**Code**:
```typescript
const payments = [
  { merchant: 'A', amount: 40 },
  { merchant: 'B', amount: 35 },
  { merchant: 'C', amount: 25 },
];

await atomicManager.createBatchPayment(payments, channelId);
```

---

### Scenario 2: Payment + Close 🔒

**Use Case**: Final payment and channel closure

**Operations**:
```
├─ Step 1: Update state (deduct final payment)
└─ Step 2: Close channel

Both succeed → Payment + Closure
Either fails → Nothing happens
```

**Code**:
```typescript
await atomicManager.createPaymentWithClose(
  new BigNumber('10000000'), // 10 USDC
  channelId,
  userSignature
);
```

---

### Scenario 3: Hub-and-Spoke Multi-Payment 🔄

**Use Case**: User pays 2 merchants through aggregator

**Operations**:
```
├─ User → Aggregator: Deduct $100
├─ Aggregator → Merchant A: Record $60 debt
└─ Aggregator → Merchant B: Record $40 debt

All succeed → Balanced accounting
Any fails → Rollback all (no imbalance)
```

**Code**:
```typescript
const payments = [
  { merchant: 'A', amount: 60, merchantBalance: 60 },
  { merchant: 'B', amount: 40, merchantBalance: 40 },
];

await atomicManager.createBatchPayment(payments, channelId);
```

---

## Key Benefits

### 1. Consistency ✅

**Without Atomic**:
```
Pay 3 merchants:
  ├─ A: ✅ Paid
  ├─ B: ❌ Error
  └─ C: ⏸️ Not executed

Result: A got paid, B and C didn't → Inconsistent
```

**With Atomic**:
```
Pay 3 merchants:
  ├─ A: ✅ Paid
  ├─ B: ❌ Error
  └─ C: ⏸️ Not executed

Result: All rolled back → A, B, C unpaid (consistent)
```

### 2. Safety ✅

- **No partial states**
- **Automatic rollback**
- **User can retry**

### 3. Simplicity ✅

```typescript
// One API call for complex operations
await atomicManager.createBatchPayment(payments, channelId);

// No manual rollback logic
// No state management
// No partial payment handling
```

---

## Performance

| Operations | Overhead | Total Time |
|------------|----------|------------|
| 1 | ~5ms | ~15ms |
| 3 | ~10ms | ~40ms |
| 5 | ~15ms | ~65ms |
| 10 | ~25ms | ~125ms |

**Overhead**: Simulation + Rollback tracking

---

## Limits

| Limit | Value |
|-------|-------|
| Max operations | 10 |
| Max timeout | 60 seconds |
| Max retry attempts | 3 |

---

## Error Examples

### Example 1: Insufficient Balance

```typescript
const payments = [
  { merchant: 'A', amount: 60 },
  { merchant: 'B', amount: 60 }, // Total 120 > 100 balance
];

const result = await atomicManager.createBatchPayment(payments, channelId);

// Result:
{
  success: false,
  error: "Insufficient balance: required 120, available 100",
  executed_operations: []  // No operations executed
}

// Channel unchanged - user can retry with smaller amount
```

### Example 2: Invalid Merchant

```typescript
const payments = [
  { merchant: 'A', amount: 40 },
  { merchant: 'INVALID', amount: 30 }, // Invalid pubkey
  { merchant: 'C', amount: 30 },
];

const result = await atomicManager.createBatchPayment(payments, channelId);

// Result:
{
  success: false,
  error: "Invalid merchant address",
  executed_operations: []  // All rolled back
}
```

### Example 3: Network Timeout

```typescript
// If aggregator doesn't respond within timeout:
{
  success: false,
  error: "Transaction timeout after 30s",
  executed_operations: []
}

// Channel state unchanged - safe to retry
```

---

## Code Patterns

### Pattern 1: Batch Payment

```typescript
// Define payments
const payments = merchants.map(m => ({
  merchantAddress: m.address,
  amount: m.amount,
  reference: generateReference(),
}));

// Execute atomically
const result = await atomicManager.createBatchPayment(
  payments,
  userChannelId
);

if (result.success) {
  console.log(`Paid ${payments.length} merchants atomically`);
} else {
  console.error('Batch failed, no merchants charged:', result.error);
}
```

### Pattern 2: Final Payment + Close

```typescript
// User wants to close channel after final purchase
const result = await atomicManager.createPaymentWithClose(
  cartTotal,
  channelId,
  biometricSignature
);

if (result.success) {
  console.log('Payment complete, channel closed');
  // Channel settlement will begin
} else {
  console.log('Channel remains open, payment not processed');
}
```

### Pattern 3: Retry Logic

```typescript
async function executeWithRetry(payments, maxRetries = 3) {
  for (let i = 0; i < maxRetries; i++) {
    const result = await atomicManager.createBatchPayment(
      payments,
      channelId
    );

    if (result.success) {
      return result;
    }

    // Log error and retry
    console.warn(`Attempt ${i + 1} failed:`, result.error);

    if (i === maxRetries - 1) {
      throw new Error(`Failed after ${maxRetries} attempts`);
    }
  }
}
```

---

## Decision Tree

```
Need to execute multiple operations?
    ↓
  YES
    ↓
Must they succeed together?
    ↓
  YES
    ↓
Use Atomic Transaction
    ↓
  ├─ Simulate (validate all)
    ├─ Execute (if simulation OK)
    └─ Rollback (if any fail)
```

---

## Comparison

| Aspect | Atomic | Non-Atomic |
|--------|--------|-----------|
| **Consistency** | ✅ Strong | ⚠️ Weak |
| **Overhead** | ~10ms | 0ms |
| **Complexity** | Higher | Lower |
| **Use when** | Multi-op payments | Single payments |
| **Rollback** | Auto | Manual |
| **Example** | Pay 3 merchants | Pay 1 merchant |

---

## Best Practices

### ✅ DO

- Use for **batch payments** (2+ merchants)
- Use for **payment + channel close**
- Use for **complex multi-step operations**
- **Validate input** before creating transaction
- **Handle errors** gracefully

### ❌ DON'T

- Use for **single payments** (unnecessary overhead)
- Exceed **10 operations** per transaction
- Set **timeout > 60s**
- **Ignore errors** (check success flag)

---

## Quick Checklist

Before using atomic transactions:

- [ ] Are there 2+ operations?
- [ ] Must they succeed together?
- [ ] Is overhead acceptable (~10ms)?
- [ ] Are inputs validated?
- [ ] Is error handling in place?
- [ ] Is retry logic needed?

---

## API Reference

### createBatchPayment

```typescript
async createBatchPayment(
  payments: BatchPaymentItem[],
  channelId: string
): Promise<AtomicTransactionResult>
```

**Parameters**:
- `payments`: Array of payment items
- `channelId`: User's channel ID

**Returns**:
- `success`: True if all payments succeeded
- `executed_operations`: List of executed ops
- `error`: Error message if failed

---

### createPaymentWithClose

```typescript
async createPaymentWithClose(
  paymentAmount: BigNumber,
  channelId: string,
  userSignature: string
): Promise<AtomicTransactionResult>
```

**Use**: Final payment + channel closure

---

### executeAtomicTransaction

```typescript
async executeAtomicTransaction(
  request: AtomicTransactionRequest
): Promise<AtomicTransactionResult>
```

**Use**: Custom atomic operations

---

## Testing

### Test Case 1: Success

```typescript
it('should execute batch payment', async () => {
  const payments = [
    { merchant: 'A', amount: 30 },
    { merchant: 'B', amount: 30 },
    { merchant: 'C', amount: 40 },
  ];

  const result = await atomicManager.createBatchPayment(payments, 'ch1');

  expect(result.success).toBe(true);
  expect(result.executed_operations).toHaveLength(3);
});
```

### Test Case 2: Rollback

```typescript
it('should rollback on failure', async () => {
  const payments = [
    { merchant: 'A', amount: 60 },
    { merchant: 'B', amount: 60 }, // Exceeds balance
  ];

  const result = await atomicManager.createBatchPayment(payments, 'ch1');

  expect(result.success).toBe(false);
  expect(result.executed_operations).toHaveLength(0);

  // Verify channel unchanged
  const channel = await getChannel('ch1');
  expect(channel.nonce).toBe(0);
});
```

---

## Troubleshooting

### Issue: "Insufficient balance"

**Cause**: Total payment amount > channel balance

**Solution**:
```typescript
// Check balance first
const balance = await getChannelBalance(channelId);
const total = payments.reduce((sum, p) => sum + p.amount, 0);

if (total > balance) {
  throw new Error(`Insufficient: need ${total}, have ${balance}`);
}
```

### Issue: "Transaction timeout"

**Cause**: Aggregator didn't respond within timeout

**Solution**:
```typescript
// Increase timeout if needed
const request = {
  ...,
  timeout_sec: 60, // Max 60 seconds
};
```

### Issue: "Rollback failed"

**Cause**: Critical error during rollback

**Solution**:
- Contact support
- Manually verify channel state
- May need channel closure

---

## Real-World Example

### E-Commerce Checkout

```typescript
// User checkout with cart items
const cartItems = [
  { product: 'Shirt', merchant: 'Store A', price: 25 },
  { product: 'Pants', merchant: 'Store B', price: 40 },
  { product: 'Hat', merchant: 'Store C', price: 35 },
];

// Group by merchant
const merchantPayments = groupByMerchant(cartItems);

// Create batch payment
const payments = merchantPayments.map(m => ({
  merchantAddress: m.merchant,
  amount: m.total,
  reference: m.orderId,
}));

// Execute atomically
const result = await atomicManager.createBatchPayment(
  payments,
  userChannelId
);

if (result.success) {
  showConfirmation('All merchants paid successfully!');
  shipItems(cartItems);
} else {
  showError('Payment failed. Please try again.');
  // User can retry - no merchants charged
}
```

---

## Summary

**Atomic Transactions = Safety + Simplicity**

✅ Strong consistency guarantees
✅ Automatic rollback
✅ Simple API
✅ No manual state management

**Trade-off**: Slight performance overhead (~10ms)

**Use when**: Multi-operation payments require all-or-nothing execution.

---

**Version**: 1.0.0
**Status**: ✅ Implemented
**Date**: 2026-02-18
