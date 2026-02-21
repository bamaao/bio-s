# Bio-S Architecture Documentation

## 🏗️ System Architecture

Bio-S is a Solana-based biometric payment ecosystem with state channels for micro-transactions.

---

## High-Level Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                         Bio-S Ecosystem                         │
└─────────────────────────────────────────────────────────────┘
                                    │
        ┌────────────────────────────────────────┐
        │           Solana Blockchain             │
        │   (Smart Contracts + State Channels)  │
        └────────────────────────────────────────┘
                                    │
    ┌───────────────┬──────────────┬──────────────┐
    │               │              │              │
┌───▼───┐    ┌────▼────┐   ┌────▼─────┐   ┌───▼────────┐
│Mobile │    │Merchant│   │Octane   │   │Aggregator│
│ Wallet│    │Portal │   │Relayer  │   │(Hub)      │
└──────┘    └────────┘   └─────────┘   └────────────┘
```

---

## 📁 Component Architecture

### 1. Mobile Wallet (React Native)

**Purpose:** User-facing wallet for biometric payments

**Key Components:**
```
MobileApp/
├── Navigation/
│   └── AppNavigator.tsx          # Bottom tab + stack navigation
├── Screens/
│   ├── HomeScreen.tsx           # Wallet dashboard
│   ├── ScanScreen.tsx            # QR scanner
│   ├── PaymentConfirmation      # Payment verification
│   ├── ChannelsScreen.tsx        # Channel management
│   ├── ChannelDetailScreen.tsx  # Channel details
│   └── SettingsScreen.tsx        # User settings
├── Services/
│   ├── MWA Server               # Wallet Adapter protocol
│   ├── PasskeyService          # WebAuthn/biometrics
│   ├── ChannelManager          # State channel ops
│   ├── PaymentValidator        # Payment validation
│   ├── SessionManager          # 24h passwordless
│   └── BLEAdvertiser            # Offline payments
└── Store/
    └── WatermelonDB              # Local ledger
```

**Data Flow:**
```
User Action → Service → Logic → Storage → UI Update
```

---

### 2. Smart Contracts (Anchor/Rust)

**Biometric Pay Program:**
```
Instructions:
├── initialize_user           # Create user account
├── process_payment           # Biometric payment
├── verify_signature          # Signature verification
└── update_user_settings     # User preferences

State:
└── User                     # User account
```

**State Channels Program:**
```
Instructions:
├── open_channel             # Create payment channel
├── update_state             # Off-chain state update
├── close_channel            # Initiate closing
├── settle_channel           # Final settlement
├── force_settle             # Merchant bypass
└── challenge_state          # Dispute resolution

State:
├── Channel                  # Payment channel
└── Evidence                 # Dispute evidence
```

---

### 3. Merchant Portal (Next.js)

**Purpose:** Dashboard for businesses to accept payments

**Key Components:**
```
MerchantPortal/
├── Pages/
│   └── page.tsx                # Main dashboard
├── Components/
│   ├── QRGenerator            # Solana Pay QR codes
│   ├── PaymentList             # Payment feed
│   ├── RealtimeStats           # Charts/metrics
│   └── PaymentNotifications    # Real-time alerts
└── Services/
    └── ChannelListener         # WebSocket listener
```

---

### 4. Aggregator Backend

**Purpose:** Manages payment channels as hub

**Components:**
```
Aggregator/
├── ChannelService.ts         # Channel management
└── server.ts                 # WebSocket server

Responsibilities:
- Open/close channels
- Validate state updates
- Counter-sign state transitions
- Manage liquidity
```

---

### 5. Shared Utilities

**Purpose:** Common code across all platforms

**Modules:**
```
shared/
├── utils/
│   ├── sigConverter.ts         # DER↔64-byte RS
│   └── amount.ts               # BigNumber wrapper
├── channel-logic.ts           # State validation
└── constants.ts              # Configuration
```

---

## 🔐 Security Architecture

### Layered Security Model

```
┌─────────────────────────────────────────────────┐
│ 1. Biometric Authentication (Hardware)             │
│    - WebAuthn/Passkey                               │
│    - Secure Enclave                                  │
│    - Non-extractable keys                            │
└─────────────────────────────────────────────────┘
                      │
┌─────────────────────────────────────────────────┐
│ 2. Transaction Verification (On-chain)           │
│    - Secp256r1 signature validation              │
│    - PDA validation                                 │
│    - Permission checks                              │
└─────────────────────────────────────────────────┘
                      │
