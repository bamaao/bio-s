# Bio-S API Documentation

## 📘 Table of Contents

- [Mobile Wallet API](#mobile-wallet-api)
- [Merchant Portal API](#merchant-portal-api)
- [Shared Utilities API](#shared-utilities-api)
- [Smart Contract API](#smart-contract-api)

---

## Mobile Wallet API

### Services

#### ChannelManager

Manages payment channels with aggregators.

```typescript
import { getChannelManager } from './services/channels/ChannelManager';

const channelManager = getChannelManager();
```

**Methods:**

##### `openChannel(config: ChannelConfig): Promise<ChannelOpenResult>`

Opens a new payment channel.

**Parameters:**
- `config.userAddress` (string) - User's wallet address
- `config.aggregatorAddress` (string) - Aggregator's address
- `config.initialBalance` (string) - Initial deposit amount
- `config.userPercentage` (number) - User's share (0-100)

**Returns:** `ChannelOpenResult`
- `channelAddress` (string) - Channel PDA address
- `channel` (Channel) - Channel object
- `signature` (string) - Transaction signature

**Example:**
```typescript
const result = await channelManager.openChannel({
  userAddress: 'user123',
  aggregatorAddress: 'agg456',
  initialBalance: '1000000',
  userPercentage: 100,
});
```

##### `updateChannel(channelId: string, amount: BigNumber, recipient: 'user' | 'aggregator'): Promise<ChannelUpdateResult>`

Updates channel state after payment.

**Parameters:**
- `channelId` (string) - Channel address
- `amount` (BigNumber) - Payment amount
- `recipient` - 'user' or 'aggregator'

**Returns:** `ChannelUpdateResult`
- `newNonce` (number) - New nonce value
- `userBalance` (string) - New user balance
- `aggregatorBalance` (string) - New aggregator balance
- `signature` (string) - Transaction signature

##### `getActiveChannels(): Channel[]`

Returns all active channels.

##### `getChannelUtilization(channelId: string): number`

Returns channel utilization percentage (0-100).

---

#### PasskeyService

Handles WebAuthn biometric authentication.

```typescript
import { getPasskeyService } from './services/biometric/PasskeyService';

const passkeyService = getPasskeyService();
```

**Methods:**

##### `register(username: string): Promise<PasskeyRegistrationResult>`

Registers a new passkey for the user.

**Parameters:**
- `username` (string) - User's display name

**Returns:** `PasskeyRegistrationResult`
- `credentialId` (string) - WebAuthn credential ID
- `publicKey` (Uint8Array) - Secp256r1 public key (64 bytes)
- `counter` (number) - Signature counter

##### `authenticate(message: Uint8Array, credentialId?: string): Promise<PasskeyAuthResult>`

Authenticates using biometric.

**Parameters:**
- `message` (Uint8Array) - Message to sign
- `credentialId` (string, optional) - Specific credential to use

**Returns:** `PasskeyAuthResult`
- `credentialId` (string) - Credential ID
- `signature` (Uint8Array) - 64-byte RS signature
- `authData` (Uint8Array) - Authenticator data
- `clientDataJSON` (string) - Client data JSON

---

#### PaymentValidator

Validates payments before processing.

```typescript
import { getPaymentValidator } from './services/payment/PaymentValidator';

const paymentValidator = getPaymentValidator();
```

**Methods:**

##### `validatePayment(params: PaymentValidationParams): Promise<ValidationResult>`

Validates payment parameters.

**Parameters:**
- `params.from` (string) - Sender address
- `params.to` (string) - Recipient address
- `params.amount` (BigNumber) - Payment amount
- `params.currency` (string) - Currency (e.g., 'USDC')
- `params.forceOnChain` (boolean, optional) - Force on-chain payment

**Returns:** `ValidationResult`
- `valid` (boolean) - Whether validation passed
- `error` (string, optional) - Error message
- `warning` (string, optional) - Warning message
- `useChannel` (boolean, optional) - Should use channel
- `channelId` (string, optional) - Recommended channel ID

---

### Utils

#### SolanaPayParser

Parses and validates Solana Pay URLs.

```typescript
import { parseSolanaPayURL, buildSolanaPayURL } from './utils/SolanaPayParser';
```

**Functions:**

##### `parseSolanaPayURL(url: string): ParseResult`

Parses a Solana Pay URL string.

**Parameters:**
- `url` (string) - Solana Pay URL (e.g., `solana:address?amount=10`)

**Returns:** `ParseResult`
- `success` (boolean) - Parse success
- `data` (SolanaPayURL, optional) - Parsed data
- `error` (string, optional) - Error message

**Example:**
```typescript
const result = parseSolanaPayURL('solana:merchant123?amount=15.50&reference=ref123');
if (result.success) {
  console.log(result.data.amount); // 15.50
  console.log(result.data.reference); // ref123
}
```

##### `buildSolanaPayURL(params): string`

Builds a Solana Pay URL string.

**Parameters:**
- `params.recipient` (string | PublicKey) - Recipient address
- `params.amount` (BigNumber | number | string) - Payment amount
- `params.reference` (string, optional) - Reference string
- `params.memo` (string, optional) - Memo
- `params.splToken` (string | PublicKey, optional) - SPL Token mint

**Returns:** (string) - Solana Pay URL

---

## Merchant Portal API

### Components

#### QRGenerator

Generates Solana Pay QR codes.

```typescript
import QRGenerator from '@/components/QRGenerator';

<QRGenerator amount={15.50} currency="USDC" />
```

**Props:**
- `amount` (number, optional) - Payment amount
- `currency` (string, default: 'USDC') - Currency code

---

#### PaymentList

Displays recent payments.

```typescript
import PaymentList from '@/components/PaymentList';

<PaymentList payments={payments} />
```

**Props:**
- `payments` (Payment[]) - Array of payment objects

---

### Services

#### ChannelListener

Listens for real-time channel payments via WebSocket.

```typescript
import { createChannelListener } from '@/services/ChannelListener';

const listener = createChannelListener({
  aggregatorEndpoint: 'ws://localhost:3002',
  merchantAddress: 'merchant-wallet-123',
  autoReconnect: true,
});

listener.on('payment', (event) => {
  console.log('Payment received:', event.data);
});

await listener.start();
```

---

## Shared Utilities API

### Signature Converter

**CRITICAL:** Converts DER signatures (from Passkey) to 64-byte RS format.

```typescript
import { convertDERtoRS, convertRStoDER, validateRSSignature } from '@shared/utils/sigConverter';

// Convert DER to RS
const rsSignature = convertDERtoRS(derSignature);

// Validate
const isValid = validateRSSignature(rsSignature);
```

### Amount Utilities

BigNumber.js wrapper for precise amount handling.

```typescript
import {
  createAmount,
  usdcToSmallestUnit,
  smallestUnitToUSDC,
  formatUSDCAmount
} from '@shared/utils/amount';

// Create amount
const amount = createAmount('100.50');

// Convert USDC to smallest units (6 decimals)
const units = usdcToSmallestUnit('1.5'); // 1500000n

// Format for display
const formatted = formatUSDCAmount(amount); // "$100.50"
```

---

## Smart Contract API

### Biometric Pay Program

**Program ID:** `BioPaymentProgram1111111111111111111111111`

#### Instructions

##### `initialize_user`

Initializes a user account.

**Accounts:**
- `user` (PDA) - User account to create
- `payer` (signer) - Payer for account creation
- `systemProgram` - System program

**Arguments:**
- `name` (string) - User's display name (max 32 bytes)

##### `process_payment`

Processes a biometric payment.

**Accounts:**
- `user` (PDA) - User account
- `user_authority` (unchecked) - User authority (must match stored)
- `user_token_account` - User's USDC token account
- `recipient_token_account` - Recipient's USDC token account
- `usdc_mint` - USDC mint account
- `token_program` - SPL Token program
- `authority` (signer) - Authority for the payment

**Arguments:**
- `amount` (u64) - Payment amount in smallest units
- `signature_r` ([u8; 32]) - R component of Secp256r1 signature
- `signature_s` ([u8; 32]) - S component of Secp256r1 signature
- `recovery_id` (u8) - Recovery ID (0 or 1)
- `message_hash` ([u8; 32]) - Hash of signed message

##### `verify_signature`

Standalone signature verification for testing.

**Accounts:**
- `authority` (signer) - Authority

**Arguments:**
- `public_key` ([u8; 64]) - Secp256r1 public key
- `signature_r` ([u8; 32]) - R component
- `signature_s` ([u8; 32]) - S component
- `message` (vec<u8>) - Message bytes

---

### State Channels Program

**Program ID:** `StateChannelProgram111111111111111111111111`

#### Instructions

##### `open_channel`

Opens a new payment channel.

**Accounts:**
- `channel` (PDA) - Channel account to create
- `user` (signer) - User opening the channel
- `aggregator` (unchecked) - Aggregator managing the channel
- `systemProgram` - System program

**Arguments:**
- `amount` (u64) - Initial deposit amount (in lamports)
- `user_percentage` (u8) - User's percentage (0-100)

##### `update_state`

Updates channel state off-chain.

**Accounts:**
- `channel` (PDA) - Channel to update
- `authority` (signer) - Authority

**Arguments:**
- `nonce` (u64) - New state nonce (must increase)
- `user_balance` (u64) - User's new balance
- `aggregator_balance` (u64) - Aggregator's new balance
- `user_signature` (vec<u8>) - User's Secp256r1 signature
- `aggregator_signature` (vec<u8>) - Aggregator's Ed25519 signature

##### `close_channel`

Initiates channel closure and starts challenge period.

**Accounts:**
- `channel` (PDA) - Channel to close
- `user` (signer) - User or aggregator
- `aggregator` (signer) - User or aggregator

##### `settle_channel`

Settles channel after challenge period expires.

**Accounts:**
- `channel` (PDA) - Channel to settle
- `user` (account) - User receiving funds
- `aggregator` (account) - Aggregator receiving funds
- `systemProgram` - System program

##### `force_settle`

Allows merchant to bypass aggregator and settle.

**Accounts:**
- `channel` (PDA) - Channel to settle
- `merchant` (signer) - Merchant submitting settlement

**Arguments:**
- `nonce` (u64) - State nonce being settled
- `user_balance` (u64) - User's balance at this nonce
- `aggregator_balance` (u64) - Aggregator's balance at this nonce
- `user_signature` (vec<u8>) - User's signature
- `aggregator_intent` (vec<u8>) - Aggregator's intent

---

## Data Types

### Channel

```typescript
interface Channel {
  channelId: string;
  user: string;
  aggregator: string;
  balanceLamports: string;  // BigNumber as string
  userBalance: string;       // BigNumber as string
  aggregatorBalance: string; // BigNumber as string
  nonce: number;
  status: ChannelStatus;
  challengeDeadline?: number;
  createdAt: number;
  lastUpdated: number;
}
```

### ChannelStatus

```typescript
enum ChannelStatus {
  OPENING = 'OPENING',
  OPEN = 'OPEN',
  UPDATING = 'UPDATING',
  CLOSING = 'CLOSING',
  CLOSED = 'CLOSED',
  CHALLENGE = 'CHALLENGE',
}
```

### Payment

```typescript
interface Payment {
  id: string;
  from: string;
  amount: string;  // BigNumber as string
  currency: string;
  type: 'onchain' | 'offchain_channel' | 'offchain_session';
  status: 'pending' | 'confirmed' | 'failed' | 'settled';
  reference?: string;
  memo?: string;
  confirmedAt?: number;
  createdAt: number;
}
```

---

## Error Codes

### BioPayError

| Code | Description |
|------|-------------|
| `InvalidSignature` | Invalid Secp256r1 signature |
| `SignatureVerificationFailed` | Signature verification failed |
| `InsufficientBalance` | Insufficient USDC balance |
| `InvalidAmount` | Invalid amount |
| `UserNotInitialized` | User account not initialized |
| `InvalidPublicKey` | Invalid public key format |
| `InvalidRecoveryId` | Invalid recovery ID |
| `UserDisabled` | User account is disabled |
| `DailyLimitExceeded` | Daily payment limit exceeded |
| `InvalidTokenMint` | Invalid token mint |
| `InvalidRecipient` | Invalid recipient |
| `TransferFailed` | Transfer failed |
| `MissingSignature` | Missing required signature |
| `MessageHashMismatch` | Message hash mismatch |
| `InvalidMessageFormat` | Invalid message format |

### ChannelError

| Code | Description |
|------|-------------|
| `ChannelAlreadyExists` | Channel already exists |
| `ChannelNotFound` | Channel not found |
| `ChannelNotOpen` | Channel is not open |
| `ChannelClosed` | Channel is closed |
| `ChannelInChallenge` | Channel is in challenge period |
| `InvalidNonce` | Invalid nonce |
| `NonceMustIncrease` | Nonce must increase |
| `BalanceInvariantBroken` | Balance invariant broken |
| `InsufficientBalance` | Insufficient channel balance |
| `InvalidSignature` | Invalid signature |
| `InvalidUserSignature` | Invalid user signature |
| `InvalidAggregatorSignature` | Invalid aggregator signature |
| `ChallengePeriodNotExpired` | Challenge period not expired |
| `NotInChallengePeriod` | Not in challenge period |
| `Unauthorized` | Unauthorized access |
| `InvalidAmount` | Invalid amount |
| `InvalidPercentage` | Invalid percentage |
| `ChannelExpired` | Channel expired |
| `StateRollback` | State rollback detected |
| `DuplicateChallenge` | Duplicate challenge |
| `InvalidEvidence` | Invalid evidence |
| `InsufficientLiquidity` | Liquidity buffer insufficient |

---

## WebSocket Events

### Channel Listener Events

#### `payment`

Emitted when a payment is received.

```typescript
{
  type: 'payment',
  data: {
    channelId: string;
    from: string;
    to: string;
    amount: string;
    currency: string;
    nonce: number;
    userSignature: string;
    aggregatorSignature?: string;
    timestamp: number;
    reference?: string;
  }
}
```

#### `confirmation`

Emitted when payment is confirmed.

```typescript
{
  type: 'confirmation',
  data: {
    channelId: string;
    nonce: number;
    signature: string;
    timestamp: number;
  }
}
```

#### `connected`

Emitted when WebSocket connects.

#### `disconnected`

Emitted when WebSocket disconnects.

---

## Constants

```typescript
import {
  USDC_MINT_DEVNET,
  USDC_MINT_MAINNET,
  OCTANE_RELAYER_ENDPOINT,
  CHANNEL_LAMPORTS,
  CHALLENGE_PERIOD_MS,
  SESSION_KEY_VALIDITY_MS,
} from '@shared/constants';

// Solana Network
export const SOLANA_CLUSTER = 'devnet';
export const RPC_ENDPOINT = 'https://api.devnet.solana.com';

// USDC
export const USDC_MINT = 'Gh9ZwEmdLJ8DekKTrtvTZuUi69yhA3qR1EoQMmmmQ9rR';
export const USDC_DECIMALS = 6;

// Channel Settings
export const CHALLENGE_PERIOD_MS = 24 * 60 * 60 * 1000; // 24 hours
export const AUTO_SETTLE_DAYS = 7;

// Session Keys
export const SESSION_KEY_VALIDITY_MS = 24 * 60 * 60 * 1000; // 24 hours
export const SESSION_KEY_LIMIT_DEFAULT = 50000000; // 50 USDC
```

---

## Code Examples

### Complete Payment Flow

```typescript
import { parseSolanaPayURL } from '@shared/utils/SolanaPayParser';
import { getPasskeyService } from './services/biometric/PasskeyService';
import { getChannelManager } from './services/channels/ChannelManager';

async function processPayment(qrData: string) {
  // 1. Parse QR code
  const parseResult = parseSolanaPayURL(qrData);
  if (!parseResult.success) {
    throw new Error(parseResult.error);
  }

  const { recipient, amount, reference } = parseResult.data!;

  // 2. Get channel manager
  const channelManager = getChannelManager();
  const activeChannels = channelManager.getActiveChannels();

  // 3. Find best channel
  const bestChannel = findBestChannelForPayment(amount, activeChannels);

  if (bestChannel) {
    // Use state channel
    const result = await channelManager.updateChannel(
      bestChannel.channelId,
      amount,
      'aggregator'
    );

    console.log('Channel payment complete:', result.signature);
  } else {
    // Fallback to on-chain
    const passkeyService = getPasskeyService();
    const authResult = await passkeyService.authenticate(
      createPaymentMessage(recipient, amount)
    );

    const signature = convertDERtoRS(authResult.signature);

    // Send transaction...
  }
}
```

---

For more details, see:
- [README.md](./README.md) - Project overview
- [DEVELOPER_GUIDE.md](./DEVELOPER_GUIDE.md) - Development setup
- [DEPLOYMENT.md](./DEPLOYMENT.md) - Deployment guide
