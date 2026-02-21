# 🛠️ 开发者操作手册
# Developer Operations Manual

## 🎯 适用于：开发者、集成工程师

---

## 目录

1. [快速开始](#快速开始)
2. [SDK 集成](#sdk-集成)
3. [API 参考](#api-参考)
4. [Webhook 集成](#webhook-集成)
5. [测试工具](#测试工具)
6. [最佳实践](#最佳实践)
7. [常见问题](#常见问题)

---

## 快速开始

### 环境要求

```
开发环境:
- Node.js >= 18.0.0
- Rust >= 1.70.0
- Solana CLI >= 1.16.0
- Docker >= 20.10.0

推荐 IDE:
- VSCode + Rust/TypeScript 插件
- IntelliJ IDEA + Rust 插件
```

### 安装 SDK

```bash
# TypeScript/JavaScript SDK
npm install @bio-pay/sdk

# Rust SDK (客户端)
cargo install bio-pay-cli

# Python SDK
pip install bio-pay-sdk
```

---

## SDK 集成

### TypeScript SDK

#### 初始化

```typescript
import { BioPayClient } from '@bio-pay/sdk';

// 初始化客户端
const client = new BioPayClient({
  apiKey: process.env.BIO_PAY_API_KEY,
  environment: 'devnet', // or 'mainnet'
  rpcUrl: 'https://api.devnet.solana.com',
});
```

#### 扫码支付

```typescript
import { parseSolanaPayURL } from '@bio-pay/sdk';

// 解析二维码
const qrData = 'solana-pay:merchant...?amount=5000000&reference=ref123&memo=agg_abc';
const paymentRequest = parseSolanaPayURL(qrData);

// 执行支付
const result = await client.executePayment({
  merchantAddress: paymentRequest.recipient,
  amount: paymentRequest.amount,
  currency: 'USDC',
  reference: paymentRequest.reference,
  aggregatorAddress: paymentRequest.memo,
});

console.log('Payment successful:', result.signature);
```

#### 监听支付事件

```typescript
// 监听支付确认
client.on('payment.confirmed', (payment) => {
  console.log('Payment confirmed:', payment);

  // 处理支付确认
  updateOrderStatus(payment.reference, 'paid');
});

// 监听支付失败
client.on('payment.failed', (error) => {
  console.error('Payment failed:', error);

  // 处理支付失败
  handlePaymentFailure(error);
});
```

---

### Rust SDK

#### Cargo.toml

```toml
[dependencies]
bio-pay-sdk = "0.2.0"
solana-sdk = "1.17"
tokio = { version = "1.35", features = ["full"] }
```

#### 示例代码

```rust
use bio_pay_sdk::{BioPayClient, PaymentConfig};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // 初始化客户端
    let client = BioPayClient::new(
        std::env::var("BIO_PAY_API_KEY")?,
        "https://api.devnet.solana.com",
    )?;

    // 创建支付配置
    let config = PaymentConfig {
        recipient: "merchant_pubkey".to_string(),
        amount: 5_000_000, // 5 USDC
        currency: "USDC".to_string(),
        reference: Some("ref_123".to_string()),
        aggregator: Some("agg_abc".to_string()),
    };

    // 执行支付
    let result = client.execute_payment(config).await?;

    println!("Payment successful: {}", result.signature);

    Ok(())
}
```

---

### Python SDK

#### 安装

```bash
pip install bio-pay-sdk
```

#### 示例代码

```python
from bio_pay import BioPayClient
import os

# 初始化客户端
client = BioPayClient(
    api_key=os.environ['BIO_PAY_API_KEY'],
    environment='devnet'
)

# 执行支付
result = client.execute_payment({
    'merchant_address': 'merchant_pubkey',
    'amount': 5_000_000,  # 5 USDC
    'currency': 'USDC',
    'reference': 'ref_123',
    'aggregator_address': 'agg_abc'
})

print(f"Payment successful: {result.signature}")
```

---

## API 参考

### REST API

#### 基础信息

```
Base URL: https://api.bio-pay.io/v1
认证方式: Bearer Token
Content-Type: application/json
```

#### 创建支付

```http
POST /payments

Headers:
  Authorization: Bearer YOUR_API_KEY
  Content-Type: application/json

Request Body:
{
  "merchant_address": "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM",
  "amount": 5000000,
  "currency": "USDC",
  "reference": "ref_20260218_abc123",
  "aggregator_address": "agg_abc123",
  "metadata": {
    "order_id": "order_123",
    "customer_note": "Extra hot, no sugar"
  }
}

Response (200 OK):
{
  "success": true,
  "payment_id": "pay_abc123",
  "signature": "5xPYm...",
  "status": "confirmed",
  "payment_method": "state_channel",
  "confirmed_at": "2026-02-18T13:45:23Z",
  "fee": 0,
  "net_amount": 5000000
}
```

#### 查询支付状态

```http
GET /payments/{payment_id}

Headers:
  Authorization: Bearer YOUR_API_KEY

Response (200 OK):
{
  "payment_id": "pay_abc123",
  "status": "confirmed",
  "amount": 5000000,
  "currency": "USDC",
  "signature": "5xPYm...",
  "confirmations": 128,
  "created_at": "2026-02-18T13:45:23Z",
  "confirmed_at": "2026-02-18T13:45:23Z"
}
```

#### 创建退款

```http
POST /payments/{payment_id}/refund

Headers:
  Authorization: Bearer YOUR_API_KEY
  Content-Type: application/json

Request Body:
{
  "amount": 5000000,
  "reason": "Customer request",
  "metadata": {
    "refund_reason": "Product out of stock"
  }
}

Response (200 OK):
{
  "success": true,
  "refund_id": "refund_abc123",
  "status": "pending",
  "amount": 5000000,
  "expected_completion": "2026-02-19T13:45:23Z"
}
```

---

### WebSocket API

#### 连接

```javascript
const ws = new WebSocket('wss://api.bio-pay.io/v1/ws');

ws.onopen = () => {
  // 认证
  ws.send(JSON.stringify({
    action: 'authenticate',
    api_key: 'YOUR_API_KEY'
  }));
};

ws.onmessage = (event) => {
  const message = JSON.parse(event.data);

  switch(message.type) {
    case 'payment.confirmed':
      console.log('Payment confirmed:', message.data);
      break;

    case 'payment.failed':
      console.error('Payment failed:', message.data);
      break;

    case 'channel.update':
      console.log('Channel update:', message.data);
      break;
  }
};
```

---

## Webhook 集成

### 设置 Webhook

```typescript
import express from 'express';
import { verifyWebhookSignature } from '@bio-pay/sdk';

const app = express();

// Webhook 端点
app.post('/webhook/bio-pay', express.raw({ type: 'application/json' }), async (req, res) => {
  try {
    // 1. 验证签名
    const signature = req.headers['x-bio-pay-signature'];
    const timestamp = req.headers['x-bio-pay-timestamp'];

    const isValid = verifyWebhookSignature(
      req.body,
      signature,
      timestamp,
      process.env.BIO_PAY_WEBHOOK_SECRET
    );

    if (!isValid) {
      return res.status(401).json({ error: 'Invalid signature' });
    }

    // 2. 解析事件
    const event = JSON.parse(req.body);

    // 3. 处理不同类型的事件
    switch (event.type) {
      case 'payment.confirmed':
        await handlePaymentConfirmed(event.data);
        break;

      case 'payment.failed':
        await handlePaymentFailed(event.data);
        break;

      case 'refund.completed':
        await handleRefundCompleted(event.data);
        break;

      case 'dispute.created':
        await handleDisputeCreated(event.data);
        break;

      default:
        console.log('Unknown event type:', event.type);
    }

    // 4. 返回 200 OK
    res.status(200).json({ received: true });

  } catch (error) {
    console.error('Webhook error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

async function handlePaymentConfirmed(payment) {
  // 更新订单状态
  await updateOrder(payment.reference, {
    status: 'paid',
    payment_id: payment.payment_id,
    signature: payment.signature,
    confirmed_at: payment.confirmed_at
  });

  // 触发业务逻辑
  await fulfillOrder(payment.reference);

  console.log('Payment confirmed:', payment.payment_id);
}
```

---

## 测试工具

### 本地测试环境

```bash
# 启动本地测试网
cd relayer-aggregator-rust
cargo run --bin testnet-sandbox

# 启动本地聚合商
cargo run --bin aggregator -- --port 3002

# 启动本地通知服务
cd notification-service
cargo run
```

### 测试账户

```bash
# 创建测试账户
solana-keygen new --outfile ~/.config/solana/id.json

# 空投测试 SOL
solana airdrop 10 ~/.config/solana/id.json

# 获取测试 USDC
# (在 devnet 水龙头申请)
```

### 单元测试

```typescript
import { describe, it, expect } from '@jest/globals';
import { BioPayClient } from '@bio-pay/sdk';

describe('BioPay SDK', () => {
  let client: BioPayClient;

  beforeAll(() => {
    client = new BioPayClient({
      apiKey: process.env.TEST_API_KEY,
      environment: 'devnet'
    });
  });

  it('should execute state channel payment', async () => {
    const result = await client.executePayment({
      merchantAddress: 'test_merchant',
      amount: 5_000_000,
      currency: 'USDC',
      reference: 'test_ref',
      aggregatorAddress: 'test_agg',
    });

    expect(result.success).toBe(true);
    expect(result.paymentMethod).toBe('state_channel');
  });

  it('should handle insufficient balance', async () => {
    await expect(
      client.executePayment({
        merchantAddress: 'test_merchant',
        amount: 999_999_999_999,
        currency: 'USDC',
        reference: 'test_ref',
      })
    ).rejects.toThrow('Insufficient balance');
  });
});
```

---

## 最佳实践

### 1. 错误处理

```typescript
async function executePaymentWithRetry(config, maxRetries = 3) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const result = await client.executePayment(config);
      return result;
    } catch (error) {
      // 判断是否可重试
      if (error.retryable && i < maxRetries - 1) {
        const backoffTime = Math.pow(2, i) * 1000; // 指数退避
        await new Promise(resolve => setTimeout(resolve, backoffTime));
        continue;
      }

      throw error;
    }
  }
}
```

### 2. 幂等性

```typescript
// 使用 reference 作为幂等键
async function ensureIdempotentPayment(reference, paymentConfig) {
  // 先检查是否已存在
  const existing = await client.getPaymentByReference(reference);
  if (existing) {
    return existing; // 返回已存在的支付
  }

  // 执行新支付
  return await client.executePayment({
    ...paymentConfig,
    reference
  });
}
```

### 3. 监控和日志

```typescript
import { Logger } from '@bio-pay/sdk';

const logger = new Logger({
  level: 'info',
  format: 'json'
});

// 记录所有支付请求
logger.info('Payment initiated', {
  reference: paymentConfig.reference,
  amount: paymentConfig.amount,
  merchant: paymentConfig.merchantAddress,
  timestamp: new Date().toISOString()
});

// 记录支付结果
logger.info('Payment completed', {
  reference: result.reference,
  signature: result.signature,
  duration: result.duration,
  timestamp: new Date().toISOString()
});
```

---

## 常见问题

### Q1: 如何获取 API 密钥？

```
1. 登录 Biø 开发者门户: https://dev.bio-pay.io
2. 进入 "API Keys"
3. 点击 "创建新密钥"
4. 选择权限级别:
   ├─ 读取 (Read)
   ├─ 写入 (Write)
   └─ 管理 (Admin)
5. 复制密钥 (只显示一次)
6. 保存到环境变量
```

---

### Q2: 测试网络代币从哪里获取？

```
SOL:
solana airdrop 2

USDC (Devnet):
- 访问: https://faucet.solana.com
- 连接钱包
- 选择 USDC
- 点击 "Mint"

其他代币:
- 使用 DEX 兑换 SOL 获取
- 或使用测试水龙头
```

---

### Q3: 如何切换到主网？

```typescript
// 切换到主网
const mainnetClient = new BioPayClient({
  apiKey: process.env.BIO_PAY_MAINNET_API_KEY,
  environment: 'mainnet',
  rpcUrl: 'https://api.mainnet-beta.solana.com',
});

// 确保使用主网 API 密钥
// 确保使用主网 RPC
// 确保使用真实资金（测试后将丢失）
```

---

### Q4: 如何处理 Webhook 重试？

```typescript
// 实现指数退避重试
async function processWebhookWithRetry(event, maxRetries = 5) {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      await processWebhookEvent(event);
      return { success: true };
    } catch (error) {
      if (attempt === maxRetries - 1) {
        throw error;
      }

      const backoff = Math.pow(2, attempt) * 1000;
      await sleep(backoff);
    }
  }
}
```

---

## 📚 代码示例库

### GitHub 仓库

```
官方示例:
https://github.com/bio-pay/examples

包含示例:
- Next.js 电商集成
- React Native 移动应用
- Python 后端服务
- Go 微服务
- PHP 网站集成
```

### 示例项目

#### 1. Next.js 电商网站

```bash
git clone https://github.com/bio-pay/examples/nextjs-ecommerce
cd nextjs-ecommerce
npm install
npm run dev
```

#### 2. React Native 移动应用

```bash
git clone https://github.com/bio-pay/examples/rn-mobile-wallet
cd rn-mobile-wallet
npm install
npm run ios
# 或
npm run android
```

---

## 🔧 调试工具

### 交易模拟器

```bash
# 安装 CLI 工具
npm install -g @bio-pay/cli

# 模拟支付
bio-pay simulate-payment \
  --amount 5000000 \
  --currency USDC \
  --merchant test_merchant \
  --reference test_ref_123
```

### 日志查看

```bash
# 查看实时日志
bio-pay logs --follow

# 过滤错误
bio-pay logs --level error

# 查看特定支付
bio-pay logs --payment-id pay_abc123
```

---

## 🎯 性能优化

### 批量支付

```typescript
// 原子批处理 - 一次交易支付多个商家
const batchResult = await client.executeBatchPayment({
  payments: [
    { merchant: 'merchant_1', amount: 4000000, reference: 'ref_1' },
    { merchant: 'merchant_2', amount: 3500000, reference: 'ref_2' },
    { merchant: 'merchant_3', amount: 2500000, reference: 'ref_3' },
  ],
  channelId: 'channel_123'
});

// 优势:
// - 原子执行（全成功或全失败）
// - 省去 gas 费用
// - 只需一次签名
```

### 并发处理

```typescript
// 并发处理多个支付
const payments = [
  { merchant: 'm1', amount: 1000000 },
  { merchant: 'm2', amount: 2000000 },
  { merchant: 'm3', amount: 3000000 },
];

const results = await Promise.all(
  payments.map(p => client.executePayment(p))
);

// 优势:
// - 并行处理
// - 减少总等待时间
// - 提高吞吐量
```

---

## 📖 API 文档链接

- **完整 API 参考**: https://docs.bio-pay.io/api
- **SDK 文档**: https://docs.bio-pay.io/sdk
- **Webhook 指南**: https://docs.bio-pay.io/webhooks
- **测试指南**: https://docs.bio-pay.io/testing

---

**版本**: 1.0.0
**更新日期**: 2026-02-18
**SDK 版本**: v2.0.0+
