@echo off
REM Biø Octane Relayer - Start both TypeScript and Rust versions (Windows)

echo ╔══════════════════════════════════════════════════╗
echo ║  Biø Octane Relayer - Starting All Services       ║
echo ╚══════════════════════════════════════════════════╝
echo.

REM Check if .env file exists
if not exist .env (
    echo ❌ Error: .env file not found!
    echo Please copy .env.example to .env and configure it:
    echo   copy .env.example .env
    echo   # Edit .env and set RELAYER_PRIVATE_KEY
    exit /b 1
)

echo 📋 Configuration:
echo    Solana RPC: https://api.devnet.solana.com
echo    Ports: 3000 (TS), 3001 (Rust)
echo.

REM Start TypeScript version
echo 🟦 Starting TypeScript Octane Relayer on port 3000...
cd ..\relayer-octane
start "Octane TypeScript" cmd /c "set PORT=3000 && npm start"
cd ..\relayer-octane-rust
timeout /t 2 >nul

REM Start Rust version
echo.
echo 🦀 Starting Rust Octane Relayer on port 3001...
start "Octane Rust" cmd /c "set PORT=3001 && cargo run"
timeout /t 2 >nul

echo.
echo ╔══════════════════════════════════════════════════╗
echo ║  Services Started!                               ║
echo ╠══════════════════════════════════════════════════╣
echo ║  TypeScript: http://localhost:3000/health       ║
echo ║  Rust:       http://localhost:3001/health       ║
echo ╠══════════════════════════════════════════════════╣
echo ║  Test: npm test                                   ║
echo ║  Stop: Close the windows                         ║
echo ╚══════════════════════════════════════════════════╝
echo.
