# 🚀 开发环境部署指南
# Development Environment Deployment Guide

## 🎯 适用于：开发人员

---

## 目录

1. [环境准备](#环境准备)
2. [智能合约部署](#智能合约部署)
3. [Rust 聚合商部署](#rust-聚合商部署)
4. [通知服务部署](#通知服务部署)
5. [移动应用配置](#移动应用配置)
6. [测试验证](#测试验证)

---

## 环境准备

### 系统要求

```yaml
操作系统:
  - Ubuntu 22.04 LTS (推荐)
  - macOS 13+ (开发)
  - Windows 11 + WSL2 (开发)

硬件要求:
  CPU: 4 核心以上
  RAM: 16GB 以上
  磁盘: 50GB SSD 以上

依赖工具:
  - Docker >= 20.10.0
  - Node.js >= 18.0.0
  - Rust >= 1.70.0
  - Solana CLI >= 1.16.0
  - Anchor >= 0.29.0
```

---

### 安装依赖

#### macOS

```bash
# 1. 安装 Homebrew
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# 2. 安装 Rust
brew install rust

# 3. 安装 Node.js
brew install node

# 4. 安装 Solana CLI
sh -c "$(curl -sSfL https://release.solana.com/v1.36/install)"
export PATH="/root/.local/share/solana/install/active_release/bin:$PATH"

# 5. 安装 Anchor
cargo install --git https://github.com/coral-xyz/anchor avm --locked --force
avm install latest
avm anchor latest

# 6. 安装 Docker
brew install --cask docker

# 7. 验证安装
rustc --version
node --version
solana --version
anchor --version
docker --version
```

---

#### Ubuntu

```bash
# 1. 更新系统
sudo apt update && sudo apt upgrade -y

# 2. 安装 Rust
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source $HOME/.cargo/env

# 3. 安装 Node.js
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt install -y nodejs

# 4. 安装 Solana CLI
sh -c "$(curl -sSfL https://release.solana.com/v1.36/install)"
export PATH="/root/.local/share/solana/install/active_release/bin:$PATH"

# 5. 安装 Anchor
cargo install --git https://github.com/coral-xyz/anchor avm --locked --force
avm install latest
avm anchor latest

# 6. 安装 Docker
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh
sudo usermod -aG docker $USER

# 7. 安装其他依赖
sudo apt install -y \
  build-essential \
  pkg-config \
  libssl-dev \
  clang \
  cmake \
  git
```

---

## 智能合约部署

### 1. 配置 Anchor

```bash
# 初始化 Anchor 项目
anchor init bio-pay-contracts

# 进入项目目录
cd bio-pay-contracts

# 配置 Anchor.toml
cat > Anchor.toml << EOF
[provider.cluster]
url = "https://api.devnet.solana.com"

[programs.mainnet]
state_channels = "STATE_CH1nProgram111111111111111111111111111"

[programs.devnet]
state_channels = "STATE_DEVnProgram11111111111111111111111111"

[registry]
url = "https://anchor.projectserum.com"

[features]
```

---

### 2. 部署到 Devnet

```bash
# 1. 构建合约
anchor build

# 2. 获取测试 SOL
solana airdrop 2

# 3. 部署合约
anchor deploy state_channels \
  --provider.cluster devnet \
  --program-name state_channels

# 输出示例:
# Deploying cluster: https://api.devnet.solana.com
# Upgrade authority: 7ui9j...BBB
# Deploying program "state_channels"...
# Program path: bio-pay-contracts/target/deploy/state_channels.so...
# Program Id: STATE_DEVnProgram11111111111111111111111111

# 4. 保存 Program ID
echo "STATE_CHANNEL_PROGRAM_ID=STATE_DEVnProgram11111111111111111111111111" >> .env
```

---

### 3. 验证部署

```bash
# 1. 查看程序信息
solana program show STATE_DEVnProgram11111111111111111111111111

# 2. 查看程序日志
solana logs STATE_DEVnProgram11111111111111111111111111

# 3. 测试合约功能
anchor test state_channels

# 输出示例:
# state_channels::tests::test_open_channel
# Running test...
# Test passed successfully
```

---

## Rust 聚合商部署

### 1. 克隆代码仓库

```bash
cd ~/projects
git clone https://github.com/bio-pay/relayer-aggregator-rust.git
cd relayer-aggregator-rust
```

---

### 2. 配置环境变量

```bash
# 创建 .env 文件
cat > .env << EOF
# Solana 配置
SOLANA_RPC_URL=https://api.devnet.solana.com
STATE_CHANNEL_PROGRAM_ID=STATE_DEVnProgram11111111111111111111111111

# 聚合商配置
AGGREGATOR_KEYPAIR=$(cat aggregator-keypair.json | base64)
AGGREGATOR_PUBKEY=$(solana-keygen pubkey aggregator-keypair.json)

# 服务器配置
PORT=3001
WS_PORT=3002
HOST=0.0.0.0

# 存储配置
STORAGE_PATH=/data/sled

# 日志配置
RUST_LOG=info
EOF
```

---

### 3. 生成聚合商密钥

```bash
# 生成新的 Ed25519 密钥对
solana-keygen new -o aggregator-keypair.json

# 查看公钥
solana-keygen pubkey aggregator-keypair.json

# 输出示例:
# aggregator_keypair.json: 保存私钥
# 公钥: 9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM

# ⚠️ 重要: 安全保存私钥，不要泄露！
```

---

### 4. 构建和运行

#### 使用 Cargo

```bash
# 构建项目
cargo build --release

# 运行聚合商
cargo run --release --bin aggregator

# 或使用环境变量
cargo run --release --bin aggregator \
  --port 3001 \
  --ws-port 3002
```

#### 使用 Docker

```bash
# 1. 构建镜像
docker build -t bio-pay/aggregator:dev .

# 2. 运行容器
docker run -d \
  --name aggregator \
  -p 3001:3001 \
  -p 3002:3002 \
  -v $(pwd)/data:/data \
  -e SOLANA_RPC_URL=https://api.devnet.solana.com \
  bio-pay/aggregator:dev

# 3. 查看日志
docker logs -f aggregator
```

---

### 5. 验证服务

```bash
# 1. 健康检查
curl http://localhost:3001/health

# 响应:
# {"status":"healthy","version":"2.0.0"}

# 2. 查看指标
curl http://localhost:3001/metrics

# 3. WebSocket 连接测试
wscat -c ws://localhost:3002

# 发送测试消息
{
  "msg_type": "ping",
  "data": {}
}
```

---

## 通知服务部署

### 1. 克隆代码仓库

```bash
cd ~/projects
git clone https://github.com/bio-pay/notification-service.git
cd notification-service
```

---

### 2. 配置服务

```bash
# 创建配置文件
cat > config.toml << EOF
[server]
host = "0.0.0.0"
port = 3003

[solana]
rpc_url = "https://api.devnet.solana.com"
ws_url = "wss://api.devnet.solana.com"

[websocket]
aggregator_url = "ws://localhost:3002"

[tts]
enabled = true
language = "zh-CN"
voice = "female"
EOF
```

---

### 3. 构建和运行

```bash
# 构建
cargo build --release

# 运行
cargo run --release --bin notification-service

# 使用 Docker
docker build -t bio-pay/notification:dev .
docker run -d \
  --name notification \
  -p 3003:3003 \
  bio-pay/notification:dev
```

---

### 4. 验证服务

```bash
# 健康检查
curl http://localhost:3003/health

# 测试 TTS
curl -X POST http://localhost:3003/tts \
  -H "Content-Type: application/json" \
  -d '{
    "text": "收款成功，35 USDC",
    "language": "zh-CN"
  }'
```

---

## 移动应用配置

### 1. 安装依赖

```bash
cd mobile-app

# 安装 npm 依赖
npm install

# iOS 依赖
cd ios && pod install && cd ..

# Android 依赖
# Android 依赖通过 npm 自动安装
```

---

### 2. 配置环境变量

```typescript
// 创建 .env.development
cat > .env.development << EOF
# Solana 配置
SOLANA_RPC_URL=https://api.devnet.solana.com
STATE_CHANNEL_PROGRAM_ID=STATE_DEVnProgram11111111111111111111111111

# 聚合商配置
DEFAULT_AGGREGATOR_ADDRESS=9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM
AGGREGATOR_WS_URL=ws://localhost:3002

# Octane 配置
OCTANE_RELAYER_URL=http://localhost:3001

# DEX 配置
JUPITER_API_URL=https://quote-api.jup.ag
RAYDIUM_API_URL=https://api.raydium.io
ORCA_API_URL=https://api.orca.so

# 设置
IS_DEVNET=true
ENABLE_DEBUG=true
EOF
```

---

### 3. 运行应用

#### iOS

```bash
# 安装 CocoaPods
cd ios && pod install

# 运行应用
npx react-native run-ios

# 或使用 Xcode
open ios/BioPay.xcworkspace
# 点击 Run 按钮
```

#### Android

```bash
# 启动模拟器
npx react-native run-android

# 或使用 Android Studio
open android/
# 点击 Run 按钮
```

---

### 4. 配置开发端口

```typescript
// metro.config.js
module.exports = {
  server: {
    port: 8081,
  },
};

// 启动 Metro
npm start

# 清除缓存
npm start -- --reset-cache
```

---

## 测试验证

### 1. 单元测试

```bash
# Rust 测试
cd relayer-aggregator-rust
cargo test

# Node.js 测试
cd mobile-app
npm test

# 输出示例:
# running 12 tests
# test result: ok. 12 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
```

---

### 2. 集成测试

```bash
# 启动测试环境
cd scripts
./start-test-env.sh

# 运行集成测试
./run-integration-tests.sh

# 测试场景:
# ✅ 状态通道开启和关闭
# ✅ 支付流程
# ✅ 挑战仲裁
# ✅ 通知服务
```

---

### 3. 端到端测试

```bash
# 测试完整支付流程
cd mobile-app
npm run test:e2e

# 测试场景:
# 1. 扫描测试商家二维码
# 2. 输入支付金额
# 3. 生物识别签名
# 4. 验证支付成功
# 5. 检查商家通知
```

---

## 开发工具

### 本地测试工具

```bash
# 1. 启动 Solana 测试验证器
solana-test-validator

# 2. 启动本地测试网
solana-test-validator &
TEST_VALIDATOR_PID=$!

# 3. 空投测试代币
solana airdrop 10

# 4. 创建测试代币账户
spl-token create-token \
  --url https://api.devnet.solana.com \
  --decimals 6 \
  --enable-fee-fee
```

---

### 日志和调试

```bash
# 查看聚合商日志
tail -f logs/aggregator.log

# 启用调试日志
RUST_LOG=debug cargo run --bin aggregator

# 查看移动应用日志
npx react-native log-ios
npx react-native log-android
```

---

## 快速启动脚本

### 一键启动所有服务

```bash
#!/bin/bash
# start-dev.sh

set -e

echo "🚀 Starting Biø Development Environment..."

# 1. 启动 Solana 测试验证器
echo "Starting Solana test validator..."
solana-test-validator &
TEST_VALIDATOR_PID=$!

# 2. 启动聚合商
echo "Starting Aggregator..."
cd relayer-aggregator-rust
cargo run --release --bin aggregator &
AGGREGATOR_PID=$!

# 3. 启动通知服务
echo "Starting Notification Service..."
cd ../notification-service
cargo run --release --bin notification-service &
NOTIFICATION_PID=$!

# 4. 等待服务启动
echo "Waiting for services to be ready..."
sleep 10

# 5. 健康检查
echo "Performing health checks..."
curl -f http://localhost:3001/health || exit 1
curl -f http://localhost:3003/health || exit 1

echo "✅ All services started successfully!"
echo ""
echo "Services:"
echo "  - Aggregator: http://localhost:3001"
echo "  - WebSocket: ws://localhost:3002"
echo "  - Notification: http://localhost:3003"
echo ""
echo "PIDs:"
echo "  - Test Validator: $TEST_VALIDATOR_PID"
echo "  - Aggregator: $AGGREGATOR_PID"
echo "  - Notification: $NOTIFICATION_PID"

# 保存 PID
echo $TEST_VALIDATOR_PID > /tmp/bio-pay-pids
echo $AGGREGATOR_PID >> /tmp/bio-pay-pids
echo $NOTIFICATION_PID >> /tmp/bio-pay-pids

echo "Run 'stop-dev.sh' to stop all services"
```

### 停止所有服务

```bash
#!/bin/bash
# stop-dev.sh

echo "🛑 Stopping Biø Development Environment..."

if [ -f /tmp/bio-pay-pids ]; then
  while read pid; do
    echo "Killing process $pid..."
    kill $pid 2>/dev/null || true
  done < /tmp/bio-pay-pids

  rm /tmp/bio-pay-pids
  echo "✅ All services stopped"
else
  echo "No services running"
fi
```

---

## 常见问题

### Q1: 端口被占用

```bash
# 查看占用端口的进程
lsof -i :3001
lsof -i :3002

# 杀死进程
kill -9 <PID>

# 或修改端口
PORT=4000 cargo run --bin aggregator
```

---

### Q2: Solana RPC 连接失败

```bash
# 测试 RPC 连接
curl -X POST https://api.devnet.solana.com \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}'

# 切换到备用 RPC
export SOLANA_RPC_URL=https://solana-devnet.genesysgo.com
```

---

### Q3: Anchor 部署失败

```bash
# 1. 检查 SOL 余额
solana balance

# 2. 空投更多 SOL
solana airdrop 2

# 3. 重新部署
anchor deploy state_channels --program-name state_channels

# 4. 如果失败，清理并重试
anchor clean
anchor build
anchor deploy state_channels --program-name state_channels
```

---

## 📚 相关文档

- **测试指南**: [TESTING_GUIDE.md](../TESTING_GUIDE.md)
- **API 文档**: [API_REFERENCE.md](../docs/API_REFERENCE.md)
- **故障排除**: [TROUBLESHOOTING.md](../MANUALS/TROUBLESHOOTING.md)

---

**版本**: 1.0.0
**更新日期**: 2026-02-18
**适用环境**: Devnet
