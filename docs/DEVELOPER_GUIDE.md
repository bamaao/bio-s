# Bio-S Developer Guide

## 🚀 Getting Started

Welcome to the Bio-S developer guide! This guide will help you set up your development environment and understand the codebase architecture.

---

## 📋 Prerequisites

### Required Software

1. **Node.js** >= 18.0.0
   ```bash
   node --version  # Should be v18+
   ```

2. **Rust** >= 1.70.0
   ```bash
   rustc --version
   cargo --version
   ```

3. **Solana CLI** >= 1.18.0
   ```bash
   solana --version
   ```

4. **Anchor** >= 0.30.1
   ```bash
   anchor --version
   ```

5. **Android Studio** (for mobile development)
   - For React Native mobile wallet

6. **Docker** (optional, for local relayer)

### Installation Links

- [Node.js](https://nodejs.org/)
- [Rust](https://rustup.rs/)
- [Solana CLI](https://docs.solana.com/cli/install-solana-cli-tools)
- [Anchor](https://www.anchor-lang.com/)
- [Android Studio](https://developer.android.com/studio)

---

## 🏗️ Project Setup

### 1. Clone and Install

```bash
# Navigate to project
cd bio-s

# Install shared dependencies
cd shared
npm install

# Install mobile app dependencies
cd ../mobile-app
npm install

# Install merchant portal dependencies
cd ../merchant-portal
npm install

# Install SDK dependencies
cd ../sdk/packages/merchant-sdk
npm install
```

### 2. Configure Environment

Create a `.env` file in the root directory:

```env
# Solana Configuration
SOLANA_CLUSTER=devnet
SOLANA_RPC_URL=https://api.devnet.solana.com

# USDC
USDC_MINT=Gh9ZwEmdLJ8DekKTrtvTZuUi69yhA3qR1EoQMmmmQ9rR

# Wallet
WALLET_PATH=~/.config/solana/id.json

# Mobile
ANDROID_PATH=/path/to/android/sdk

# Merchant Portal
NEXT_PUBLIC_MERCHANT_WALLET_ADDRESS=your_merchant_wallet_address
```

### 3. Build Smart Contracts

```bash
cd anchor-programs

# Build all programs
anchor build

# Run tests
anchor test

# Deploy to devnet
anchor deploy --provider.cluster devnet
```

### 4. Start Development Servers

**Terminal 1 - Mobile App:**
```bash
cd mobile-app
npm start
# In another terminal:
npm run android
```

**Terminal 2 - Merchant Portal:**
```bash
cd merchant-portal
npm run dev
# Visit http://localhost:3000
```

**Terminal 3 - Aggregator:**
```bash
cd relayer-aggregator
npm run dev
# Runs on port 3002
```

**Terminal 4 - Octane Relayer:**
```bash
cd relayer-octane
npm run dev
# Runs on port 3000
```

---

## 📁 Code Architecture

### Directory Structure

```
bio-s/
├── anchor-programs/       # Smart contracts
│   ├── programs/
│   │   ├── biometric_pay/   # Payment with Secp256r1
│   │   └── state_channels/  # Off-chain channels
│   └── tests/              # Contract tests
│
├── mobile-app/            # React Native wallet
│   ├── src/
│   │   ├── services/       # Business logic
│   │   ├── components/    # UI components
│   │   ├── screens/        # Screen components
│   │   ├── navigation/     # App navigation
│   │   └── store/          # Local database
│   └── android/            # Android native code
│
├── merchant-portal/       # Next.js dashboard
│   └── src/
│       ├── app/           # Next.js 14 pages
│       ├── components/    # React components
│       └── services/       # Backend services
│
├── relayer-aggregator/     # Aggregator backend
│   └── src/
│       ├── ChannelService.ts
│       └── server.ts       # WebSocket server
│
├── relayer-octane/         # Gasless relayer
│   └── src/
│       └── server.ts       # Express server
│
├── shared/                 # Shared code
│   ├── utils/             # Utility functions
│   ├── channel-logic.ts   # Channel validation
│   └── constants.ts      # Configuration
│
└── sdk/                   # Merchant SDK
    └── packages/
        └── merchant-sdk/
```

---

## 🔑 Key Concepts

### 1. Secp256r1 Signatures

Bio-S uses Secp256r1 (P-256) curve for biometric signatures via WebAuthn/Passkey.

**Why?**
- Hardware-backed security (Secure Enclave)
- Non-extractable private keys
- Same curve used by Apple/Google Passkeys

**Critical:** All signatures must be converted from DER to 64-byte RS format.

```typescript
import { convertDERtoRS } from '@shared/utils/sigConverter';

// WebAuthn returns DER
const derSignature = authResult.signature;

// Convert to 64-byte RS for Solana
const rsSignature = convertDERtoRS(derSignature);
```

### 2. State Channels

Off-chain payment channels for instant, gas-free micro-transactions.

**Key Invariant:**
```
user_balance + aggregator_balance = balance_lamports
```

**Lifecycle:**
```
OPEN → UPDATE × N → CLOSE → CHALLENGE (24h) → SETTLE
```

### 3. Gasless Transactions

Via Octane relayer for on-chain fallback.

**Flow:**
1. User signs transaction
2. Send to Octane relayer
3. Relayer modifies feePayer
4. Relayer signs
5. Broadcast on-chain

---

## 🛠️ Development Workflow

### Making Changes

#### 1. Smart Contract Changes

```bash
cd anchor-programs

# Edit program files
vim programs/biometric_pay/lib.rs

# Rebuild
anchor build

# Test changes
anchor test

# Deploy (if ready)
anchor deploy --provider.cluster devnet
```

#### 2. Mobile App Changes

```bash
cd mobile-app

# Edit source
vim src/services/...

# Type check
npm run typecheck

# Run tests
npm test

# Reload app (Metro bundler auto-reloads)
# Shake device to reload
```

#### 3. Shared Library Changes

```bash
cd shared

# Edit utilities
vim utils/sigConverter.ts

# Run tests
npm test

# Build
npm run build
```

### Code Style

We use:
- **TypeScript** for strict typing
- **BigNumber.js** for all amounts (NEVER native `number`)
- **ESLint** for linting
- **Prettier** for formatting

**Run linter:**
```bash
npm run lint
```

**Run formatter:**
```bash
npx prettier --write "**/*.{ts,tsx,js,jsx}"
```

---

## 🧪 Testing

### Run All Tests

```bash
# From project root
npm test
```

### Run Specific Tests

```bash
# Smart contracts
cd anchor-programs
anchor test --skip-local-validator

# Shared utilities
cd shared
npm test

# Mobile app
cd mobile-app
npm test

# E2E
npm test -- tests/**/*.test.ts
```

### Coverage

```bash
npm run test:coverage
```

**Target Coverage:**
- Branches: 70%
- Functions: 70%
- Lines: 70%
- Statements: 70%

---

## 📱 Mobile Development

### Android Setup

1. **Configure AndroidManifest.xml**
   - Location: `mobile-app/android/app/src/main/AndroidManifest.xml`
   - Add MWA protocol declarations
   - Add permissions (biometric, camera, BLE)

2. **Build APK**
   ```bash
   cd mobile-app
   cd android
   ./gradlew assembleDebug
   ```

3. **Install on Device**
   ```bash
   adb install app/build/outputs/apk/debug/app-debug.apk
   ```

### Common Issues

**Metro bundler won't start:**
```bash
cd mobile-app
rm -rf node_modules
npm install
npm start -- --reset-cache
```

**App crashes on launch:**
```bash
adb logcat | grep -i react-native
```

---

## 🔗 Connecting Wallets

### Test Wallets

Create test wallets using Solana CLI:

```bash
# Create user wallet
solana-keygen new -o user-test.json

# Create merchant wallet
solana-keygen new -o merchant-test.json

# Fund wallets (devnet)
solana airdrop 5 user-test.json
solana airdrop 5 merchant-test.json
```

### USDC on Devnet

Get devnet USDC from faucet:
- Visit https://faucet.quicknode.com/solana/devnet
- Enter your wallet address
- Request USDC

---

## 🚢 Deployment

### Devnet Deployment

```bash
# Deploy programs
cd anchor-programs
anchor deploy --provider.cluster devnet

# Save program IDs
```

Update program IDs in:
- `shared/constants.ts`
- `mobile-app/src/utils/solana.ts`

### Mainnet Deployment

⚠️ **IMPORTANT:** Complete security audit first!

```bash
# Switch to mainnet
export SOLANA_CLUSTER=mainnet
export SOLANA_RPC_URL=https://api.mainnet-beta.solana.com

# Deploy
anchor deploy --provider.cluster mainnet
```

---

## 🐛 Debugging

### Common Issues

#### Issue: "Signature verification failed"

**Cause:** DER to RS conversion error

**Fix:**
```typescript
import { convertDERtoRS } from '@shared/utils/sigConverter';

// Debug: Check signature before/after
console.log('DER signature:', derSignature);
const rsSignature = convertDERtoRS(derSignature);
console.log('RS signature:', rsSignature);
```

#### Issue: "Balance invariant broken"

**Cause:** Arithmetic error in channel update

**Fix:**
```typescript
// Always verify before update
const userBal = new BigNumber(channel.userBalance);
const aggBal = new BigNumber(channel.aggregatorBalance);
const total = new BigNumber(channel.balanceLamports);

console.log('User:', userBal.toFixed());
console.log('Aggregator:', aggBal.toFixed());
console.log('Total:', total.toFixed());
console.log('Sum:', userBal.plus(aggBal).toFixed());

if (!userBal.plus(aggBal).isEqualTo(total)) {
  throw new Error('Balance invariant violation!');
}
```

#### Issue: "Channel not found"

**Cause:** Wrong PDA derivation

**Fix:**
```typescript
const [channelPda, bump] = PublicKey.findProgramAddress(
  [
    Buffer.from('channel'),
    user.publicKey.toBuffer(),
    aggregator.publicKey.toBuffer(),
    new BN(0).toArrayLike(Buffer.from(new Uint8Array(8))), // nonce
  ],
  programId
);
```

---

## 📚 Learning Resources

### Solana Development

- [Solana Cookbook](https://solanacookbook.com/)
- [Anchor Documentation](https://www.anchor-lang.com/docs)
- [Solana JSON-RPC](https://docs.solana.com/developing/clients/jsonrpc-api)

### React Native

- [React Native Docs](https://reactnative.dev/docs/getting-started)
- [React Navigation](https://reactnavigation.org/docs/getting-started)
- [WatermelonDB](https://watermelondb.dev/)

### Biometric Security

- [WebAuthn Specification](https://w3c.github.io/webauthn/)
- [Secp256r1 in Solana](https://github.com/solana-foundation/solana-improvement-docs/blob/master/proposals/0048-native-program-for-secp256r1-sigverify.md)

---

## 🤝 Contributing

We welcome contributions! Please follow these guidelines:

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Write/update tests
5. Ensure all tests pass
6. Submit a pull request

### Pull Request Checklist

- [ ] Code follows style guide
- [ ] Tests added/updated
- [ ] Documentation updated
- [ ] All tests pass
- [ ] Coverage not decreased

---

## 📞 Getting Help

### Documentation

- [API Documentation](./API.md)
- [Deployment Guide](./DEPLOYMENT.md)
- [Troubleshooting](./TROUBLESHOOTING.md)

### Community

- GitHub Issues: [Create an issue](https://github.com/your-org/bio-s/issues)
- Discord: (Coming soon)
- Email: dev@bio-s.io

---

## 🎯 Next Steps

- Set up your development environment (see above)
- Read the [API Documentation](./API.md)
- Explore the [README](../README.md) for project overview
- Start hacking! 🚀

Happy building!
