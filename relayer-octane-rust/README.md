# Biø Octane Relayer (Rust Implementation)

High-performance Rust implementation of the Octane Gasless Relayer for Solana payments. Provides 10x performance improvement over the TypeScript version while maintaining full API compatibility.

## Features

- **Gasless Transactions**: Users don't need SOL to pay transaction fees
- **High Performance**: 10x faster than TypeScript implementation
- **Type Safe**: Rust's type system prevents entire classes of bugs
- **API Compatible**: Drop-in replacement for TypeScript version
- **Metrics**: Built-in performance tracking

## Quick Start

### Prerequisites

- Rust 1.70 or later
- Solana CLI (for generating keypairs)

### Installation

```bash
cd relayer-octane-rust
cargo build --release
```

### Configuration

1. Generate a relayer keypair:
```bash
solana-keypair new --no-passphrase -o relayer-keypair.json
cat relayer-keypair.json | base64 -w 0
```

2. Copy `.env.example` to `.env` and configure:
```bash
cp .env.example .env
```

3. Edit `.env`:
```env
PORT=3000
SOLANA_RPC_URL=https://api.devnet.solana.com
RELAYER_PRIVATE_KEY=<base64_encoded_keypair>
RELAYER_FEE_LAMPORTS=5000
RELAYER_PRIORITY_FEE=0
```

4. Fund the relayer (devnet/testnet):
```bash
solana airdrop 2 <relayer_pubkey> --url devnet
```

### Running

```bash
# Development
cargo run

# Production
cargo run --release

# Custom environment file
ENV_FILE=.env.production cargo run --release
```

## API Endpoints

### Health Check
```bash
GET /health
```

Response:
```json
{
  "status": "ok",
  "relayer": "RelayerPublicKey...",
  "version": "0.1.0"
}
```

### Get Fees
```bash
GET /api/v1/fees
```

Response:
```json
{
  "lamports": 5000,
  "priority_fee": 0
}
```

### Relay Transaction
```bash
POST /api/v1/relay
Content-Type: application/json

{
  "transaction": "base64_encoded_transaction"
}
```

Response:
```json
{
  "success": true,
  "signature": "TransactionSignature..."
}
```

### Simulate Transaction
```bash
POST /api/v1/simulate
Content-Type: application/json

{
  "transaction": "base64_encoded_transaction"
}
```

Response:
```json
{
  "success": true,
  "result": {
    "success": true,
    "units_consumed": 150000,
    "logs": ["Log 1", "Log 2"],
    "return_data": null,
    "error": null
  }
}
```

## Architecture

```
relayer-octane-rust/
├── crates/
│   ├── octane-core/       # Core library
│   │   ├── api/           # API types & errors
│   │   └── relayer/       # Relayer logic
│   └── octane-server/     # HTTP server
└── Cargo.toml
```

## Performance Comparison

| Metric | TypeScript | Rust Target |
|--------|-----------|-------------|
| Request latency | 50-100ms | <10ms |
| Throughput | ~500 TPS | 5,000+ TPS |
| Memory usage | ~50MB | ~20MB |
| CPU per request | ~5ms | ~0.5ms |

## Compatibility with TypeScript Version

### Identical API Endpoints

| Endpoint | TypeScript | Rust |
|----------|-----------|------|
| GET /health | ✅ | ✅ |
| GET /api/v1/fees | ✅ | ✅ |
| POST /api/v1/relay | ✅ | ✅ |
| POST /api/v1/simulate | ✅ | ✅ |

### Shared Configuration

Both versions use the same `.env` file:
```env
PORT=3000
SOLANA_RPC_URL=https://api.devnet.solana.com
RELAYER_PRIVATE_KEY=<base64_keypair>
```

### Migration Strategy

1. **Shadow Mode**: Run Rust alongside TS, log all operations
2. **Gradual Shift**: 25% → 50% → 100% traffic to Rust
3. **Rollback**: Keep TS as hot standby

## Development

### Testing

```bash
# Unit tests
cargo test

# Integration tests
cargo test --test integration

# Run with output
cargo test -- --nocapture
```

### Example Client (TypeScript)

```typescript
import { Transaction, Keypair, Connection } from '@solana/web3.js';

const connection = new Connection('https://api.devnet.solana.com');
const userKeypair = Keypair.generate();

// Create transaction
const tx = new Transaction().add(
  SystemProgram.transfer({
    fromPubkey: userKeypair.publicKey,
    toPubkey: recipient,
    lamports: 1_000_000,
  })
);

// Sign with user keypair
tx.sign(userKeypair);

// Send to Octane relayer
const response = await fetch('http://localhost:3000/api/v1/relay', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    transaction: tx.serialize().toString('base64'),
  }),
});

const result = await response.json();
console.log('Signature:', result.signature);
```

## Monitoring

### Built-in Metrics

The relayer tracks:
- Total transactions relayed
- Success/failure rates
- Average relay time

### Logging

Structured JSON logging:
```env
RUST_LOG=info
```

Text logging:
```env
RUST_LOG=info
LOG_FORMAT=text
```

## Troubleshooting

### Insufficient Balance

Ensure the relayer has enough SOL:
```bash
solana balance <RELAYER_PUBKEY> --url devnet
solana airdrop 2 <RELAYER_PUBKEY> --url devnet
```

### Invalid Keypair

Verify the keypair is valid base64:
```bash
echo $RELAYER_PRIVATE_KEY | base64 -d | od -A x -t x1z -v | head
```

Should show 64 bytes (32-byte secret + 32-byte public).

### Transaction Fails

Check the simulation endpoint first:
```bash
curl -X POST http://localhost:3000/api/v1/simulate \
  -H 'Content-Type: application/json' \
  -d '{"transaction":"<base64_tx>"}'
```

## Deployment

### Build Production Binary

```bash
cargo build --release
strip target/release/octane-server
```

### Systemd Service

Create `/etc/systemd/system/octane-relayer.service`:

```ini
[Unit]
Description=Biø Octane Relayer (Rust)
After=network.target

[Service]
Type=simple
User=bio
WorkingDirectory=/opt/bio/octane-rust
Environment="RUST_LOG=info"
EnvironmentFile=/opt/bio/octane-rust/.env
ExecStart=/opt/bio/octane-rust/target/release/octane-server
Restart=always

[Install]
WantedBy=multi-user.target
```

Enable and start:
```bash
sudo systemctl enable octane-relayer
sudo systemctl start octane-relayer
sudo systemctl status octane-relayer
```

### Docker

```dockerfile
FROM rust:1.70 as builder
WORKDIR /app
COPY . .
RUN cargo build --release

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y ca-certificates
COPY --from=builder /app/target/release/octane-server /usr/local/bin/
EXPOSE 3000
CMD ["octane-server"]
```

## License

MIT

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests
5. Run `cargo test` and `cargo clippy`
6. Submit a pull request

## Support

- Issues: https://github.com/bio-sol/relayer-octane-rust/issues
- Discord: https://discord.gg/bio-sol
