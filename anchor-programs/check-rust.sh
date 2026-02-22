#!/bin/bash
export PATH="$HOME/.local/share/solana/install/active_release/bin:$HOME/.cargo/bin:$PATH"
echo "System cargo:"
which cargo
cargo --version

echo ""
echo "Platform tools cargo:"
ls ~/.cache/solana/v1.51/platform-tools/rust/bin/
~/.cache/solana/v1.51/platform-tools/rust/bin/cargo --version 2>/dev/null || echo "not available"

echo ""
echo "Version info:"
cat ~/.cache/solana/v1.51/platform-tools/version.md