┌─────────────────────────────────────────────────┐
│ 3. State Channel Security (Off-chain)            │
│    - Nonce monotonicity                              │
│    - Balance invariant                               │
│    - Challenge period (24h)                         │
│    - Evidence storage                                │
└─────────────────────────────────────────────────┘
                      │
┌─────────────────────────────────────────────────┐
│ 4. Session Key Security                             │
│    - Amount limits                                   │
│    - Time windows                                  │
│    - Temporary keys                                  │
└─────────────────────────────────────────────────┘
```

---

## 💾 Data Flow

### Payment Flow (State Channel)

```
User scans QR
    ↓
Parse Solana Pay URL
    ↓
Check channel availability
    ↓
┌─────────────┬──────────────┐
│              │              │
v              v              v
Channel    No channel    On-chain
available  available    fallback
    │              │              │
    v              v              v
Update      Open channel  Octane
channel    (future)     relayer
    │              │              │
    v              v              v
Biometric   Await        Biometric
auth        channel    auth
    │              │              │
    v              v              v
Sign         Sign          Dual
state        state         signature
    │              │              │
    v              v              v
Broadcast    Return        Broadcast
to           to            via
merchant    aggregator    relayer
```

---

## 🔄 State Machine

### Channel Lifecycle

```
┌─────────┐
│ START  │
└────┬────┘
     │
     v
┌─────────┐
│ OPENING │  Channel being created
└────┬────┘
     │
     v
┌─────────┐
│   OPEN   │  Ready for payments
└────┬────┘
     │
     ├─────────┐
     │         │
     v         v
┌────────┐ ┌──────┐
│UPDATE  │ │CLOSE │  Payment│ Closing│
└────────┘ └──────┘
     │
     v
┌─────────┐
│CLOSING │  Challenge period starts
└────┬────┘
     │
     ├─────────┐
     │         │
     v         v
┌───────────┐ ┌────────┐
│CHALLENGE    ││SETTLED │  Dispute │ Closed │
└───────────┘ └────────┘
```

---

## 🔌 Network Communication

### WebSocket Protocol

```
Client → Server
  {
    "type": "subscribe",
    "merchant": "merchant_address"
  }

Server → Client (Payment)
  {
    "type": "payment",
    "data": {
      "channelId": "...",
      "from": "user_address",
      "amount": "15.50",
      "currency": "USDC",
      "nonce": 42,
      "signature": "...",
      "timestamp": 1234567890
    }
  }
```

### REST API

**Octane Relayer:**
```
POST /api/v1/relay
{
  "transaction": "base64_encoded_tx"
}

Response:
{
  "success": true,
  "signature": "transaction_signature"
}
```

---

## 🧩 Component Interaction

### MWA (Mobile Wallet Adapter)

```
┌──────────────────────────────────────────────────┐
│                    dApp                         │
│  (Merchant Website requesting payment)           │
└──────────────────────────────────────────────────┘
                    │
                    v
┌──────────────────────────────────────────────────┐
│              Bio-S Mobile Wallet               │
│  (MWA Protocol Handler)                            │
│                                                    │
│  ┌──────────────────────────────────────────────┐ │
│  │ 1. Receive authorize request                 │ │
│  │ 2. Show authorization UI                   │ │
│  │ 3. User approves                           │ │
│  │ 4. Return user info + auth token             │ │
│  └──────────────────────────────────────────────┘ │
│                                                    │
│  ┌──────────────────────────────────────────────┐ │
│  │ 5. Receive sign_and_send request             │ │
│  │ 6. Parse transaction                       │ │
│  │ 7. Display transaction details               │ │
  │ 8. Request biometric approval               │ │
│  │ 9. Sign with Passkey                         │ │
  │ 10. Return signature                         │ │
│  └──────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────┘
```

---

## 🎯 Key Design Decisions

### 1. BigNumber for Amounts

**Decision:** Always use BigNumber.js for amounts

**Rationale:**
- Precision: JavaScript numbers lose precision beyond 2^53
- Safety: Prevents rounding errors in financial calculations
- Clarity: Explicit type indicates monetary value

**Example:**
```typescript
// ❌ BAD
const amount = 100.50 + 0.01; // May be 100.5099999

