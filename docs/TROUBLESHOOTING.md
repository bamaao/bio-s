# Bio-S Troubleshooting Guide

## 🔧 Common Issues and Solutions

---

## 📱 Mobile App Issues

### Issue: App Crashes on Launch

**Symptoms:**
- App crashes immediately after opening
- White screen
- "Unfortunately, Bio-S has stopped"

**Solutions:**

1. **Clear Metro cache:**
   ```bash
   cd mobile-app
   npx react-native start --reset-cache
   ```

2. **Clear Android build:**
   ```bash
   cd android
   ./gradlew clean
   ./gradlew assembleDebug
   ```

3. **Check dependencies:**
   ```bash
   npm install
   ```

4. **Check logs:**
   ```bash
   adb logcat | grep -i react-native
   adb logcat | grep -i bio
   ```

---

### Issue: Biometric Authentication Fails

**Symptoms:**
- "Biometric authentication failed"
- "Passkey not available"
- Fingerprint scanner doesn't open

**Solutions:**

1. **Check Passkey availability:**
   ```typescript
   import PasskeyService from './services/biometric/PasskeyService';

   const available = await PasskeyService.canAuthenticate();
   console.log('Passkey available:', available);
   ```

2. **Verify device supports biometrics:**
   - Android: Settings → Security → Fingerprint
   - Ensure at least one fingerprint enrolled

3 **Check permissions:**
   ```xml
   <!-- AndroidManifest.xml -->
   <uses-permission android:name="android.permission.USE_BIOMETRIC" />
   ```

4 **Test WebAuthn in browser:**
   - Open Chrome/Edge
   - Go to: chrome://webauthn-internals

---

### Issue: QR Scanner Not Working

**Symptoms:**
- Camera shows black screen
- "Camera permission denied"
   ```
   ```bash
   adb shell pm grant [package] android.permission.CAMERA
   ```

2. **Check expo-barcode-scanner:**
   ```typescript
   import { BarCodeScanner } from 'expo-barcode-scanner';

   const { status } = await BarCodeScanner.requestPermissionsAsync();
   console.log('Permission status:', status);
   ```

3. **Reinstall app:**
   ```bash
   adb uninstall [package]
   npx react-native run-android
   ```

---

### Issue: Payment Confirmation Shows Wrong Amount

**Symptoms:**
- Amount displayed is incorrect
- Currency is wrong
- Recipient address is truncated

**Solutions:**

1. **Check Solana Pay parser:**
   ```typescript
   import { parseSolanaPayURL } from '@shared/utils/SolanaPayParser';

   const result = parseSolanaPayURL(url);
   console.log('Parsed amount:', result.data?.amount);
   console.log('Parsed currency:', result.data?.currency);
   ```

2. **Verify BigNumber precision:**
   ```typescript
   const amount = new BigNumber('15.50');
   console.log('Amount:', amount.toFixed()); // Should be '15.50'
   ```

3. **Check USDC decimals (6):**
   ```typescript
   const smallestUnit = usdcToSmallestUnit('1.5');
   console.log('Smallest units:', smallestUnit); // Should be 1500000n
   ```

---

## 🔌 Backend Issues

### Issue: Aggregator WebSocket Disconnects

**Symptoms:**
- "Disconnected from aggregator" error
- Real-time payments not showing
   - `ss -tunlp`
   - Check firewall rules allow port 3002

2. **Check aggregator health:**
   ```bash
   curl http://localhost:3002/health
   ```

3. **Restart aggregator:**
   ```bash
   pm2 restart aggregator
   ```

4. **Check WebSocket URL:**
   ```typescript
   const wsUrl = aggregatorEndpoint.replace('http', 'ws');
   console.log('WebSocket URL:', wsUrl);
   ```

---

### Issue: Octane Relayer Returns Error

**Symptoms:**
- "Relay failed"
- "Insufficient funds"
- Transaction timeout

**Solutions:**

1. **Check relayer balance:**
   ```bash
   solana balance [RELAYER_ADDRESS]
   ```

2. **Verify relayer is running:**
   ```bash
   curl http://localhost:3000/health
   ```

3. **Check relayer logs:**
   ```bash
   pm2 logs octane-relayer --lines 100
   ```

4. **Test transaction simulation:**
   ```bash
   curl -X POST http://localhost:3000/api/v1/simulate \
     -H "Content-Type: application/json" \
     -d '{"transaction": "[base64_tx]"}'
   ```

---

### Issue: Channel Balance Invariant Broken

**Symptoms:**
- "Balance invariant violation" error
- Channel cannot be updated
- State rollback detected

**Solutions:**

1. **Debug channel state:**
   ```typescript
   const channel = channelManager.getChannel(channelId);
   const userBalance = new BigNumber(channel.userBalance);
   const aggregatorBalance = new BigNumber(channel.aggregatorBalance);
   const total = new BigNumber(channel.balanceLamports);

   console.log({
     userBalance: userBalance.toFixed(),
     aggregatorBalance: aggregatorBalance.toFixed(),
     total: total.toFixed(),
     sum: userBalance.plus(aggregatorBalance).toFixed(),
     invariantHolds: userBalance.plus(aggregatorBalance).isEqualTo(total),
   });
   ```

2. **Check for race conditions:**
   - Ensure atomic updates
   - Use proper mutex locks in aggregator

3. **Verify calculation logic:**
   ```bash
   cd shared
   npm test -- channel-logic.test.ts
   ```

---

## 💼 Merchant Portal Issues

### Issue: Payments Not Showing

**Symptoms:**
- Payment completed but not visible
- WebSocket not receiving events
   - Click lock icon in address bar
   - Allow site permissions

2. **Check WebSocket connection:**
   ```javascript
   const listener = createChannelListener(config);
   listener.on('disconnected', () => {
     console.error('WebSocket disconnected');
   });
   await listener.start();
   ```

3. **Verify aggregator endpoint:**
   ```env
   NEXT_PUBLIC_AGGREGATOR_ENDPOINT=wss://aggregator.bio-s.io
   ```

4. **Check browser console for errors:**
   - Open DevTools (F12)
   - Check Console tab
   - Look for WebSocket connection errors

---

### Issue: QR Code Not Scannable

**Symptoms:**
- "Invalid QR code" when scanning
- QR code displays incorrectly

**Solutions:**

1. **Verify QR code format:**
   ```typescript
   import { buildSolanaPayURL } from '@shared/utils/SolanaPayParser';

   const url = buildSolanaPayURL({
     recipient: merchantWallet,
     amount: '15.50',
     currency: 'USDC',
     reference: 'ref-123',
   });

   console.log('Solana Pay URL:', url);
   ```

2. **Check QR code size:**
   - Don't add too much data
   - Keep reference short (< 64 chars)

3. **Test QR code:**
   - Use QR code validator app
   - Should start with `solana:`

---

## 🔐 Smart Contract Issues

### Issue: Transaction Fails with "Invalid Signature"

**Symptoms:**
   ```

