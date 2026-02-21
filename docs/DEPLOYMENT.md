# Bio-S Deployment Guide

## 🚀 Production Deployment

This guide covers deploying Bio-S to Solana mainnet.

---

## ⚠️ Pre-Deployment Checklist

### Security Audit

- [ ] Complete external security audit (OtterSec, CertiK, etc.)
- [ ] Address all audit findings
- [ ] Run penetration testing
- [ ] Review and secure all private keys
- [ ] Set up proper secrets management

### Code Review

- [ ] All code reviewed by senior developers
- [ ] All tests passing (100% coverage on critical paths)
- [ ] Documentation complete
- [ ] Performance benchmarks met

### Infrastructure

- [ ] Production servers ready (relayers, aggregators)
- [ ] Monitoring and alerting configured
- [ ] Backup and disaster recovery plan
- [ ] Load testing completed (target: 10,000 TPS)

---

## 📋 Deployment Steps

### Phase 1: Smart Contract Deployment

#### 1. Build Programs

```bash
cd anchor-programs

# Clean build
anchor clean

# Build for mainnet
anchor build --verifiable
```

#### 2. Deploy to Mainnet

```bash
# Deploy biometric_pay
anchor deploy --provider.cluster mainnet -s biometric_pay

# Deploy state_channels
anchor deploy --provider.cluster mainnet -s state_channels
```

#### 3. Save Program IDs

After deployment, save the program IDs:
```
Biometric Pay: [YOUR_PROGRAM_ID]
State Channels: [YOUR_PROGRAM_ID]
```

Update `shared/constants.ts`:
```typescript
export const BIOMETRIC_PAY_PROGRAM_ID = new PublicKey(
  '[DEPLOYED_PROGRAM_ID]'
);
export const STATE_CHANNEL_PROGRAM_ID = new PublicKey(
  '[DEPLOYTED_PROGRAM_ID]'
);
```

#### 4. Verify Deployment

```bash
# Verify programs are deployed
solana program show [PROGRAM_ID] --url mainnet-beta
```

---

### Phase 2: Infrastructure Setup

#### 1. Server Requirements

**Minimum Specs:**
- CPU: 8 cores
- RAM: 32 GB
- Storage: 500 GB SSD
- Network: 1 Gbps
- OS: Ubuntu 22.04 LTS

#### 2. Deploy Octane Relayer

```bash
# Clone relayer code
git clone [your-repo]
cd bio-s/relayer-octane

# Install dependencies
npm install
npm run build

# Create production .env
cat > .env << EOF
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
RELAYER_PRIVATE_KEY=[base64_encoded_keypair]
PORT=3000
NODE_ENV=production
EOF

# Start with PM2
npm install -g pm2
pm2 start dist/server.js --name octane-relayer
pm2 save
pm2 startup
```

#### 3. Deploy Aggregator

```bash
cd relayer-aggregator

# Install and build
npm install
npm run build

# Create .env
cat > .env << EOF
AGGREGATOR_PRIVATE_KEY=[base64_encoded_keypair]
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
WS_PORT=3002
LOG_LEVEL=info
EOF

# Start service
pm2 start dist/server.js --name aggregator
pm2 save
pm2 startup
```

#### 4. Configure Nginx Reverse Proxy

```nginx
# /etc/nginx/sites-available/bio-s-aggregator
server {
    listen 443 ssl http2;
    server_name aggregator.bio-s.io;

    ssl_certificate /etc/ssl/certs/bio-s.crt;
    ssl_certificate_key /etc/ssl/private/bio-s.key;

    location / {
        proxy_pass http://localhost:3002;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

---

### Phase 3: Merchant Portal Deployment

#### 1. Build for Production

```bash
cd merchant-portal

# Install dependencies
npm ci

# Build application
npm run build

# Test build locally
npm start
```

#### 2. Deploy to Vercel/Netlify

**Option A: Vercel (Recommended)**
```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel --prod
```

**Option B: Self-Hosted (Docker)**
```bash
# Build Docker image
docker build -t bio-s-merchant .

# Run container
docker run -p 3000:3000 bio-s-merchant
```

#### 3. Configure Environment Variables

Set in hosting platform:
```env
NEXT_PUBLIC_MERCHANT_WALLET_ADDRESS=[your_wallet]
NEXT_PUBLIC_SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
NEXT_PUBLIC_USDC_MINT=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v
NEXT_PUBLIC_ENABLE_MAINNET=true
NEXT_PUBLIC_AGGREGATOR_ENDPOINT=wss://aggregator.bio-s.io
```

---

### Phase 4: Mobile App Deployment

#### 1. Build Release APK

```bash
cd mobile-app

# Install dependencies
npm ci

# Bundle release
cd android
./gradlew bundleRelease
```

#### 2. Upload to Play Store

1. Create developer account at [Google Play Console](https://play.google.com/console)
2. Create new application
3. Upload APK: `app/build/outputs/bundle/release/app-release.aab`
4. Complete store listing
5. Submit for review

#### 3. Configuration for Production

Update constants for mainnet:

```typescript
// shared/constants.ts
export const SOLANA_CLUSTER = 'mainnet';
export const RPC_ENDPOINT = 'https://api.mainnet-beta.solana.com';
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
```

---

## 🔐 Security Configuration

### 1. Environment Variables

Store sensitive data in environment variables, **NEVER** commit:

```env
# Never commit these!
PRIVATE_KEY=xxx
AGGREGATOR_KEY=xxx
RELAYER_KEY=xxx
DATABASE_URL=xxx
```

### 2. Secrets Management

**For Kubernetes:**
```bash
kubectl create secret generic bio-secrets \
  --from-literal=private-key=$(cat private-key.txt) \
  --from-literal=aggregator-key=$(cat aggregator-key.txt)
