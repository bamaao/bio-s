@echo off
REM Quick start script for Rust Octane Relayer

echo ========================================
echo   Biø Octane Relayer (Rust) - Quick Start
echo ========================================
echo.

cd /d E:\solana_projects\bio-s\relayer-octane-rust

REM Check if .env exists
if not exist .env (
    echo [!] .env file not found, creating from template...
    copy .env.example .env
    echo [!] Please edit .env and set RELAYER_PRIVATE_KEY
    echo     Run: cargo run --bin genkey
    echo     Then copy the Secret Key (Base64) to .env
    pause
    exit /b 1
)

echo [✓] Environment configured
echo [✓] Starting Rust Octane Relayer on port 3000...
echo.
echo Server: http://localhost:3000
echo Health: http://localhost:3000/health
echo.
echo Press Ctrl+C to stop the server
echo.

set PORT=3000
cargo run --release --bin octane-server
