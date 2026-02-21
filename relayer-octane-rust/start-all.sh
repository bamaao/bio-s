#!/bin/bash
# Biø Octane Relayer - Start both TypeScript and Rust versions

echo "╔══════════════════════════════════════════════════╗"
echo "║  Biø Octane Relayer - Starting All Services       ║"
echo "╚══════════════════════════════════════════════════╝"
echo ""

# Check if .env file exists
if [ ! -f .env ]; then
    echo "❌ Error: .env file not found!"
    echo "Please copy .env.example to .env and configure it:"
    echo "  cp .env.example .env"
    echo "  # Edit .env and set RELAYER_PRIVATE_KEY"
    exit 1
fi

# Load environment variables
export $(cat .env | grep -v '^#' | xargs)

echo "📋 Configuration:"
echo "   Solana RPC: ${SOLANA_RPC_URL:-https://api.devnet.solana.com}"
echo "   Port: ${PORT:-3000}"
echo ""

# Start TypeScript version
echo "🟦 Starting TypeScript Octane Relayer on port 3000..."
cd ../relayer-octane
PORT=3000 npm start &
TS_PID=$!
cd ../relayer-octane-rust
echo "   ✓ PID: $TS_PID"
sleep 2

# Start Rust version
echo ""
echo "🦀 Starting Rust Octane Relayer on port 3001..."
PORT=3001 cargo run &
RUST_PID=$!
echo "   ✓ PID: $RUST_PID"
sleep 2

echo ""
echo "╔══════════════════════════════════════════════════╗"
echo "║  Services Started!                               ║"
echo "╠══════════════════════════════════════════════════╣"
echo "║  TypeScript: http://localhost:3000/health       ║"
echo "║  Rust:       http://localhost:3001/health       ║"
echo "╠══════════════════════════════════════════════════╣"
echo "║  Test: npm test                                   ║"
echo "║  Stop: Ctrl+C or kill $TS_PID $RUST_PID        ║"
echo "╚══════════════════════════════════════════════════╝"
echo ""

# Wait for both processes
wait $TS_PID $RUST_PID