```

**For AWS:**
```bash
aws ssm put-parameter \
  --name /bio-s/prod/aggregator-key \
  --value $(cat aggregator-key.txt) \
  --type SecureString \
  --key-id alias/bio-s/aggregator
```

### 3. Key Rotation

**Schedule:**
- Relayer private key: Every 30 days
- Aggregator private key: Every 60 days

**Procedure:**
```bash
# Generate new keypair
solana-keygen new -o new-keypair.json

# Update service
# Update environment variable
# Restart service
pm2 restart octane-relayer
```

---

## 📊 Monitoring

### 1. Metrics Collection

Use Prometheus + Grafana:

**Install dependencies:**
```bash
npm install prom-client
```

**Instrument services:**
```typescript
import { Counter } from 'prom-client';

const paymentCounter = new Counter({
  name: 'bio_payments_total',
  help: 'Total number of payments processed',
});

paymentCounter.inc();
```

**Expose metrics endpoint:**
```typescript
app.get('/metrics', async (req, res) => {
  res.set('Content-Type', register.metrics.contentType);
  res.end(await register.metrics());
});
```

### 2. Logging

Use structured logging (JSON):

```typescript
import pino from 'pino';

const logger = pino({
  level: 'info',
  transport: {
    target: 'pino-pretty', // Development
  },
});

logger.info({
  event: 'payment',
  amount: '15.50',
  currency: 'USDC',
  channel: 'channel-123',
  timestamp: Date.now(),
});
```

**Production logging (use async transport):**
```typescript
import pino from 'pino';

const logger = pino({
  level: 'info',
  transport: {
    target: 'pino/file',
    options: { destination: './logs/app.log' },
  },
});
```

### 3. Alerting

Set up alerts for:

**Critical:**
- Service down
- Payment failure rate > 5%
- Balance invariant violations
- Private key exposure

**Warning:**
- High latency (>2s)
- Low channel balance
- Approaching rate limits

**Tools:**
- Sentry (error tracking)
- PagerDuty (on-call)
- CloudWatch (infrastructure)

---

## 🧪 Pre-Mainnet Testing

### 1. Deploy to Devnet First

```bash
# Deploy to devnet
anchor deploy --provider.cluster devnet

# Test with devnet USDC
SOLANA_CLUSTER=devnet npm test
```

### 2. Run Full Test Suite

```bash
# All tests
npm test

# Coverage report
npm run test:coverage

# Load test
npm run test:load
```

### 3. Beta Testing

- Invite beta testers
- Small amount limits ($100 max)
- Monitor for issues
- Collect feedback

---

## 🎛️ Mainnet Launch

### 1. Final Checklist

- [ ] Security audit completed
- [ ] All tests passing
- [ ] Load tested (10,000 TPS)
- [ ] Monitoring configured
- [ ] Secrets secured
- [ ] Backup plan tested
- [ ] Incident response plan ready

### 2. Launch Sequence

```bash
# 1. Deploy smart contracts (if not already)
anchor deploy --provider.cluster mainnet

# 2. Deploy infrastructure
./deploy-infrastructure.sh

# 3. Deploy merchant portal
vercel --prod

# 4. Submit mobile app to stores
# (Manual process via Play Console)
```

### 3. Post-Launch Monitoring

**First 24 hours:**
- Monitor all services closely
- Watch error rates
- Check payment success rate
- Monitor aggregator liquidity

**First Week:**
- Review all metrics
- Handle user reports
 Optimize based on data
- Tune parameters

---

## 🔄 Update Deployment

### Smart Contract Upgrade

```bash
cd anchor-programs

# Make changes
vim programs/...

# Test
anchor test

# Deploy upgrade
anchor upgrade [PROGRAM_ID] --program-name [PROGRAM_NAME]
```

### Backend Service Update

```bash
# Pull latest code
git pull origin main

# Install dependencies
npm ci

# Build
npm run build

# Restart service
pm2 restart [service-name]
```

### Mobile App Update

```bash
# Update version in package.json
npm version patch

# Build new release
cd android
./gradlew bundleRelease

# Upload to Play Store
```

---

## 🐛 Rollback Procedures

### If Smart Contract Fails

```bash
# Revert to previous version
anchor upgrade [PROGRAM_ID] --program-name [PROGRAM_NAME] --program-id [OLD_ID]
```

### If Backend Service Fails

```bash
# Revert to previous version
git checkout [previous-tag]
npm ci
npm run build
pm2 restart [service-name]
```

### If Mobile App Fails

```
1. Disable app in Play Store
2. Hotfix critical bugs
3. Release patch version
4. Re-enable in Play Store
```

---

## 📞 Support Contacts

### Deployment Issues

- DevOps: devops@bio-s.io
- Smart Contracts: contracts@bio-s.io
- Infrastructure: infra@bio-s.io

### Post-Launch Support

- 24/7 On-call rotation
- SLA: 99.9% uptime
- Response time: < 1 hour

---

## ✅ Final Verification

After deployment, verify:

```bash
# 1. Smart contracts
solana program show [PROGRAM_ID] --url mainnet-beta

# 2. Relayer
curl https://relayer.bio-s.io/health

# 3. Aggregator
wscat wss://aggregator.bio-s.io

# 4. Merchant portal
curl https://bio-s.io

# 5. Mobile app
# Download from Play Store and test
```

---

## 🎯 Success Metrics

Target metrics for mainnet:

- **Payment Success Rate:** > 99.9%
- **Transaction Latency:** P95 < 1.5s
- **Channel Payment Latency:** < 200ms
- **Uptime:** 99.9%
- **Error Rate:** < 0.1%

---

**Good luck!** 🚀

Remember: This involves real money. Test thoroughly and double-check everything!