2. **Check DER to RS conversion:**
   ```typescript
   import { convertDERtoRS } from '@shared/utils/sigConverter';

   const rsSignature = convertDERtoRS(derSignature);
   console.log('RS signature length:', rsSignature.length); // Must be 64
   console.log('RS signature:', rsSignature);
   ```

3. **Verify message hash:**
   ```typescript
   // Ensure message hash matches what was signed
   const message = createPaymentMessage(from, to, amount, nonce);
   ```

---

### Issue: "Channel Already Exists"

**Symptoms:**
- Cannot open channel for same user/aggregator pair
- Error even after closing channel

**Solutions:**

1. **Wait for settle period:**
   - Channels take 24 hours to close after challenge period
   - Cannot reuse address until fully settled

2. **Use different nonce:**
   ```rust
   // For opening new channel with different nonce
   seeds = [
     b"channel",
     user_pubkey.as_ref(),
     aggregator_pubkey.as_ref(),
     &new_nonce.to_le_bytes(), // Use different nonce
   ]
   ```

3. **Check channel status:**
   ```typescript
   const channel = await program.account.channel.fetch(channelPda);
   console.log('Channel status:', channel.status);
   ```

---

## 🧪 Testing Issues

### Issue: Tests Failing Locally

**Symptoms:**
- Tests pass on CI but fail locally
- Different behavior across machines

**Solutions:**

1. **Clean all build artifacts:**
   ```bash
   cd anchor-programs
   anchor clean
   anchor build
   anchor test
   ```

2. **Reset local validator:**
   ```bash
   solana-test-validator
   ```

3. **Clear caches:**
   ```bash
   rm -r node_modules
   npm install
   ```

---

### Issue: Coverage Report Missing Files

**Symptoms:**
- Coverage shows 0% for some files
- Files not being tracked

**Solutions:**

1. **Check Jest configuration:**
   ```javascript
   // jest.config.js
   collectCoverageFrom: [
     'src/**/*.{ts,tsx}',
     '!src/**/*.d.ts',
   ],
   ```

