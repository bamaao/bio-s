# 🔔 Biø Notification Service

Real-time payment notification service for Biø merchants with WebSocket push and TTS voice announcements.

## Features

- **WebSocket Broadcasting**: Real-time payment notifications to connected merchants
- **Webhook Retry Logic**: Automatic retry with exponential backoff for failed webhooks
- **Transaction Confirmation**: Verifies payments on Solana before broadcasting
- **TTS Voice Announcements**: "收款成功，X USDC" for successful payments
- **CORS Support**: Cross-origin resource sharing for merchant portals

## Architecture

```
Solana → Helius Webhook → relayer-octane → notification-service → Merchant WebSocket → TTS
```

## Installation

```bash
cd notification-service
cargo build --release
```

## Configuration

Create a `.env` file from `.env.example`:

```bash
cp .env.example .env
```

Environment variables:

| Variable | Description | Default |
|----------|-------------|---------|
| `WS_PORT` | WebSocket server port | `4000` |
| `HOST` | Server host | `0.0.0.0` |
| `SOLANA_RPC_URL` | Solana RPC endpoint | `https://api.devnet.solana.com` |
| `HELIUS_WEBHOOK_URL` | Helius webhook URL (optional) | - |
| `HELIUS_API_KEY` | Helius API key (optional) | - |
| `WEBHOOK_MAX_RETRIES` | Max webhook retries | `3` |
| `WEBHOOK_TIMEOUT_SEC` | Webhook timeout (seconds) | `10` |

## Running

```bash
# Development
cargo run

# Production
cargo run --release
```

The service will start on `http://0.0.0.0:4000` (or your configured `HOST:WS_PORT`).

## API Endpoints

### Health Check
```
GET /health
```

### WebSocket Connection
```
WS /ws
```

Subscribe to payment notifications:

```json
{
  "action": "subscribe",
  "merchant": "merchant_public_key",
  "channels": ["payments"]
}
```

Response:
```json
{
  "action": "subscribed",
  "client_id": "uuid",
  "merchant": "merchant_public_key"
}
```

### Register Webhook
```
POST /api/v1/webhook
Content-Type: application/json

{
  "merchant": "merchant_public_key",
  "webhook_url": "https://your-merchant.com/webhook"
}
```

## Notification Format

Payment notification sent via WebSocket:

```json
{
  "id": "uuid",
  "type": "payment_success",
  "data": {
    "data_type": "payment",
    "data": {
      "transaction_signature": "signature",
      "amount": 1000000,
      "merchant": "merchant_public_key",
      "reference": "reference_account",
      "user": "user_public_key",
      "timestamp": 1234567890,
      "slot": 123456,
      "confirmation_status": "confirmed"
    }
  },
  "timestamp": 1234567890
}
```

## TTS Integration

The notification includes a TTS (Text-to-Speech) formatted message:

```rust
pub fn to_tts_message(&self) -> String {
    let amount = self.amount_usdc();
    if amount >= 1.0 {
        format!("收款成功，{:.2} USDC", amount)
    } else {
        format!("收款成功，{:.0} USDC", amount * 100.0)
    }
}
```

Example outputs:
- `收款成功，10.50 USDC` (≥ 1 USDC)
- `收款成功，50 USDC` (< 1 USDC, shown as cents)

## Integration with Relayer-Octane

To integrate notifications with the relayer-octane service:

1. After successful transaction relay, call the notification service:

```rust
let notification = notification_service.process_payment_notification(
    &signature,
    &merchant_pubkey,
    amount,
    &reference,
    &user_pubkey,
    slot,
).await?;
```

2. The notification service will:
   - Verify the transaction on Solana
   - Broadcast to connected WebSocket clients
   - Queue webhook deliveries with retry logic

## Testing

```bash
# Unit tests
cargo test

# Integration tests
cargo test --test integration_tests
```

## Development

```bash
# Run with debug logging
RUST_LOG=debug cargo run

# Fix warnings
cargo fix --lib -p notification-service
```

## License

MIT
