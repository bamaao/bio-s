# 支付成功商家端自动通知架构设计

## 架构概述

```
用户支付 → Solana 网络 → Helius Webhook → relayer-octane
                                               ↓
                                          通知分发服务
                                               ↓
                    ┌──────────────────────────────┐
                    │  WebSocket 实时推送 (主要)    │
                    ├──────────────────────────────┤
                    │  Webhook 回调 (备用)          │
                    ├──────────────────────────────┤
                    │  商家轮询 (最后防线)        │
                    └──────────────────────────────┘
                                               ↓
                                        商家端接收通知
                                               ↓
                                    react-native-tts 语音播报
                                               ↓
                                  "收款成功，X USDC"
```

## 核心组件

### 1. relayer-octane 扩展
- 接收 Solana 确认通知
- 验证交易
- 分发通知到商家

### 2. 通知分发服务 (新建)
- WebSocket 广播
- Webhook 回调
- 消息队列

### 3. 商家端 (现有功能增强)
- WebSocket 监听
- TTS 语音播报
- 通知处理

## API 设计

### 通知格式
```json
{
  "type": "PAYMENT_SUCCESS",
  "transaction_signature": "...",
  "amount": 10000000,
  "merchant": "MerchantPubkey",
  "reference": "ReferencePubkey",
  "timestamp": 1234567890,
  "slot": 123456
}
```

### WebSocket 订阅
```json
{
  "action": "subscribe",
  "merchant": "MerchantPubkey",
  "channels": ["payments"]
}
```

## 实现文件结构

```
notification-service/           # 新建通知服务
├── Cargo.toml
├── src/
│   ├── lib.rs
│   ├── broadcaster.rs          # WebSocket 广播
│   ├── webhook.rs               # Webhook 发送
│   ├── validator.rs             # 通知验证
│   └── storage.rs               # 消息持久化
└── tests/

relayer-octane-rust/             # 扩展现有实现
├── crates/octane-core/
│   └── src/
│       └── notification.rs       # 通知处理
└── crates/octane-server/
    └── src/
        └── notification.rs       # HTTP 端点

merchant-portal/                 # 扩展现有商家端
├── src/
│   ├── notifications/           # 通知接收
│   │   ├── listener.ts          # WebSocket 监听
│   │   └── tts.ts              # 语音播报
│   └── services/
│       └── notification.service.ts
```