2. **Run tests with coverage:**
   ```bash
   npm test -- --coverage
   ```

3. **Check exclusion patterns:**
   - Files in `**/node_modules/**` are ignored
   - Type definition files (*.d.ts) are ignored

---

## 📊 Performance Issues

### Issue: Slow Payment Confirmation

**Symptoms:**
- Payment takes > 5 seconds
- UI freezes during processing

**Solutions:**

1. **Profile payment flow:**
   ```typescript
   const start = Date.now();
   await processPayment(params);
   console.log('Payment time:', Date.now() - start, 'ms');
   ```

2. **Check RPC endpoint:**
   ```typescript
   // Use fast RPC
   const connection = new Connection('https://rpc.ankr.com/solana');
   ```

3. **Use gasless relayer:**
   - Octane relayer is faster than direct RPC
   - Reduces confirmation time

4. **Optimize state channel usage:**
   - Use channels for micro-payments (< $100)
   - Batch larger payments

---

### Issue: High Memory Usage

**Symptoms:**
- App crashes with OOM
- Slow performance

**Solutions:**

1. **Check for memory leaks:**
   ```typescript
   // Clean up listeners
   useEffect(() => {
     const listener = createChannelListener(config);
     return () => {
       listener.destroy(); // Important!
     };
   }, []);
   ```

2. **Limit cache size:**
   ```typescript
   const MAX_CACHE_SIZE = 100;
   // Implement LRU cache
   ```

3. **Clean up periodically:**
   ```typescript
   // Clear old data
   channelManager.cleanupExpiredChannels();
   ```

---

## 🔍 Debugging Tips

### Enable Verbose Logging

**Mobile App:**
```typescript
// In development, enable detailed logging
if (__DEV__) {
  console.log('[ChannelManager] Opening channel:', config);
  console.log('[ChannelManager] Result:', result);
}
```

**Backend:**
```bash
# Set log level
export LOG_LEVEL=debug

# View logs
pm2 logs [service-name] --lines 100
```

### Use Browser DevTools

**React DevTools:**
1. Shake device to open menu
2. Click "Debug"
3. Open Chrome DevTools on computer

**Network Debugging:**
- Check Network tab in DevTools
- Filter by WebSocket
- Inspect payloads

---

## 📞 Getting Help

### Where to Get Help

1. **Documentation:**
   - [API Documentation](./API.md)
   - [Developer Guide](./DEVELOPER_GUIDE.md)
   - [README](../README.md)

2. **Community:**
   - GitHub Issues: [Create issue](https://github.com/your-org/bio-s/issues)
   - Discord: [Join our Discord](https://discord.gg/bio-s)
   - Email: support@bio-s.io

3. **Enterprise Support:**
   - Email: enterprise@bio-s.io
   - SLA available

### Reporting Issues

When reporting issues, include:

1. **Environment:**
   - Platform (iOS/Android)
   - OS version
   - App version

2. **Steps to reproduce:**
   - What you were doing
   - Expected vs actual outcome

3. **Error messages:**
   - Full error stack trace
   - Console logs
   - Screenshots

4. **Context:**
   - Your wallet address (first 8 chars)
   - Transaction signature (if applicable)
   - Channel ID (if applicable)

---

## 🚨 Emergency Procedures

### Critical System Failure

**If payments are failing:**

1. **Switch to manual mode:**
   - Disable automatic channel usage
   - Use on-chain payments only

2. **Check aggregator status:**
   ```bash
   curl http://aggregator.bio-s.io/health
   ```

3. **Check Solana status:**
   ```bash
   solana cluster-version
   ```

4. **Incident response:**
   - Notify on-call engineer
   - Create incident report
   - Monitor status

### Security Incident

**If private key exposure:**

1. **Immediately:**
   - Stop all services
   - Revoke exposed keys
   - Move funds to new wallet

2. **Post-incident:**
   - Generate new keypairs
   - Update deployment
   - Conduct security review
   - File incident report

---

## ✅ Pre-Deployment Checklist

Before deploying to mainnet, verify:

- [ ] All tests passing (100% on critical paths)
- [ ] Security audit completed
- [ ] Load tested (10,000 TPS)
- [ ] Monitoring configured
- [ ] Backups tested
- [ ] Incident response plan ready
- [ ] Team trained on procedures

---

## 🔗 Useful Resources

- [Solana Status Page](https://status.solana.com/)
- [Anchor Discord](https://anchor.so/discord)
- [Solana Stack Exchange](https://solana.stackexchange.com/)

---

**Remember:** When in doubt, log everything! 📝
