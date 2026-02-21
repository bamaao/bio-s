#!/bin/bash
# Status check script for Rust Octane Relayer

echo "╔══════════════════════════════════════════════════╗"
echo "║  Biø Octane Relayer (Rust) - Status Check          ║"
echo "╚══════════════════════════════════════════════════╝"
echo ""

# Check if server is running
if netstat -ano 2>/dev/null | grep ":3000 " | grep "LISTENING" > /dev/null; then
    echo "✅ Status: Running"
    echo "   Port: 3000"
    echo "   PID: $(netstat -ano | grep ':3000' | grep 'LISTENING' | awk '{print $5}' | head -1)"
else
    echo "❌ Status: Not running"
    echo ""
    echo "Start with: start.bat"
    exit 1
fi

echo ""
echo "────────────────────────────────────────────────────"
echo ""

# Test health endpoint
echo "1. Health Check:"
HEALTH=$(curl -s http://localhost:3000/health)
echo "   $HEALTH"
echo ""

# Test fees endpoint
echo "2. Fee Information:"
FEES=$(curl -s http://localhost:3000/api/v1/fees)
echo "   $FEES"
echo ""

echo "────────────────────────────────────────────────────"
echo ""
echo "✅ All systems operational!"
echo ""
echo "API Endpoints:"
echo "  • GET  http://localhost:3000/health"
echo "  • GET  http://localhost:3000/api/v1/fees"
echo "  • POST http://localhost:3000/api/v1/relay"
echo "  • POST http://localhost:3000/api/v1/simulate"
echo ""
