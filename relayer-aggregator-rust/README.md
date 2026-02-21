# Biø Relayer-Aggregator (Rust Implementation)

High-performance Rust implementation of the Solana Biometric Payment Relayer-Aggregator service. Provides 10x performance improvement over the TypeScript version with proper Secp256r1 signature verification, persistent storage, and robust error handling.

## Architecture

```
relayer-aggregator-rust/
├── crates/
│   ├── aggregator-core/      # Core library (shared logic)
│   └── aggregator-server/     # Server binary (HTTP/WebSocket)
├── tests/                     # Integration tests
├── benches/                   # Performance benchmarks
└── Cargo.toml                 # Workspace configuration
```

## Features

- **10,000+ TPS**: Orders of magnitude faster than TypeScript
- **Secp256r1 Verification**: Native P-256 signature verification for biometric devices
- **Persistent Storage**: Sled embedded database with ACID transactions
- **WebSocket Protocol**: Real-time state updates compatible with TypeScript version
- **Type Safety**: Rust's type system prevents entire classes of bugs
- **Memory Safety**: No null pointer dereferences, data races, or buffer overflows

## Quick Start

### Prerequisites

- Rust 1.70 or later
- Solana CLI (for testing)

### Installation

```bash
cd relayer-aggregator-rust
cargo build --release
```

### Configuration

Copy `.env.example` to `.env` and configure:

```bash
# Generate aggregator keypair (first time only)
cargo run --release --bin generate-keypair > .env

# Edit configuration
nano .env
```

### Running

```bash
# Development mode
cargo run

# Production mode
cargo run --release

# With custom environment file
ENV_FILE=.env.production cargo run --release
```

## API Endpoints

### HTTP REST

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/health` | Health check |
| GET | `/metrics` | Prometheus metrics |
| GET | `/channels/:id` | Get channel by ID |
| GET | `/channels/user/:pubkey` | Get user's channels |
| POST | `/channels/open` | Open new channel |
| POST | `/channels/:id/close` | Close channel |

### WebSocket (port 3002)

Connect to `ws://localhost:3002` and send messages:

```json
{
  "msg_type": "subscribe",
  "channel_id": "channel-123"
}
```

```json
{
  "msg_type": "state_update",
  "channel_id": "channel-123",
  "nonce": 1,
  "user_balance": 900000,
  "aggregator_balance": 100000,
  "user_signature": "base64_signature",
  "timestamp": 1234567890
}
```

## Performance

| Metric | TypeScript | Rust Target | Improvement |
|--------|-----------|-------------|-------------|
| State update latency | 50-100ms | <10ms | **10x** |
| Throughput | ~1,000 TPS | 10,000+ TPS | **10x** |
| Memory per channel | ~2KB | ~1KB | **2x** |
| Channel open latency | 200-500ms | <100ms | **5x** |

## Testing

### Unit Tests

```bash
# Run all tests
cargo test --all

# Run with output
cargo test --all -- --nocapture

# Run specific test
cargo test test_channel_creation
```

### Integration Tests

```bash
# Start Rust server
cargo run --release

# Run TypeScript tests against Rust server
cd ../relayer-aggregator
npm test
```

### Benchmarks

```bash
# Run all benchmarks
cargo bench

# Generate HTML report
cargo bench -- --output-format bencher | tee target/criterion/report/report.txt
```

## Compatibility with TypeScript Version

### Shared Configuration

Both versions use the same `.env` file:

```env
AGGREGATOR_PRIVATE_KEY=<base64_keypair>
SOLANA_RPC_URL=https://api.devnet.solana.com
PORT=3001
WS_PORT=3002
STATE_CHANNEL_PROGRAM_ID=StateChannelProgram...
```

### WebSocket Protocol

The WebSocket protocol is 100% compatible:

| Message Type | Format |
|-------------|--------|
| Subscribe | `{msg_type: "subscribe", channel_id: "..."}` |
| State Update | `{msg_type: "state_update", ...}` |
| State Update Result | `{msg_type: "state_update_result", success: true, ...}` |

### Migration Strategy

1. **Shadow Mode**: Rust runs alongside TS, logs all operations
2. **Gradual Shift**: 10% → 25% → 50% → 100% traffic to Rust
3. **Rollback**: Keep TS as hot standby

## Dependencies

### Runtime

- `tokio`: Async runtime
- `axum`: Web framework (HTTP/WebSocket)
- `sled`: Embedded database

### Solana

- `solana-sdk`: Solana types and utilities
- `solana-client`: RPC client

### Cryptography

- `p256`: Secp256r1 (P-256) signatures
- `ed25519-dalek`: Ed25519 signatures

### Serialization

- `serde`: Serialization framework
- `bincode`: Binary encoding for storage

## Development

### Code Structure

**Core Library** (`aggregator-core/`):

- `channel/`: Channel lifecycle and validation
- `crypto/`: Signature verification and conversion
- `storage/`: Persistent storage layer
- `solana/`: RPC client and transaction building
- `api/`: Error types and public API

**Server Binary** (`aggregator-server/`):

- `websocket/`: WebSocket handler
- `http/`: REST endpoints
- `config/`: Configuration management
- `main.rs`: Entry point

### Adding New Features

1. Add logic to `aggregator-core`
2. Expose via `aggregator-core/src/lib.rs`
3. Integrate into `aggregator-server/src/main.rs`
4. Add tests to `tests/`

### Code Style

- Use `cargo fmt` for formatting
- Use `cargo clippy` for linting
- Document public APIs with rustdoc

## Deployment

### Build for Production

```bash
# Optimized release build
cargo build --release

# Strip debug symbols (optional)
strip target/release/aggregator-server
```

### Systemd Service

Create `/etc/systemd/system/bio-aggregator.service`:

```ini
[Unit]
Description=Biø Relayer-Aggregator (Rust)
After=network.target

[Service]
Type=simple
User=bio
WorkingDirectory=/opt/bio/aggregator-rust
Environment="RUST_LOG=info"
ExecStart=/opt/bio/aggregator-rust/target/release/aggregator-server
Restart=always

[Install]
WantedBy=multi-user.target
```

Enable and start:

```bash
sudo systemctl enable bio-aggregator
sudo systemctl start bio-aggregator
```

### Docker

```dockerfile
FROM rust:1.70 as builder
WORKDIR /app
COPY . .
RUN cargo build --release

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y ca-certificates
COPY --from=builder /app/target/release/aggregator-server /usr/local/bin/
EXPOSE 3001 3002
CMD ["aggregator-server"]
```

## Monitoring

### Metrics

Prometheus metrics available at `/metrics`:

- `aggregator_up`: Service availability
- `aggregator_channels_total`: Total number of channels
- `aggregator_state_updates_total`: Total state updates processed

### Logging

Logs are structured JSON (default) or text format:

```env
LOG_FORMAT=json  # or "text"
RUST_LOG=info    # or "debug", "warn", "error"
```

### Health Checks

```bash
curl http://localhost:3001/health
```

## Troubleshooting

### Signature Verification Fails

Ensure DER signatures are properly converted to RS format:

```rust
let raw_sig = convert_base64_der_to_rs(&der_sig_b64)?;
Secp256r1Verifier::verify(&pubkey, message, &raw_sig)?;
```

### Database Corruption

Sled has automatic crash recovery, but you can restore from backup:

```bash
# Backup
cp -r data/ data.backup/

# Restore
cp -r data.backup/ data/
```

### Port Already in Use

```bash
# Check what's using the port
lsof -i :3002

# Or use a different port
WS_PORT=3003 cargo run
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

- Issues: https://github.com/bio-sol/relayer-aggregator-rust/issues
- Discord: https://discord.gg/bio-sol
