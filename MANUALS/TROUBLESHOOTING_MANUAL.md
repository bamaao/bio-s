# 🔧 故障排除手册
# Troubleshooting Manual

## 🎯 适用于：所有角色

---

## 目录

1. [常见错误代码](#常见错误代码)
2. [服务问题](#服务问题)
3. [支付问题](#支付问题)
4. [性能问题](#性能问题)
5. [安全问题](#安全问题)
6. [网络问题](#网络问题)
7. [数据问题](#数据问题)

---

## 常见错误代码

### API 错误

```
┌────────────────────────────────────────────────────────────┐
│  错误代码   │  HTTP 状态  │  原因               │  解决方案       │
├────────────────────────────────────────────────────────────┤
│  INVALID_   │  400        │  无效的请求参数      │  检查请求格式   │
│    REQUEST  │             │                     │  参考API文档   │
├────────────────────────────────────────────────────────────┤
│  UNAUTHO    │  401        │  未授权的访问         │  检查API密钥    │
│  RIZED      │             │                     │  确认密钥配置   │
├────────────────────────────────────────────────────────────┤
│  INSUFFIC   │  402        │  余额不足             │  充值钱包       │
│  IENT_      │             │                     │  检查余额       │
│  BALANCE    │             │                     │  使用DEX兑换      │
├────────────────────────────────────────────────────────────┤
│  CHANNEL_   │  403        │  通道余额不足         │  开启新通道       │
│  BALANCE_   │             │                     │  或使用链上支付   │
│  LOW        │             │                     │                  │
├────────────────────────────────────────────────────────────┤
│  PAYMENT_   │  409        │  支付已存在           │  检查reference   │
│  EXISTS    │             │                     │  避免重复支付     │
├────────────────────────────────────────────────────────────┤
│  CHALLENGE_  │  423        │  被拒绝（挑战过多）     │  等待速率限制   │
│  RATE_      │             │                     │  联系客服       │
│  LIMIT      │             │                     │                  │
├────────────────────────────────────────────────────────────┤
│  NETWORK_   │  503        │  网络错误             │  检查网络连接   │
│  ERROR     │             │                     │  稍后重试        │
├────────────────────────────────────────────────────────────┤
│  INTERNAL_  │  500        │  服务器内部错误       │  联系技术支持   │
│  SERVER_   │             │                     │  查看错误日志    │
│  ERROR     │             │                     │  提交工单       │
└────────────────────────────────────────────────────────────┘
```

---

### 智能合约错误

```
┌────────────────────────────────────────────────────────────┐
│  错误代码    │  说明            │  解决方案           │
├────────────────────────────────────────────────────────────┤
│  Program   │  程序账户余额     │  充值程序账户       │
│  Account   │  不足            │  发送至少 1 SOL     │
│  Too Low   │                   │                      │
├────────────────────────────────────────────────────────────┤
│  Invalid   │  签名验证失败     │  检查签名格式       │
│  Signature │                  │  确认公钥匹配       │
│            │                  │  检查签名算法       │
├────────────────────────────────────────────────────────────┤
│  State     │  状态通道不存在   │  先开启通道         │
│  Channel   │                  │  或使用链上支付       │
│  Not Found │                  │                      │
├────────────────────────────────────────────────────────────┤
│  Challenge │  挑战期未过期     │  等待挑战期结束       │
│  Period    │                  │  或使用强制结算       │
│  Not Expired│                  │                      │
├────────────────────────────────────────────────────────────┤
│  Balance   │  余额不变性违反   │  检查余额计算       │
│  Invariant │                  │  联系支持           │
│  Violation │                  │                      │
└────────────────────────────────────────────────────────────┘
```

---

## 服务问题

### 问题 1: 聚合商服务无响应

**症状**:
```
curl http://localhost:3001/health
curl: (7) Failed to connect to localhost port 3001
```

**排查步骤**:

```bash
# 1. 检查进程是否运行
ps aux | grep aggregator

# 2. 检查端口是否被占用
lsof -i :3001

# 3. 查看服务日志
tail -100 logs/aggregator.log

# 4. 检查磁盘空间
df -h

# 5. 检查内存使用
free -h
```

**解决方案**:

```bash
# 场景 1: 进程未运行
# 重启服务
cargo run --release --bin aggregator

# 场景 2: 端口被占用
kill -9 <PID>
cargo run --release --bin aggregator

# 场景 3: 配置错误
# 检查 .env 文件
cargo run --release --bin aggregator --verbose
```

---

### 问题 2: WebSocket 连接断开

**症状**:
```
应用显示: "连接到聚合商失败"
WebSocket 频繁断开重连
```

**排查步骤**:

```bash
# 1. 测试 WebSocket 端点
wscat -c ws://localhost:3002

# 2. 检查 WebSocket 日志
tail -f logs/aggregator.log | grep -i websocket

# 3. 检查心跳
# 在 WebSocket 中发送 ping
{
  "msg_type": "ping"
}
```

**解决方案**:

```rust
// 应用端: 增加重连逻辑
async function connectWebSocket() {
  const maxRetries = 5;
  let retryCount = 0;

  while (retryCount < maxRetries) {
    try {
      const ws = new WebSocket('ws://localhost:3002');
      // 连接成功
      return ws;
    } catch (error) {
      retryCount++;
      const backoff = Math.pow(2, retryCount) * 1000;
      await sleep(backoff);
    }
  }

  throw new Error('Max retries exceeded');
}

// 监听断开事件
ws.addEventListener('close', () => {
  console.log('WebSocket closed, reconnecting...');
  connectWebSocket();
});

// 监听错误事件
ws.addEventListener('error', (error) => {
  console.error('WebSocket error:', error);
});
```

---

### 问题 3: 数据库连接失败

**症状**:
```
日志: "Error connecting to database: Connection refused"
应用无法启动或崩溃
```

**排查步骤**:

```bash
# 1. 检查 PostgreSQL 状态
systemctl status postgresql

# 2. 检查 PostgreSQL 是否监听
ss -tulpn | grep 5432

# 3. 测试连接
psql -h localhost -U bio_pay -d bio_pay_prod

# 4. 检查数据库日志
tail -f /var/log/postgresql/postgresql.log
```

**解决方案**:

```bash
# 场景 1: PostgreSQL 未启动
sudo systemctl start postgresql

# 场景 2: 连接配置错误
# 检查 DATABASE_URL
echo $DATABASE_URL
# 格式: postgresql://user:password@host:5432/database

# 场景景 3: 权限问题
# 授予权限
GRANT ALL PRIVILEGES ON DATABASE "bio_pay_prod" TO bio_pay;
```

---

## 支付问题

### 问题 1: 支付失败

**错误**: "Payment failed: Insufficient balance"

**排查步骤**:

```typescript
// 1. 检查钱包余额
const balance = await dexManager.getBalance(
  userTokenMint,
  userWalletAddress
);
console.log('Balance:', balance.toFixed());

// 2. 检查通道余额
const channel = await channelManager.getChannel(channelId);
console.log('Channel balance:', channel.userBalance);

// 3. 检查支付金额
console.log('Payment amount:', payment.amount.toFixed());

// 4. 判断使用哪种支付方式
if (balance.isLessThan(payment.amount)) {
  // 余额不足
  console.error('Insufficient balance');

  // 建议: 充值或使用 DEX 兑换
}
```

**解决方案**:

```typescript
// 方案 1: 充值钱包
// 用户在应用中充值

// 方案 2: 使用 DEX 兑换
const result = await dexManager.swapAndPay({
  inputAsset: {
    mint: userTokenMint,
    amount: balance,  // 使用全部余额
  },
  outputAsset: {
    mint: merchantTokenMint,
    amount: payment.amount,
  },
  merchantAddress: payment.merchantAddress,
  aggregatorAddress: payment.aggregatorAddress,
  reference: payment.reference,
});

// 方案 3: 链上直接支付
const result = await directPayment.executePayment({
  recipient: payment.merchantAddress,
  amount: payment.amount,
  currency: payment.currency,
});
```

---

### 问题 2: 支付超时

**症状**:
```
支付一直处于 "处理中" 状态
30 秒后显示超时
```

**排查步骤**:

```bash
# 1. 检查 RPC 状态
solana cluster-version

# 2. 检查交易确认
solana confirm <TX_SIGNATURE> -v

# 3. 检查聚合商日志
tail -f logs/aggregator.log | grep <TRANSACTION_ID>

# 4. 检查网络延迟
ping api.devnet.solana.com
```

**解决方案**:

```typescript
// 方案 1: 增加超时时间
const result = await client.executePayment({
  ...config,
  timeout: 60000,  // 60 秒
});

// 方案 2: 重试机制
async function executePaymentWithRetry(config, maxRetries = 3) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const result = await client.executePayment(config);
      return result;
    } catch (error) {
      if (i === maxRetries - 1) throw error;
      const backoff = Math.pow(2, i) * 1000;
      await sleep(backoff);
    }
  }
}

// 方案 3: 切换 RPC
const RPC_BACKUPS = [
  'https://api.devnet.solana.com',
  'https://solana-devnet.genesysgo.com',
];
```

---

### 问题 3: 商家未收到通知

**症状**:
```
用户支付成功，但商家没有语音播报
通知服务未触发
```

**排查步骤**:

```bash
# 1. 检查通知服务状态
curl http://localhost:3003/health

# 2. 检查 WebSocket 连接
# 查看聚合商日志中的 WebSocket 消息

# 3. 检查 Helius Webhook
# 登录 Helius 控制台查看 webhook 日志

# 4. 检查商家终端
# 确认商家终端在线并运行了通知客户端
```

**解决方案**:

```typescript
// 商家端: 实现轮询机制
async function pollPaymentStatus(reference: string) {
  const maxAttempts = 10;
  let attempt = 0;

  while (attempt < maxAttempts) {
    try {
      const payment = await bioPayClient.getPaymentByReference(reference);

      if (payment.status === 'confirmed') {
        // 播报支付
        await textToSpeech(`收款成功，${payment.amount} USDC`);
        return;
      }

      attempt++;
      await sleep(3000);  // 每 3 秒检查一次

    } catch (error) {
      console.error('Polling error:', error);
      attempt++;
      await sleep(5000);
    }
  }
}
```

---

## 性能问题

### 问题 1: 支付延迟高

**症状**:
```
P95 延迟 > 50ms
用户体验卡顿
```

**排查步骤**:

```bash
# 1. 查看监控面板
# Grafana: http://localhost:3000/d/payment-latency

# 2. 查看日志中的处理时间
grep "processing_time" logs/aggregator.log

# 3. 查看数据库性能
pg_stat_database('bio_pay_prod')
```

**解决方案**:

```rust
// 1. 启用缓存
use lru::Lru;

let STATE_CACHE: Arc<RwLock<LruCache<String, Channel>>> =
    Arc::new(RwLock::new(LruCache::new(10000)));

async fn get_channel_cached(channel_id: &str) -> Option<Channel> {
    let cache = STATE_CACHE.read().await;
    cache.get(channel_id).cloned()
}

// 2. 批量处理
async fn process_batch(state_updates: Vec<StateUpdate>) -> Result<()> {
    tokio::spawn(async move {
        for update in state_updates {
            process_state_update(update).await;
        }
    });
}

// 3. 数据库连接池
let pool = DbPool::new(max_size=100);
```

---

### 问题 2: 内存使用过高

**症状**:
```
RSS 内存 > 80%
Pod 被 OOMKilled
```

**排查步骤**:

```bash
# 1. 查看内存使用
kubectl top pod

# 2. 检查内存泄漏
valgrind --leak-check=full ./aggregator

# 3. 分析堆栈
pmap $(pgrep aggregator) | head
```

**解决方案**:

```rust
// 1. 清理签名缓存
manager.cleanup_old_signatures(86400).await;

// 2. 使用 LRU 缓存
let cache = LruCache::new(10000);  // 限制大小

// 3. 及时释放资源
async fn process_with_cleanup() {
    let _data = fetch_data().await;
    // 使用后立即清理
    drop(_data);
}
```

---

### 问题 3: CPU 使用率 100%

**症状**:
```
CPU 使用率持续 100%
系统无响应
```

**排查步骤**:

```bash
# 1. 查看进程线程
top -H -p $(pgrep aggregator)

# 2. 分析 CPU 火焰图
cargo flamegraph

# 3. 检查死锁
sudo gdb -p $(pgrep aggregator)
  thread apply all bt

# 4. 查看系统调用
strace -p $(pgrep aggregator)
```

**解决方案**:

```rust
// 1. 限制并发任务
let semaphore = Arc::new(Semaphore::new(100));

// 2. 优化数据库查询
// 添加索引
// 使用 LIMIT
// 避免 N+1 查询

// 3. 异步处理
tokio::spawn(async move {
    heavy_computation().await;
});
```

---

## 安全问题

### 问题 1: 签名验证失败

**错误**: "Signature verification failed"

**排查步骤**:

```typescript
// 1. 检查签名格式
const signatureFormat = detectSignatureFormat(userSignature);
console.log('Signature format:', signatureFormat);

// 2. 检查公钥
const publicKey = getPublicKey(userAddress);
console.log('Public key:', publicKey);

// 3. 验证签名
try {
  const isValid = await verifySignature(
    message,
    userSignature,
    publicKey
  );
  console.log('Signature valid:', isValid);
} catch (error) {
  console.error('Verification failed:', error);
}
```

**解决方案**:

```typescript
// 1. 确保签名格式正确
// DER 格式需要转换
import { convertDERtoRS } from './utils/sigConverter';

const rsSignature = convertDERtoRS(userSignature);

// 2. 使用正确的验证算法
// Secp256r1 用于移动端签名
import { verifySecp256r1 } from './crypto/signature';

const isValid = await verifySecp256r1(
  message,
  rsSignature,
  publicKey
);

// 3. 调试签名验证
const sigDebug = {
  signature: userSignature,
  message: message.toString('hex'),
  publicKey: publicKey,
  algorithm: 'Secp256r1',
  isValid,
  error: null
};
console.log('Signature debug:', JSON.stringify(sigDebug, null, 2));
```

---

### 问题 2: 密钥泄露

**症状**:
- 异常交易
- 余额减少
- 未授权的操作

**应急响应**:

```bash
#!/bin/bash
# emergency-key-rotation.sh

echo "🚨 EMERGENCY: Key Rotation"

# 1. 立即停止服务
kubectl scale deployment aggregator --replicas=0

# 2. 生成新密钥
solana-keygen new -o aggregator-keypair-emergency.json

# 3. 更新密钥
kubectl create secret generic aggregator-secrets-emergency \
  --from-file=aggregator-keypair-emergency.json

# 4. 更新部署
kubectl set env deployment/aggregator \
  AGGREGATOR_KEYPAIR_SECRETS_NAME=aggregator-secrets-emergency

# 5. 恢复服务
kubectl scale deployment aggregator --replicas=3

# 6. 验证新密钥
curl http://api.bio-pay.io/v1/health

# 7. 通知相关方
echo "Sending notifications..."
send_alert_to_security_team("Key rotation completed")
```

---

## 网络问题

### 问题 1: RPC 连接超时

**症状**:
```
Error: RPC timeout
连接 Solana RPC 超时
```

**解决方案**:

```typescript
// 配置多个 RPC 端点
const RPC_ENDPOINTS = [
  'https://api.mainnet-beta.solana.com',
  'https://solana-api.projectserum.com',
  'https://rpc.ankr.com/solana',
];

async function getRpcClient() {
  for (const endpoint of RPC_ENDPOINTS) {
    try {
      const connection = new Connection(endpoint);
      await connection.getVersion();
      return connection;
    } catch (error) {
      console.warn(`Failed to connect to ${endpoint}, trying next...`);
      continue;
    }
  }
  throw new Error('All RPC endpoints failed');
}

// 使用优化的 RPC 客户端
const connection = new Connection(RPC_ENDPOINT, {
  commitment: 'confirmed',
  confirmTransactionInitialTimeout: 60000,  // 60 秒
  confirmTransactionFinalTimeout: 120000,  // 2 分钟
});
```

---

### 问题 2: WebSocket 不稳定

**症状**:
```
WebSocket 频繁断开
支付延迟增加
```

**解决方案**:

```typescript
// 增强重连机制
class RobustWebSocket {
  private ws: WebSocket | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private reconnectInterval = 1000; // 1 秒

  connect(url: string) {
    this.ws = new WebSocket(url);

    this.ws.onopen = () => {
      console.log('WebSocket connected');
      this.reconnectAttempts = 0;
    };

    this.ws.onerror = (error) => {
      console.error('WebSocket error:', error);
    };

    this.ws.onclose = () => {
      console.log('WebSocket closed, reconnecting...');
      this.reconnect();
    };
  }

  reconnect() {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      const backoff = this.reconnectInterval * Math.pow(2, this.reconnectAttempts - 1);

      setTimeout(() => {
        console.log(`Reconnecting... (attempt ${this.reconnectAttempts})`);
        this.connect(this.url);
      }, backoff);
    }
  }
}
```

---

## 数据问题

### 问题 1: 数据损坏

**症状**:
```
Sled 数据库无法打开
读取通道数据失败
```

**解决方案**:

```bash
# 1. 检查数据库完整性
sled-check /data/sled

# 2. 恢复数据库
sled-dump /data/sled /data/sled_dump

# 3. 重新导入到新数据库
mkdir -p /data/sled_new
sled-restore /data/sled_new /data/sled_dump

# 4. 切换到新数据库
# 更新配置文件指向新路径
```

---

### 问题 2: 数据丢失

**症状**:
```
通道数据突然消失
交易记录丢失
```

**应急恢复**:

```bash
#!/bin/bash
# emergency-data-recovery.sh

echo "🚨 EMERGENCY: Data Recovery"

# 1. 立即停止服务
kubectl scale deployment aggregator --replicas=0

# 2. 从备份恢复
aws s3 cp s3://bio-pay-backups/sled/sled_latest.zip /tmp/
unzip /tmp/sled_latest.zip -d /data/

# 3. 验证恢复
sled-check /data/sled

# 4. 恢复服务
kubectl scale deployment aggregator --replicas=3

# 5. 验证数据完整性
curl http://localhost:3001/health

# 6. 开启详细监控
kubectl set env deployment/aggregator \
  RUST_LOG=debug

# 7. 分析数据丢失原因
echo "Analyzing data loss..."
journalctl -u aggregator --since "1 hour ago" > /tmp/aggregator-log.txt
```

---

## 故障排除流程

### 标准流程

```
┌─────────────────────────────────────────────────────────────┐
│  1. 问题识别                                       │
├─────────────────────────────────────────────────────────────┤
│  用户报告问题                                            │
│  系统告警触发                                            │
│  监控指标异常                                            │
└─────────────────────────────────────────────────────────────┘
                        ↓
┌─────────────────────────────────────────────────────────────┐
│  2. 问题分类                                       │
├─────────────────────────────────────────────────────────────┤
│  ├─ 服务问题                                           │
│  │  ├─ 聚合商                                        │
│  │  ├─ 通知服务                                       │
│  │  └─ 智能合约                                       │
│  ├─ 支付问题                                           │
│  │  ├─ 余额不足                                       │
│  │  ├─ 签名错误                                       │
│  │  └─ 超时                                            │
│  └─ 网络/硬件问题                                       │
│     ├─ RPC 连接                                       │
│     ├─ 数据库                                         │
│     └─ 服务器                                         │
└─────────────────────────────────────────────────────────────┘
                        ↓
┌─────────────────────────────────────────────────────────────┐
│  3. 问题诊断                                       │
├─────────────────────────────────────────────────────────────┤
│  收集日志                                                 │
│  分析指标                                                 │
│  检查状态                                                 │
│  确定影响范围                                             │
└─────────────────────────────────────────────────────────────┘
                        ↓
┌─────────────────────────────────────────────────────────────┐
│  4. 解决方案实施                                     │
├─────────────────────────────────────────────────────────────┤
│  ├─ 简单问题: 立即修复                                 │
│  ├─ 中等问题: 重启服务                                   │
│  ├─ 复杂问题: 临时变通方案                             │
│  └─ 严重问题: 回滚到上一个版本                         │
└─────────────────────────────────────────────────────────────┘
                        ↓
┌─────────────────────────────────────────────────────────────┐
│  5. 验证和监控                                       │
├─────────────────────────────────────────────────────────────�
│  测试修复结果                                             │
│  检查系统状态                                             │
│  监控关键指标                                             │
│  观察 30 分钟                                             │
└─────────────────────────────────────────────────────────────┘
                        ↓
┌─────────────────────────────────────────────────────────────┐
│  6. 根本原因分析和永久修复                           │
├─────────────────────────────────────────────────────────────┤
│  分析根本原因                                             │
│  修复代码                                                 │
│  增加测试                                                 │
│  Code Review                                               │
│  部署修复                                                 │
└─────────────────────────────────────────────────────────────┘
                        ↓
┌─────────────────────────────────────────────────────────────┐
│  7. 复盘和改进                                       │
├─────────────────────────────────────────────────────────────�
│  撰写事故报告                                             │
│  更新操作流程                                             │
│  培训团队                                                 │
│  预防措施                                                 │
└─────────────────────────────────────────────────────────────┘
```

---

## 快速诊断命令

### 系统健康检查

```bash
#!/bin/bash
# quick-diagnose.sh

echo "🔍 Quick Diagnose"

echo "1. Checking service health..."
curl -f http://localhost:3001/health && echo "✅ Aggregator OK" || echo "❌ Aggregator DOWN"
curl -f http://localhost:3003/health && echo "✅ Notification OK" || echo "❌ Notification DOWN"

echo ""
echo "2. Checking disk space..."
df -h | grep -E "(Filesystem|Size|Used|Avail)"

echo ""
echo "3. Checking memory..."
free -h

echo ""
echo "4. Checking processes..."
ps aux | grep -E "(aggregator|notification)" | grep -v grep

echo ""
echo "5. Checking logs..."
tail -20 logs/aggregator.log | grep -i error

echo ""
echo "6. Checking network..."
ping -c 3 api.devnet.solana.com
```

---

## 联系支持

### 根据严重程度

```
┌─────────────────────────────────────────────────────────────┐
│  P0 - 严重 (影响所有用户)                             │
│  📞 电话: 400-BIO-OPS                                  │
│  💬 Slack: #ops-emergency                               │
│  📧 邮件: ops@bio-pay.io                              │
│  ⏰ 响应时间: 立即 (<5 分钟)                           │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│  P1 - 高优先级 (影响核心功能)                           │
│  📞 电话: 400-BIO-TECH                                 │
│  💬 Slack: #tech-support                                │
│  📧 邮件: tech@bio-pay.io                             │
│  ⏰ 响应时间: 30 分钟内                               │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│  P2 - 中优先级 (部分功能异常)                           │
│  📧 邮件: support@bio-pay.io                           │
│  💬 在线表单: https://bio-pay.io/support            │
│  ⏰ 响应时间: 2 小时内                                 │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│  P3 - 低优先级 (小问题)                                  │
│  📚 知识库: https://docs.bio-pay.io                    │
│  💬 社区论坛: https://community.bio-pay.io               │
│  ⏰ 响应时间: 1 天内                                   │
└─────────────────────────────────────────────────────────────┘
```

---

## 调试工具

### 日志查看

```bash
# 实时日志
tail -f logs/aggregator.log

# 错误日志
grep -i error logs/aggregator.log

# 支付日志
grep "payment_confirmed" logs/aggregator.log

# 挑战日志
grep "challenge" logs/aggregator.log

# 统计错误频率
grep -i error logs/aggregator.log | wc -l
```

---

### 性能分析

```bash
# CPU 分析
kubectl top pod

# 内存分析
kubectl exec -it aggregator-0 -- \
  jemalloc-stats --stats

# 网络分析
kubectl exec -it aggregator-0 -- \
  netstat -tunlp

# 磁查文件描述符
kubectl exec -it aggregator-0 -- \
  lsof -p | wc -l
```

---

## 预防措施

### 定期维护任务

```
每日:
□ 检查磁盘空间
□ 查看错误日志
□ 验证备份完成
□ 检查关键指标

每周:
□ 清理旧日志
□ 检查证书过期
□ 测试备份恢复
□ 审查安全补丁

每月:
□ 性能压测
□ 容量规划
□ 安全审计
□ 灾难恢复演练

每季度:
□ 渗透测试
□ 架限审查
□ 架构评审
□ 技术债务清理
```

---

**版本**: 1.0.0
**更新日期**: 2026-02-18
**适用系统版本**: v2.0.0+
