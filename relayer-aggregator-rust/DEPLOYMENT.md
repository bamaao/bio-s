# State Channel Payment System - Deployment Guide

Complete deployment guide for the Biø state channel payment system including Rust aggregator, mobile app, and smart contracts.

---

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Smart Contract Deployment](#smart-contract-deployment)
3. [Rust Aggregator Deployment](#rust-aggregator-deployment)
4. [Notification Service Deployment](#notification-service-deployment)
5. [Mobile App Configuration](#mobile-app-configuration)
6. [Testing & Verification](#testing--verification)
7. [Monitoring & Operations](#monitoring--operations)
8. [Troubleshooting](#troubleshooting)

---

## Prerequisites

### Required Tools

```bash
# Rust toolchain
rustup install stable
rustup default stable

# Solana CLI
sh -c "$(curl -sSfL https://release.solana.com/stable/install)"

# Anchor framework
cargo install --git https://github.com/coral-xyz/anchor avm --locked --force
avm install latest
avm use latest

# Node.js (for mobile app)
nvm install 20
nvm use 20

# Android/iOS development
# Android: Android Studio with SDK
# iOS: Xcode (macOS only)
```

### Environment Setup

```bash
# Clone repository
cd /path/to/bio-s

# Install Rust dependencies
cd relayer-aggregator-rust
cargo build --release

# Install mobile app dependencies
cd ../mobile-app
npm install
```

---

## Smart Contract Deployment

### 1. Build Contracts

```bash
cd anchor-programs

# Build all programs
anchor build --program-name state_channels

# Get program ID
anchor keys list | grep state_channels
```

### 2. Configure Program ID

Update `anchor-programs/Anchor.toml`:

```toml
[programs.localnet]
state_channels = "YOUR_PROGRAM_ID_HERE"

[programs.devnet]
state_channels = "YOUR_PROGRAM_ID_HERE"

[programs.mainnet]
state_channels = "YOUR_PROGRAM_ID_HERE"
```

Update `lib.rs` with your program ID:

```rust
// anchor-programs/programs/state_channels/src/lib.rs
declare_id!("YOUR_PROGRAM_ID_HERE");
```

### 3. Deploy to Devnet

```bash
# Set Solana configuration
solana config set --url devnet
solana config set --keypair ~/.config/solana/id.json

# Deploy
anchor deploy --provider.cluster devnet --program-name state_channels

# Verify deployment
solana program show YOUR_PROGRAM_ID --url devnet
```

### 4. Save Program ID

```bash
# Export for other services
export STATE_CHANNEL_PROGRAM_ID="YOUR_PROGRAM_ID"

# Add to .env files
echo "STATE_CHANNEL_PROGRAM_ID=YOUR_PROGRAM_ID" >> ../relayer-aggregator-rust/.env
echo "STATE_CHANNEL_PROGRAM_ID=YOUR_PROGRAM_ID" >> ../mobile-app/.env
```

---

## Rust Aggregator Deployment

### 1. Configuration

Create `relayer-aggregator-rust/.env`:

```env
# Solana Configuration
SOLANA_RPC_URL=https://api.devnet.solana.com
STATE_CHANNEL_PROGRAM_ID=YOUR_PROGRAM_ID_HERE

# Aggregator Configuration
AGGREGATOR_KEYPAIR_BASE64=YOUR_BASE64_ENCODED_KEYPAIR
DEFAULT_CHALLENGE_PERIOD_SEC=86400

# Server Configuration
HOST=0.0.0.0
HTTP_PORT=3001
WS_PORT=3002

# Database
DB_PATH=./data/aggregator.db

# Logging
LOG_LEVEL=info
LOG_FORMAT=text

# Settlement
SETTLEMENT_INTERVAL_SEC=3600
CHALLENGE_CHECK_INTERVAL_SEC=600
```

### 2. Generate Aggregator Keypair

```bash
cd relayer-aggregator-rust

# Generate new keypair
solana-keypair new aggregator-keypair.json

# Encode to base64
cat aggregator-keypair.json | base64 -w 0

# Add to .env as AGGREGATOR_KEYPAIR_BASE64
```

### 3. Build & Deploy

```bash
# Build release binary
cargo build --release

# Test run
./target/release/aggregator-server

# Or run with cargo
cargo run --release
```

### 4. Systemd Service (Linux)

Create `/etc/systemd/system/bio-aggregator.service`:

```ini
[Unit]
Description=Biø State Channel Aggregator
After=network.target

[Service]
Type=simple
User=bio
WorkingDirectory=/home/bio/relayer-aggregator-rust
Environment="RUST_LOG=info"
EnvironmentFile=/home/bio/relayer-aggregator-rust/.env
ExecStart=/home/bio/relayer-aggregator-rust/target/release/aggregator-server
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
```

Enable and start:

```bash
sudo systemctl daemon-reload
sudo systemctl enable bio-aggregator
sudo systemctl start bio-aggregator
sudo systemctl status bio-aggregator
```

### 5. Docker Deployment (Alternative)

Create `Dockerfile`:

```dockerfile
FROM rust:1.75 as builder
WORKDIR /app
COPY . .
RUN cargo build --release

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y ca-certificates
COPY --from=builder /app/target/release/aggregator-server /usr/local/bin/
EXPOSE 3001 3002
CMD ["aggregator-server"]
```

Deploy:

```bash
docker build -t bio-aggregator .
docker run -d \
  -p 3001:3001 \
  -p 3002:3002 \
  --env-file .env \
  --name bio-aggregator \
  bio-aggregator
```

---

## Notification Service Deployment

### 1. Configuration

Create `notification-service/.env`:

```env
# Server
PORT=3003
HOST=0.0.0.0

# Redis (for pub/sub)
REDIS_URL=redis://localhost:6379

# WebSocket
WS_PORT=3004
WS_MAX_CONNECTIONS=10000

# Solana (for transaction monitoring)
SOLANA_RPC_URL=https://api.devnet.solana.com
```

### 2. Deploy

```bash
cd notification-service

# Install dependencies (if Node.js service)
npm install
npm run build

# Or build Rust service
cargo build --release

# Run
cargo run --release
```

### 3. Systemd Service

Similar to aggregator service setup.

---

## Mobile App Configuration

### 1. Environment Variables

Create `mobile-app/.env`:

```env
# Solana
SOLANA_RPC_URL=https://api.devnet.solana.com
STATE_CHANNEL_PROGRAM_ID=YOUR_PROGRAM_ID

# Aggregator
AGGREGATOR_WS_URL=ws://YOUR_AGGREGATOR_IP:3002
DEFAULT_AGGREGATOR_ADDRESS=YOUR_AGGREGATOR_PUBKEY

# Octane (Gasless)
OCTANE_RELAYER_URL=https://octane-devnet-relayer.example.com

# Notification Service
NOTIFICATION_WS_URL=ws://YOUR_NOTIFICATION_IP:3004
```

### 2. Build Android

```bash
cd mobile-app

# Install dependencies
npm install

# Build for Android
npx react-native run-android

# Or generate APK
cd android
./gradlew assembleRelease
# APK: android/app/build/outputs/apk/release/app-release.apk
```

### 3. Build iOS (macOS only)

```bash
cd mobile-app

# Install dependencies
npm install
cd ios
pod install

# Build
npx react-native run-ios
```

---

## Testing & Verification

### 1. Smart Contract Tests

```bash
cd anchor-programs

# Run unit tests
anchor test --skip-local-validator

# Run with local validator
anchor test --local
```

### 2. Rust Aggregator Tests

```bash
cd relayer-aggregator-rust

# Unit tests
cargo test --all

# Integration tests
cargo test --test '*'

# Benchmarks
cargo bench
```

### 3. End-to-End Payment Flow Test

```bash
# Start services
cd relayer-aggregator-rust
cargo run --release &

cd notification-service
cargo run --release &

cd mobile-app
npx react-native run-ios
```

**Manual Test Flow:**

1. Open mobile app
2. Navigate to Scan screen
3. Scan a test QR code (generate one)
4. For undefined amount:
   - Should navigate to AmountInputScreen
   - Enter amount and continue
5. For fixed amount:
   - Should show PaymentConfirmationScreen
6. Confirm payment
7. Verify aggregator logs show state update
8. Verify merchant receives notification

### 4. Generate Test QR Code

```typescript
// Generate test QR code
const solanaPayURL = new URL('solana-pay:merchantPublicKey');
solanaPayURL.searchParams.append('amount', '5000000'); // 5 USDC
solanaPayURL.searchParams.append('reference', generateReference());
solanaPayURL.searchParams.append('memo', aggregatorPublicKey);

console.log(solanaPayURL.toString());
// Scan this QR code with mobile app
```

---

## Monitoring & Operations

### 1. Health Checks

```bash
# Aggregator health
curl http://localhost:3001/health

# Metrics
curl http://localhost:3001/metrics

# Notification service health
curl http://localhost:3003/health
```

### 2. Logs

```bash
# Aggregator logs
journalctl -u bio-aggregator -f

# Notification service logs
journalctl -u bio-notification -f

# Mobile app logs (Android)
adb logcat | grep Bio

# Mobile app logs (iOS)
# Open Xcode → Devices → Select device → View logs
```

### 3. Performance Monitoring

Key metrics to monitor:

- **State update latency**: Target <10ms P99
- **Channel open latency**: Target <100ms
- **WebSocket connections**: Active count
- **Merchant balance**: Total owed
- **Settlement transactions**: Success rate

### 4. Alerts

Setup alerts for:

- Aggregator down
- WebSocket connection failures
- Challenge period expiry
- Failed settlements
- Low aggregator balance

---

## Troubleshooting

### Issue: Smart contract deployment fails

**Solution**:
```bash
# Verify SOL balance
solana balance

# Airdrop SOL (devnet)
solana airdrop 2

# Check program size (<1MB)
ls -lh target/deploy/state_channels.so
```

### Issue: Aggregator can't connect to Solana RPC

**Solution**:
```bash
# Check RPC URL
curl -X POST https://api.devnet.solana.com -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}'

# Use alternative RPC (e.g., QuickNode)
# Update .env with new RPC URL
```

### Issue: Mobile app can't connect to aggregator

**Solution**:
```bash
# Check aggregator is running
curl http://localhost:3001/health

# Check WebSocket port
netstat -an | grep 3002

# Check firewall
sudo ufw allow 3002/tcp

# Ensure mobile device is on same network (or use public IP)
```

### Issue: State update fails

**Solution**:
```bash
# Check aggregator logs for signature verification errors
journalctl -u bio-aggregator -n 100

# Verify channel exists
curl http://localhost:3001/channels/YOUR_CHANNEL_ID

# Check user balance is sufficient
```

### Issue: Settlement not triggering

**Solution**:
```bash
# Check merchant balance
curl http://localhost:3001/merchants/MERCHANT_PUBKEY/balance

# Verify settlement scheduler is running
# Check aggregator logs for "Settlement task" entries

# Trigger manual settlement
curl -X POST http://localhost:3001/admin/settle/trigger
```

---

## Production Checklist

Before deploying to mainnet:

- [ ] Deploy smart contracts to mainnet
- [ ] Verify all program IDs are correct
- [ ] Use production RPC URLs
- [ ] Enable TLS/HTTPS for all services
- [ ] Setup monitoring and alerting
- [ ] Create backup aggregator keypairs
- [ ] Test failover procedures
- [ ] Set withdrawal limits
- [ ] Enable audit logging
- [ ] Complete security audit
- [ ] Create incident response plan

---

## Cost Estimates

### Devnet Operations

| Resource | Cost (per month) |
|----------|------------------|
| Solana RPC (devnet) | Free |
| Server (2 CPU, 4GB RAM) | ~$20-40 |
| Domain name | ~$10 |
| **Total** | **~$30-50** |

### Mainnet Operations

| Resource | Cost (per month) |
|----------|------------------|
| Solana RPC (mainnet) | ~$100-500 |
| Server (4 CPU, 8GB RAM) | ~$80-160 |
| Premium RPC (QuickNode/Alchemy) | ~$200-1000 |
| Monitoring (Datadog/NewRelic) | ~$50-200 |
| **Total** | **~$430-1860** |

---

## Support

For issues and questions:

- GitHub: https://github.com/bio-sol/relayer-aggregator-rust/issues
- Discord: https://discord.gg/bio-sol
- Email: support@bio-sol.com

---

**Last Updated**: 2026-02-18
**Version**: 1.0.0
