#!/bin/bash
cd ~/.cache/solana/v1.51
mkdir -p platform-tools
mv llvm rust version.md platform-tools/ 2>/dev/null || true
ls -la platform-tools/