// ✅ GOOD
const amount = new BigNumber('100.50').plus('0.01');
```

---

### 2. State Channels for Micro-Payments

**Decision:** Use off-chain state channels for small payments

**Rationale:**
- Speed: Instant confirmation (<200ms)
- Cost: No gas fees
- UX: Better than on-chain for small amounts

**Trade-offs:**
- Liquidity: Requires locking funds
    - Auto-settle after 7 days
    - Pre-funded aggregators

---

### 3. Secp256r1 for Biometrics

**Decision:** Use Secp256r1 (not Ed25519) for Passkey

**Rationale:**
- Hardware support: Apple/Google use P-256
- Security: Non-extractable keys in Secure Enclave
- Compatibility: Works with WebAuthn standard

**Challenge:**
- Not natively supported by Solana
- Requires signature conversion (DER → RS)

---

### 4. WatermelonDB for Local Storage

**Decision:** Use WatermelonDB for local ledger

**Rationale:**
- Offline-first: Works without internet
- Performance: React Native optimized
- Reliability: Persistent storage

**Use Cases:**
- Channel state caching
- Payment history
- Evidence packages (dispute resolution)
- Session keys

---

## 🚀 Performance Optimization

### Targets

| Metric | Target | Reason |
|--------|--------|--------|
| Channel payment latency | <200ms | Instant UX |
| On-chain payment latency | <3s | Acceptable UX |
| QR scan to confirm | <5s | Complete flow |
| WebSocket messages | <500ms | Real-time updates |
| App startup time | <2s | Fast loading |

### Optimization Strategies

**1. Caching:**
- Channel states in memory
- USDC balances
- Merchant info

**2. Connection Pooling:**
- WebSocket reuse
- HTTP keep-alive
- Database connection pool

**3. Lazy Loading:**
- Load channels on demand
- Paginated transaction history
- Lazy load heavy components

**4. Background Sync:**
- Periodic state sync
- Async batch settlements
- Cleanup of expired data

---

## 🔐 Security Patterns

### 1. No Blind Signing

```typescript
// ❌ NEVER do this
async function signTransaction(tx: Transaction) {
  // No details shown to user!
  return await sign(tx);
}

// ✅ ALWAYS do this
async function signTransaction(tx: Transaction) {
  // Parse and display details
  const details = parseTransaction(tx);
  showToUser(details); // "Pay $15.50 to Merchant123"

  // Only proceed after user confirms
  const approved = await getUserApproval();
  if (!approved) throw new Error('User rejected');

  // Now sign
  return await sign(tx);
}
```

### 2. Balance Invariant Checking

```typescript
function updateChannel(
  channel: Channel,
  userBalance: BigNumber,
  aggregatorBalance: BigNumber
) {
  const total = new BigNumber(channel.balanceLamports);

  // Verify invariant BEFORE update
  if (!userBalance.plus(aggregatorBalance).isEqualTo(total)) {
    throw new Error('Balance invariant violation');
  }

  // Apply update
  channel.userBalance = userBalance.toFixed();
  channel.aggregatorBalance = aggregatorBalance.toFixed();

  // Verify invariant AFTER update
  if (!userBalance.plus(aggregatorBalance).isEqualTo(total)) {
    throw new Error('Balance invariant broken after update');
  }
}
```

### 3. Nonce Validation

```typescript
function processStateUpdate(
  currentChannel: Channel,
  newNonce: number
) {
  // Nonce MUST increase
  if (newNonce <= currentChannel.nonce) {
    throw new Error('Invalid nonce: must increase');
  }

  // Prevent large jumps (detect clock manipulation)
  if (newNonce > currentChannel.nonce + 100) {
    throw new Error('Invalid nonce: jump too large');
  }

  // Apply update
  currentChannel.nonce = newNonce;
}
```

---

## 📊 Monitoring & Observability

### Key Metrics

**Business Metrics:**
- Total payment volume
- Payment success rate
- Channel utilization
- Active users
- Transaction fees saved (via channels)

**Technical Metrics:**
- API response times
- WebSocket latency
- Error rates
- Memory usage
- CPU usage

**Security Metrics:**
- Failed signature verifications
- Invariant violations
   - Type: security
   - Severity: critical
   - Action: Page on-call
   ```

---

## 🔄 Update Mechanism

### Mobile App Updates

```
1. Check for updates
2. Download new version
3. Verify signature
4. Install update
5. Restart app
```

### Smart Contract Upgrades

```
1. Deploy new program
2. Update program IDs
3. Migrate state (if needed)
4. Update clients
```

### Infrastructure Updates

```
1. Deploy new version to staging
2. Run smoke tests
3. Switch traffic to new version
4. Monitor for issues
5. Rollback if needed
```

---

## 📚 Documentation Map

- [API Documentation](./API.md) - Complete API reference
- [Developer Guide](./DEVELOPER_GUIDE.md) - Setup and development
- [Deployment Guide](./DEPLOYMENT.md) - Production deployment
- [Troubleshooting](./TROUBLESHOOTING.md) - Common issues

---

**Last Updated:** 2025-02-16
