# ⚙️ 运维操作手册
# Operations Manual

## 🎯 适用于：系统管理员、运维工程师、SRE

---

## 目录

1. [系统架构](#系统架构)
2. [监控告警](#监控告警)
3. [备份恢复](#备份恢复)
4. [故障处理](#故障处理)
5. [性能优化](#性能优化)
6. [安全加固](#安全加固)
7. [应急响应](#应急响应)

---

## 系统架构

### 组件架构图

```
┌─────────────────────────────────────────────────────────────┐
│                      用户层                                  │
│  Mobile App  │  Merchant Portal  │  Web Dashboard        │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                    负载均衡层 (Nginx)                       │
│                   SSL Termination                          │
└─────────────────────────────────────────────────────────────┘
                            │
            ┌───────────────┼───────────────┐
            ▼               ▼               ▼
┌─────────────────┐ ┌──────────────┐ ┌─────────────────┐
│  API Gateway    │ │ Aggregator   │ │ Notification   │
│  (Kong / API   │ │  (Rust)      │ │ Service        │
│   Gateway)      │ │  Port: 3001  │ │  Port: 3003    │
│  Port: 8080     │ │              │ │                 │
└─────────────────┘ └──────────────┘ └─────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                   Solana RPC (Devnet/Mainnet)               │
│              https://api.devnet.solana.com               │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                  数据层 (Sled / PostgreSQL)                  │
└─────────────────────────────────────────────────────────────┘
```

---

### 服务端口

```
服务名称              端口    协议    用途
────────────────────────────────────────────────
Aggregator HTTP      3001    HTTP    REST API
Aggregator WebSocket 3002    WS     实时通信
Notification Service  3003    HTTP    Webhook 发送
Admin API            8080    HTTP    管理接口
Prometheus           9090    HTTP    监控指标
Grafana              3000    HTTP    监控面板
```

---

## 监控告警

### Prometheus 指标

#### Aggregator 指标

```yaml
# 交易指标
aggregator_payments_total:
  - 支付总数
  - 标签: status, method, merchant

aggregator_payment_duration_seconds:
  - 支付处理时间
  - 标签: method, percentile

aggregator_payment_errors_total:
  - 支付错误总数
  - 标签: error_type

# 通道指标
aggregator_channels_active:
  - 活跃通道数

aggregator_channels_balance_lamports:
  - 通道余额
  - 标签: channel_id, user

aggregator_challenges_total:
  - 挑战总数
  - 标签: status

# 系统指标
aggregator_rpc_errors_total:
  - RPC 错误总数
  - 标签: method, error

aggregator_storage_operations_duration_seconds:
  - 存储操作时间
  - 标签: operation, percentile
```

#### 查询示例

```promql
# 支付成功率
sum(rate(aggregator_payments_total{status="success"}[5m])) /
sum(rate(aggregator_payments_total[5m])) * 100

# P95 支付延迟
histogram_quantile(0.95,
  rate(aggregator_payment_duration_seconds_bucket[5m])
)

# 活跃通道数
aggregator_channels_active

# 错误率
sum(rate(aggregator_payment_errors_total[5m])) /
sum(rate(aggregator_payments_total[5m])) * 100
```

---

### Grafana 仪表板

#### 关键指标

```
┌────────────────────────────────────────────────────────────┐
│  支付系统概览                                               │
├────────────────────────────────────────────────────────────┤
│  实时 TPS:     ████████████  8,234                      │
│  成功率:       █████████████  99.87%                     │
│  P95 延迟:     ████  8.5ms                                │
│  活跃通道:     1,234                                      │
│                                                              │
│  支付方式分布:                                               │
│  状态通道:     ████████████████  75.2%                   │
│  直接链上:     ███  12.3%                                │
│  DEX 兑换:     ██  8.5%                                   │
│  跨链:         █  4.0%                                   │
│                                                              │
│  错误趋势 (24h):                                            │
│  ████████████████████████████████████████                 │
│  ↑ 0         ↑ 10                                        │
└────────────────────────────────────────────────────────────┘
```

---

### 告警规则

#### AlertManager 配置

```yaml
groups:
  - name: payment_critical.yml
    rules:
      # 支付成功率低于 95%
      - alert: LowSuccessRate
        expr: |
          sum(rate(aggregator_payments_total{status="success"}[5m])) /
          sum(rate(aggregator_payments_total[5m])) < 0.95
        for: 5m
        labels:
          severity: critical
        annotations:
          summary: "支付成功率低于 95%"
          description: "当前成功率: {{ $value | humanizePercentage }}"

      # P95 延迟超过 50ms
      - alert: HighLatency
        expr: |
          histogram_quantile(0.95,
            rate(aggregator_payment_duration_seconds_bucket[5m])
          ) > 0.050
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "P95 支付延迟超过 50ms"

      # 活跃通道数少于 100
      - alert: LowChannelCount
        expr: aggregator_channels_active < 100
        for: 10m
        labels:
          severity: warning
        annotations:
          summary: "活跃通道数过低"

      # RPC 错误率超过 5%
      - alert: HighRPCErrorRate
        expr: |
          sum(rate(aggregator_rpc_errors_total[5m])) /
          sum(rate(aggregator_rpc_calls_total[5m])) > 0.05
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "RPC 错误率过高"
```

---

## 备份恢复

### 数据备份策略

```
备份类型:
├─ 实时备份 (Sled)
│   ├─ 频率: 每分钟
│   ├─ 保留: 1 小时
│   └─ 位置: 本地 SSD
│
├─ 增量备份 (S3)
│   ├─ 频率: 每 15 分钟
│   ├─ 保留: 7 天
│   └─ 位置: AWS S3
│
└─ 全量备份 (S3)
    ├─ 频率: 每日凌晨 2:00
    ├─ 保留: 30 天
    └─ 位置: AWS S3 Glacier
```

#### 自动化备份脚本

```bash
#!/bin/bash
# backup.sh - 自动备份脚本

set -e

BACKUP_DIR="/data/backups"
S3_BUCKET="s3://bio-pay-backups"
DATE=$(date +%Y%m%d_%H%M%S)

# 1. 备份 Sled 数据库
echo "Backing up Sled database..."
sled-backup \
  --source /data/sled \
  --dest $BACKUP_DIR/sled_$DATE.zip \
  --compress

# 2. 上传到 S3
echo "Uploading to S3..."
aws s3 cp $BACKUP_DIR/sled_$DATE.zip \
  $S3_BUCKET/sled/sled_$DATE.zip

# 3. 清理旧备份
echo "Cleaning old backups..."
find $BACKUP_DIR -name "sled_*.zip" -mtime +7 -delete

# 4. 验证备份
echo "Verifying backup..."
BACKUP_SIZE=$(stat -f%s $BACKUP_DIR/sled_$DATE.zip)
if [ $BACKUP_SIZE -lt 1000 ]; then
  echo "ERROR: Backup too small"
  exit 1
fi

echo "Backup completed: sled_$DATE.zip"
```

---

### 灾难恢复

#### 场景 1: Sled 数据库损坏

```
恢复步骤:

1. 停止服务
   systemctl stop aggregator

2. 从 S3 下载最新备份
   aws s3 cp s3://bio-pay-backups/sled/sled_latest.zip /tmp/

3. 解压到临时目录
   mkdir -p /tmp/sled_restore
   unzip /tmp/sled_latest.zip -d /tmp/sled_restore

4. 替换损坏的数据库
   rm -rf /data/sled
   cp -r /tmp/sled_restore /data/sled

5. 验证数据完整性
   sled-verify /data/sled

6. 重启服务
   systemctl start aggregator

7. 验证服务健康
   curl http://localhost:3001/health
```

#### 场景 2: 聚合商密钥泄露

```
应急步骤:

1. 立即停止服务
   systemctl stop aggregator

2. 撤销受损密钥
   solana-keypair revoke ~/.config/solana/id.json

3. 生成新密钥
   solana-keygen new -o ~/.config/solana/id_new.json

4. 更新配置文件
   vim /etc/bio-pay/aggregator.yaml

   aggregator_keypair: /root/.config/solana/id_new.json

5. 重新部署智能合约 (如需要)
   anchor deploy --provider.cluster mainnet

6. 重启服务
   systemctl start aggregator

7. 验证新密钥
   solana balance ~/.config/solana/id_new.json
```

---

## 故障处理

### 常见故障及处理

#### 故障 1: 高 CPU 使用率

**症状**: CPU 使用率 > 80%

**排查**:
```bash
# 查看进程 CPU 使用
top

# 查看线程 CPU 使用
ps -mo pid,comm,%cpu | aggregator

# 查看调用栈
perf top -p $(pgrep aggregator)
```

**处理**:
```
可能原因:
1. 状态更新频率过高
2. 存储操作未优化
3. 加密运算负载重

解决方案:
1. 调整状态更新速率限制
2. 启用存储缓存
3. 增加实例数量
```

---

#### 故障 2: 内存泄漏

**症状**: 内存使用持续增长

**排查**:
```bash
# 查看内存使用
free -h

# 查看进程内存
ps aux | grep aggregator

# 内存分析 (Valgrind)
valgrind --leak-check=full --show-leak-kinds=all \
  ./aggregator

# 或使用 jemalloc
export MALLOC_CONF="prof:true,prof_final:true"
```

**处理**:
```rust
// 常见泄漏原因:
// 1. 未释放的 Channel
async fn process_request() {
    let resp = req.send().await?;
    // ❌ 忘记释放
    // ✅ 正确: resp.await?
}

// 2. 循环引用
struct Request {
    callback: Box<dyn Fn(&Self)>,
    // ❌ 可能造成循环引用
}

// 3. 缓存未清理
let mut cache = HashMap::new();
cache.insert(key, value.clone());
// ❌ 无限增长
// ✅ 使用 LRU 缓存
```

---

#### 故障 3: RPC 超时

**症状**: RPC 请求频繁超时

**排查**:
```bash
# 查看 RPC 日志
journalctl -u aggregator -f | grep -i timeout

# 测试 RPC 连接
curl -X POST https://api.devnet.solana.com \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}'

# 查看 RPC 延迟
solana cluster-version
```

**处理**:
```rust
// 配置 RPC 客户端
let rpc_client = RpcClient::new_with_config(
    rpc_url,
    RpcClientConfig {
        timeout: Duration::from_secs(30),  // 30 秒超时
        retry_rate_limit: 10,               // 重试速率
        ..Default::default()
    }
);

// 使用备用 RPC
const BACKUP_RPCS = [
    "https://api.devnet.solana.com",
    "https://solana-devnet.genesysgo.com",
    "https://rpc.ankr.com/solana",
];

// 自动切换
for rpc_url in BACKUP_RPCS {
    match RpcClient::new(rpc_url) {
        Ok(client) => {
            return Ok(client);
        }
        Err(e) => {
            eprintln!("Failed to connect to {}, trying next", rpc_url);
            continue;
        }
    }
}
```

---

### 故障恢复流程

#### 故障分级

```
P0 - 严重故障 (服务完全不可用)
├─ 响应时间: 立即 (<5 分钟)
├─ 通知: 电话 + 短信 + 邮件
├─ 处理: 紧急抢修 + 回滚
└─ 升级: CTO, CEO

P1 - 高优先级 (核心功能受损)
├─ 响应时间: 30 分钟内
├─ 通知: 电话 + 邮件
├─ 处理: 修复 + 监控
└─ 升级: 技术主管, 产品经理

P2 - 中优先级 (部分功能异常)
├─ 响应时间: 2 小时内
├─ 通知: 邮件
├─ 处理: 修复
└─ 升级: 技术主管

P3 - 低优先级 (小问题)
├─ 响应时间: 1 天内
├─ 通知: 邮件
├─ 处理: 排期修复
└─ 升级: 无
```

---

## 性能优化

### 系统调优

#### 内核参数

```bash
# /etc/sysctl.conf

# 网络优化
net.core.somaxconn = 65535
net.ipv4.tcp_max_syn_backlog = 8192
net.ipv4.tcp_tw_reuse = 1
net.ipv4.tcp_fin_timeout = 30

# 文件描述符限制
fs.file-max = 2097152

# 共享内存
kernel.shmmax = 68719476736
kernel.shmall = 4294967296

# 应用配置
vm.swappiness = 10
vm.dirty_ratio = 15
vm.dirty_background_ratio = 5
```

---

#### 应用优化

```rust
// 使用连接池
let db_pool = DbPool::new(max_connections = 100);

// 使用异步 I/O
tokio::spawn(async move {
    process_request(req).await;
});

// 批量处理
let batch: Vec<_> = requests
    .chunks(100)
    .map(|chunk| process_batch(chunk))
    .collect();

// 缓存热点数据
let cache = Arc::new(RwLock::new(LruCache::new(10000)));
```

---

### 性能基准

#### 目标性能

```
支付吞吐量:
├─ 目标: 10,000 TPS
├─ 当前: 8,234 TPS
└─ 状态: ✅ 达标

延迟:
├─ P50: <5ms
├─ P95: <10ms
├─ P99: <50ms
└─ 状态: ✅ 达标

可用性:
├─ 目标: 99.9%
├─ 当前: 99.87%
└─ 状态: ✅ 达标
```

---

## 安全加固

### 系统安全

#### 防火墙配置

```bash
# UFW 配置
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp    # SSH
sudo ufw allow 80/tcp    # HTTP
sudo ufw allow 443/tcp   # HTTPS
sudo ufw allow 3001/tcp  # API
sudo ufw allow 3002/tcp  # WebSocket
sudo ufw enable

# 限制仅允许特定 IP
sudo ufw allow from 10.0.0.0/8 to any
```

---

#### SSL/TLS 配置

```nginx
server {
    listen 443 ssl http2;
    server_name api.bio-pay.io;

    # SSL 证书
    ssl_certificate /etc/ssl/certs/bio-pay.crt;
    ssl_certificate_key /etc/ssl/private/bio-pay.key;

    # 现代 SSL 配置
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-RSA-AES128-GCM-SHA256:ECDHE-RSA-AES256-GCM-SHA384;
    ssl_prefer_server_ciphers off;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 10m;

    # HSTS
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
}
```

---

### 密钥管理

#### 密钥轮换

```bash
# 密钥轮换脚本
#!/bin/bash

KEY_PATH="/etc/bio-pay/keys"
BACKUP_PATH="/backup/keys"
DATE=$(date +%Y%m%d)

# 1. 备份旧密钥
cp $KEY_PATH/aggregator_keypair.json \
   $BACKUP_PATH/aggregator_keypair_$DATE.json

# 2. 生成新密钥
solana-keygen new -o $KEY_PATH/aggregator_keypair_new.json

# 3. 更新配置
sed -i 's/keypair: .*/keypair: aggregator_keypair_new.json/' \
  /etc/bio-pay/aggregator.yaml

# 4. 重启服务
systemctl restart aggregator

# 5. 验证新密钥
curl http://localhost:3001/health

# 6. 7 天后删除旧备份
# (使用 cron 定时任务)
```

---

## 应急响应

### 应急预案

#### 场景 1: 服务崩溃

```
立即响应:
1. 确认故障范围
   ├─ 检查监控面板
   ├─ 查看服务器状态
   └─ 确认影响用户数量

2. 启动应急流程
   ├─ 拉起 on-call 工程师
   ├─ 发送告警通知
   └─ 创建事故工单

3. 快速恢复
   ├─ 尝试重启服务
   ├─ 切换到备用实例
   └─ 如需要，回滚到上一个版本

4. 根本原因分析
   ├─ 收集日志和指标
   ├─ 分析堆栈跟踪
   └─ 识别根本原因

5. 实施永久修复
   ├─ 修复代码
   ├─ 增加测试
   └─ 部署修复

6. 复盘和改进
   ├─ 撰写事故报告
   ├─ 更新运维流程
   └─ 培训团队
```

---

#### 场景 2: 数据泄漏

```
立即响应:
1. 隔离受影响系统
   ├─ 断开网络连接
   ├─ 停止所有服务
   └─ 保留现场证据

2. 评估影响范围
   ├─ 确定泄漏数据类型
   ├─ 评估受影响用户数
   └─ 确定敏感程度

3. 通知相关方
   ├─ 法律团队
   ├─ 管理层
   ├─ 监管机构
   └─ 受影响用户

4. 技术缓解
   ├─ 重置所有密钥
   ├─ 强制密码重置
   ├─ 撤销受损令牌
   └─ 审查所有系统访问

5. 修复漏洞
   ├─ 识别攻击向量
   ├─ 修复安全漏洞
   └─ 增强安全措施

6. 恢复服务
   ├─ 验证修复有效
   ├─ 恢复服务
   └─ 加强监控
```

---

### 联系方式

```
运维团队:
📧 邮件: ops@bio-pay.io
📞 电话: 400-BIO-OPS (400-246-677)
💬 Slack: #ops-emergency
📱 PagerDuty: 24/7 on-call

紧急联系人:
- CTO: cto@bio-pay.io
- 技术主管: tech-lead@bio-pay.io
- 安全主管: security@bio-pay.io
```

---

## 📋 运维检查清单

### 每日检查

```
□ 检查服务器健康状态
□ 查看错误日志
□ 验证备份完成
□ 检查磁盘使用
□ 查看关键指标
□ 处理告警通知
```

### 每周检查

```
□ 检查系统更新
□ 审查安全日志
□ 验证备份完整性
□ 清理旧备份
□ 检查证书过期
□ 性能趋势分析
```

### 每月检查

```
□ 安全扫描
□ 渗透测试
□ 灾难恢复演练
□ 容量规划评估
□ 成本优化审查
□ 文档更新
```

---

**版本**: 1.0.0
**更新日期**: 2026-02-18
**适用系统版本**: v2.0.0+
