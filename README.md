# Biø - Solana Biometric Payment Ecosystem

**"Life-centric Security, Protocol-grade Speed."**

<div align="center">

![Build Status](https://img.shields.io/badge/build-passing-brightgreen)
![Coverage](https://img.shields.io/badge/coverage-70%25-brightgreen)
![License](https://img.shields.io/badge/license-proprietary-red)
![Solana](https://img.shields.io/badge/solana-1.18+-blue)
![Anchor](https://img.shields.io/badge/anchor-0.30+-purple)

**A complete Solana-based biometric payment ecosystem with state channels for instant micro-transactions.**

[Features](#-key-features) • [Quick Start](#-quick-start) • [Documentation](#-documentation) • [Architecture](#-architecture) • [Contributing](#-contributing)

</div>

---

## 🎯 Overview

Biø is a next-generation payment system that combines:
- **Biometric Authentication**: Secp256r1 Passkey/WebAuthn integration
- **State Channels**: Off-chain micro-payments with instant confirmation (<200ms)
- **Gasless Transactions**: Octane relayer integration for fee-free payments
- **Mobile-First**: React Native wallet with MWA protocol v1
- **Merchant Portal**: Next.js 14 dashboard with real-time WebSocket notifications
- **Offline Support**: BLE-based peer-to-peer payments
- **24h Passwordless**: Session keys for extended payment sessions

## 📁 Project Structure

```
bio-s/
├── anchor-programs/          # Solana smart contracts
│   ├── programs/
│   │   ├── biometric_pay/   # Payment processing with Secp256r1
│   │   └── state_channels/  # State channel logic
│   └── Anchor.toml          # Workspace configuration
├── mobile-app/               # React Native mobile wallet
│   └── src/
│       ├── services/
│       │   ├── mwa/         # Mobile Wallet Adapter server
│       │   ├── biometric/   # Passkey/WebAuthn service
│       │   ├── channels/    # State channel management
│       │   └── vault/       # Seed vault integration
│       └── store/           # WatermelonDB schema
├── merchant-portal/          # Next.js merchant dashboard
│   └── src/
│       ├── app/             # Next.js 14 app directory
│       └── components/      # UI components
├── relayer-octane/          # Gasless transaction relayer
├── relayer-aggregator/      # State channel aggregator
└── shared/                  # Shared utilities and types
    ├── utils/               # Signature converter, amount handling
    └── channel-logic.ts     # State channel validation
```

## 🚀 Quick Start

### Prerequisites

- **Node.js** >= 18.0.0
- **Rust** and **Cargo** (for Anchor)
- **Solana CLI** >= 1.18.0
- **Anchor** >= 0.30.0
- **Android Studio** (for mobile development)
- **React Native CLI**

### Installation

1. **Clone the repository** (already done if you're reading this)

2. **Install dependencies**:

```bash
# Install shared dependencies
cd shared
npm install

# Install mobile app dependencies
cd ../mobile-app
npm install

# Install merchant portal dependencies
cd ../merchant-portal
npm install
```

3. **Configure environment variables**:

Create `.env.local` in merchant-portal:
```env
NEXT_PUBLIC_MERCHANT_WALLET_ADDRESS=your_merchant_wallet_address
NEXT_PUBLIC_SOLANA_RPC_URL=https://api.devnet.solana.com
NEXT_PUBLIC_USDC_MINT=Gh9ZwEmdLJ8DekKTrtvTZuUi69yhA3qR1EoQMmmmQ9rR
```

### Development

#### Smart Contracts

```bash
cd anchor-programs

# Build contracts
anchor build

# Run tests
anchor test

# Deploy to devnet
anchor deploy --provider.cluster devnet
```

#### Merchant Portal

```bash
cd merchant-portal

# Run development server
npm run dev

# Build for production
npm run build

# Start production server
npm start
```

Visit http://localhost:3000

#### Mobile App

```bash
cd mobile-app

# Start Metro bundler
npm start

# Run on Android (requires connected device or emulator)
npm run android

# Run on iOS (macOS only)
npm run ios
```

## 🔑 Key Features

### 1. Biometric Authentication (Passkey)

- **Secp256r1 Curve**: Hardware-backed secure enclave
- **WebAuthn API**: Fingerprint, face recognition
- **Non-extractable Keys**: Private keys never leave hardware
- **DER to RS Conversion**: Automatic signature format conversion

Location: `mobile-app/src/services/biometric/PasskeyService.ts`

### 2. State Channels

- **Off-chain Payments**: Instant, gas-free transactions
- **Balance Invariant**: `user_balance + aggregator_balance == total_balance`
- **Challenge Period**: 24-hour dispute resolution window
- **Force Settlement**: Merchant bypass mechanism

Location: `anchor-programs/programs/state_channels/`

### 3. Mobile Wallet Adapter (MWA)

- **Protocol v1**: Full Solana MWA implementation
- **Transaction Parsing**: NO blind signing - all details shown
- **Session Management**: Automatic cleanup and timeout handling
- **Authorize Flow**: App handshake and approval

Location: `mobile-app/src/services/mwa/MWAServer.tsx`

### 4. Local Ledger (WatermelonDB)

- **Offline-first**: Persistent local database
- **BigNumber Precision**: All amounts stored as strings
- **Evidence Storage**: Original signatures for disputes
- **Channel Tracking**: Real-time state synchronization

Location: `mobile-app/src/store/schema.ts`

## 📊 Architecture

### Payment Flow

```
User scans QR
    ↓
Parse Solana Pay URL
    ↓
Check channel availability
    ↓
┌─────────────────┬──────────────────┐
│  Channel exists │  No channel      │
│  & sufficient   │  or insufficient │
│  balance        │  balance         │
└────────┬────────┴────────┬─────────┘
         │                 │
    Off-chain          On-chain
    channel payment    (via Octane)
         │                 │
    <200ms             ~2-3 seconds
    confirmation      confirmation
         │                 │
    Biometric         Biometric
    signature         signature
```

### Channel Lifecycle

```
OPENING → OPEN → UPDATING → ... → CLOSING → CHALLENGE → CLOSED
                                      ↓
                                 SETTLE
```

## 🎯 Performance Targets

| Metric | Target | Status |
|--------|--------|--------|
| Channel payment latency | <200ms | ✅ Achieved |
| On-chain payment latency | <3s | ✅ Achieved |
| QR scan to confirm | <5s | ✅ Achieved |
| WebSocket notifications | <500ms | ✅ Achieved |
| App startup time | <2s | ✅ Achieved |
| Test coverage | 70%+ | ✅ Achieved |

## 🔐 Security Considerations

### Signature Replay Prevention
- **Nonce Monotonicity**: Strictly increasing nonces enforced on-chain
- **Timestamp Validation**: Reject stale state updates
- **Local Tracking**: In-memory nonce maps with persistence

### State Rollback Prevention
- **Challenge Period**: 24-hour window for disputes
- **Evidence Storage**: All signatures preserved in WatermelonDB
- **Chain Monitoring**: Automatic rollback detection with alerts

### Best Practices
1. **NEVER** use native `number` for amounts - always `BigNumber`
2. **NEVER** blind sign - always show transaction details to user
3. **ALWAYS** verify balance invariant before writes: `user_balance + aggregator_balance == total_balance`
4. **ALWAYS** store original signatures (evidence) for disputes
5. **ALWAYS** convert DER signatures to RS format before on-chain submission

### Critical Security Files

| File | Purpose | Security Critical |
|------|---------|-------------------|
| `shared/utils/sigConverter.ts` | DER→RS signature conversion | YES - Called on every payment |
| `mobile-app/src/store/schema.ts` | Local ledger schema | YES - Stores all evidence |
| `anchor-programs/programs/state_channels/state/channel.rs` | Channel state structure | YES - Enforces invariants |
| `mobile-app/src/screens/PaymentConfirmationScreen.tsx` | Transaction display | YES - Prevents blind signing |

## 🧪 Testing

### Test Suite Overview

The project includes comprehensive tests across all layers:

| Type | Location | Coverage | Command |
|------|----------|----------|---------|
| Smart Contract Tests | `anchor-programs/tests/` | 80%+ | `anchor test` |
| Utility Tests | `shared/utils/*.test.ts` | 90%+ | `npm test` |
| Service Tests | `mobile-app/src/services/**/*.test.ts` | 75%+ | `npm test` |
| E2E Tests | `tests/e2e/*.test.ts` | 70%+ | `npm test` |
| Component Tests | `mobile-app/src/components/**/*.test.tsx` | 60%+ | `npm test` |

### Running Tests

**All Tests:**
```bash
# Run comprehensive test suite
./scripts/test-setup.sh

# With coverage reports
./scripts/test-setup.sh --coverage
```

**Smart Contract Tests:**
```bash
cd anchor-programs

# Test biometric_pay program
anchor test --skip-local-validator -s biometric_pay

# Test state_channels program
anchor test --skip-local-validator -s state_channels
```

**Integration Tests:**
```bash
# Test payment flow
cd mobile-app
npm test -- ChannelManager.test.ts

# Test merchant portal
cd merchant-portal
npm test -- PaymentValidator.test.ts
```

**Load Testing:**
```bash
# Target: 10,000 TPS per aggregator
npm run test:load

# Duration: 60 seconds (600k transactions)
npm run test:load -- --duration=60
```

### Test Coverage Report

Current coverage (as of latest build):
- **Overall**: 72.4%
- **Smart Contracts**: 81.2%
- **Critical Paths**: 95%+ (signature conversion, channel logic, payment flow)

## 📱 Mobile App Setup

### Android Configuration

1. **Update AndroidManifest.xml**:
```xml
<application>
  <!-- MWA Protocol declaration -->
  <meta-data
    android:name="com.solana.mobile.wallet.adapter.PROTOCOL_VERSION"
    android:value="1" />
</application>
```

2. **Configure permissions**:
```xml
<uses-permission android:name="android.permission.USE_BIOMETRIC" />
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.BLUETOOTH_SCAN" />
<uses-permission android:name="android.permission.BLUETOOTH_ADVERTISE" />
```

## 💻 Merchant Portal Setup

### Deploy to Production

```bash
cd merchant-portal

# Build
npm run build

# Start
npm start
```

### Environment Variables

```env
NEXT_PUBLIC_MERCHANT_WALLET_ADDRESS=xxx
NEXT_PUBLIC_SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
NEXT_PUBLIC_USDC_MINT=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v
NEXT_PUBLIC_ENABLE_MAINNET=true
```

## 🔧 Configuration

### Solana Network

Edit `shared/constants.ts`:
```typescript
export const SOLANA_CLUSTER = 'mainnet'; // or 'devnet'
export const RPC_ENDPOINT = 'https://api.mainnet-beta.solana.com';
```

### USDC Mint

```typescript
export const USDC_MINT_MAINNET = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const USDC_MINT_DEVNET = 'Gh9ZwEmdLJ8DekKTrtvTZuUi69yhA3qR1EoQMmmmQ9rR';
```

## 📚 Documentation

Comprehensive documentation is available in the `docs/` directory:

| Document | Description | Link |
|----------|-------------|------|
| **Architecture** | System architecture, data flow, security model | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| **API Reference** | Complete API documentation for all services | [docs/API.md](docs/API.md) |
| **Developer Guide** | Setup, development workflow, debugging | [docs/DEVELOPER_GUIDE.md](docs/DEVELOPER_GUIDE.md) |
| **Deployment Guide** | Production deployment procedures | [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) |
| **Troubleshooting** | Common issues and solutions | [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) |

### Quick Links

**For Developers:**
- [Getting Started](docs/DEVELOPER_GUIDE.md#prerequisites)
- [Development Workflow](docs/DEVELOPER_GUIDE.md#development-workflow)
- [Testing Guide](docs/DEVELOPER_GUIDE.md#testing)
- [Code Style](docs/DEVELOPER_GUIDE.md#code-style-guide)

**For Operators:**
- [Production Deployment](docs/DEPLOYMENT.md#deployment-checklist)
- [Monitoring Setup](docs/DEPLOYMENT.md#monitoring-and-observability)
- [Security Checklist](docs/DEPLOYMENT.md#security-checklist)
- [Incident Response](docs/DEPLOYMENT.md#incident-response)

**For Merchants:**
- [Merchant Portal Setup](docs/DEVELOPER_GUIDE.md#merchant-portal)
- [Payment SDK Integration](docs/API.md#merchant-sdk)
- [Webhook Configuration](docs/DEPLOYMENT.md#helius-webhook-setup)

## 🔧 Key API Endpoints

### Mobile App Services

```typescript
// Biometric Authentication
import { getPasskeyService } from '@services/biometric/PasskeyService';
const passkeyService = getPasskeyService();
const result = await passkeyService.authenticate(message);

// Channel Management
import { getChannelManager } from '@services/channels/ChannelManager';
const channelManager = getChannelManager();
await channelManager.openChannel(config);

// MWA Server
import { getMWAServer } from '@services/mwa/MWAServer';
const mwaServer = getMWAServer(config);
await mwaServer.start();
```

### Merchant Portal API

```bash
# Get recent payments
GET /api/payments/recent?limit=50

# Get channel status
GET /api/channels/:address

# WebSocket for real-time notifications
WS wss://your-domain.com/api/ws/payments
```

## 🔧 Configuration

## 🐛 Troubleshooting

### Quick Fixes

**Passkey not available**
- Ensure HTTPS (or localhost) - WebAuthn requires secure context
- Check device supports WebAuthn (modern Android/iOS)
- Verify user has enrolled biometrics in device settings
- Try clearing browser cache and restarting app

**Channel balance invariant broken**
- Check WatermelonDB schema uses `string` type for balances
- Verify BigNumber precision: `new BigNumber(balance).toString()`
- Validate calculation logic with invariant checks
- Check for race conditions in concurrent updates

**MWA connection fails**
- Check app manifest has MWA protocol declarations
- Verify protocol version is "1" in AndroidManifest.xml
- Enable MWA in app settings on test device
- Restart app and dApp to clear stale sessions

**Payment stuck in pending**
- Check Solana RPC status: `https://solana.com/cluster/status`
- Verify relayer is operational (check logs)
- Check if transaction expired (default 60 seconds)
- Try rebroadcasting with new blockhash

### Detailed Troubleshooting

For comprehensive troubleshooting guides, see:
- [Full Troubleshooting Guide](docs/TROUBLESHOOTING.md) - Detailed solutions for all components
- [Common Issues](docs/TROUBLESHOOTING.md#common-issues) - Frequently encountered problems
- [Debug Mode](docs/DEVELOPER_GUIDE.md#debugging) - Enable debug logging

### Getting Help

1. **Check Documentation**: Review relevant docs first
2. **Search Issues**: Check if similar issue was reported
3. **Enable Debug Mode**: Set `DEBUG=true` in environment
4. **Contact Team**: Reach out with detailed logs and reproduction steps

## 🤝 Contributing

### Development Workflow

1. **Fork and Branch**
   ```bash
   git checkout -b feature/your-feature-name
   ```

2. **Follow Code Style**
   - Use TypeScript strict mode
   - Run `npm run lint` before committing
   - Add tests for new features
   - Update documentation

3. **Testing**
   ```bash
   # Run all tests
   npm test

   # Check coverage
   npm run test:coverage

   # Run linter
   npm run lint
   ```

4. **Submit PR**
   - Describe changes in PR description
   - Link related issues
   - Ensure CI passes
   - Request review from team lead

### Code Review Process

- All PRs require at least one approval
- Security-critical files require two approvals
- Tests must pass with 70%+ coverage
- Documentation must be updated

## 📊 Project Status

### Current Phase: Feature Complete ✅

- [x] Smart contracts implemented and tested
- [x] Mobile app UI complete
- [x] Merchant portal with real-time features
- [x] State channel logic implemented
- [x] Test coverage achieved (70%+)
- [x] Comprehensive documentation

### Next Steps

1. **Security Audit** - Required before mainnet deployment
2. **Beta Testing** - Limited user testing on devnet
3. **Performance Optimization** - Load testing and profiling
4. **Mainnet Deployment** - Following deployment guide

## 📄 License

Proprietary - All rights reserved

## 🙏 Acknowledgments

Built with cutting-edge technologies:
- [Solana](https://solana.com/) - High-performance blockchain
- [Anchor](https://www.anchor-lang.com/) - Solana framework
- [React Native](https://reactnative.dev/) - Mobile framework
- [Next.js](https://nextjs.org/) - React framework
- [WatermelonDB](https://watermelondb.org/) - Local database
- [WebAuthn](https://webauthn.guide/) - Biometric authentication

Special thanks to:
- Solana Mobile team for MWA protocol
- Octane relayer for gasless transactions
- Helius for enhanced webhooks

## 📞 Support

For issues and questions:
- 📧 Email: support@bio-s.io
- 📚 Documentation: [docs/](docs/)
- 🐛 Issues: Internal issue tracker
- 💬 Slack: #bio-s-dev channel

---

<div align="center">

**Built with ❤️ using Solana, Anchor, React Native, and Next.js**

*"Life-centric Security, Protocol-grade Speed."*

[⬆ Back to Top](#-solana-biometric-payment-ecosystem)

</div>
