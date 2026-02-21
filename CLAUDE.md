已经将 **钱包实现规范** 和 **微支付状态通道逻辑** 深度整合进 `CLAUDE.md`。这份文档现在涵盖了从底层协议到高级业务模式的全景视图。

---

# CLAUDE.md - Solana Biometric Wallet & Payment Ecosystem

## 🎨 品牌愿景 (Brand Identity)

* **Name**: **Biø** (Bio-S)
* **Slogan**: *"Life-centric Security, Protocol-grade Speed."*
* **Core Value**: 将 Solana 的极致性能封装进每一次生物脉冲。Biø 不仅仅是一个钱包，它是人体生物特征与链上流动性的直连纽带。

## 🛠 技术栈规范

* **Smart Contract**: Anchor (Rust) - 负责 Secp256r1 签名验证及状态通道清算。
* **Mobile Framework**: React Native (TypeScript)。
* **Solana SDK**: `@solana/web3.js`, `@solana-mobile/mobile-wallet-adapter-protocol` (MWA)。
* **Infrastructure**: Octane (Gasless Relayer), Helius (Enhanced Webhooks)。
* **Micro-payments**: 自定义状态通道 (链下签名交换 + 链上争议期)。

## 📝 代码风格指南

* **金额处理**: 严禁使用原生 `number`。必须使用 `BigNumber.js`。
* **签名转换**: 所有硬件生成的 DER 签名必须通过 `utils/sigConverter.ts` 转换为 64 字节 RS 格式。
* **异步处理**: 所有 MWA 会话必须包含超时处理和自动清理逻辑。

## 📂 项目目录结构

```text
/solana-biometric-pay
├── /anchor-programs       # Solana 智能合约
│   ├── /programs
│   │   ├── biometric_pay  # 核心支付与签名校验
│   │   └── state_channels # 通道开启、清算与争议仲裁逻辑
│   └── tests              # 合约集成测试
├── /mobile-app            # React Native (Wallet & App)
│   ├── /src
│   │   ├── /api           # Octane, Helius & 状态通道同步服务
│   │   ├── /components    # 扫码器、金额输入、MWA 确认弹窗
│   │   ├── /hooks         # useMWA, useGasless, useStateChannel
│   │   ├── /services      # MWA Server 实现、Seed Vault 交互
│   │   └── /store         # 链下账本持久化 (WatermelonDB)
│   └── /android           # MWA 协议声明与 Passkey 权限配置
├── /merchant-portal       # 商家端 (Next.js)
│   ├── /src
│   │   ├── /components    # 动态二维码生成、实时看板
│   │   └── /services      # TTS 语音播报逻辑
├── /relayer-octane        # Octane 代付服务器
└── /shared                # 跨端常量与逻辑
    ├── constants.ts       # USDC Mint, Channel Program ID
    └── channel-logic.ts   # 状态转换规则与签名校验

```

## 🏦 钱包定位 (Wallet Implementation)

* **Protocol**: 必须实现 **Solana Mobile Wallet Adapter (MWA) v1**。
* **Integration**:
* 监听 `solana-wallet:/v1/authorize` 进行握手。
* 在 `sign_and_send` 拦截器中注入 **Octane Gasless** 逻辑（修改 `feePayer` 并进行二重签名）。


* **Security**: 所有外部传入的 Transaction 必须在指纹签名页显示**明文解析**（如 Amount, Recipient），严禁盲签，防止恶意 dApp 脚本攻击。
* **Deep Linking**: 支持 `my-pay-app://pay` 唤起，兼容标准 Solana Pay 格式。

## ⚡ 微支付状态通道 (State Channels)

* **Logic**: **链下签名交换** (Off-chain Signature Swap)，实现 0 Gas 秒级支付。
* **Security**:
* 维持守恒逻辑：`L2_Balance_Merchant + L2_Balance_User = L1_Locked_Amount`。
* **争议窗口期 (Challenge Period)**：必须实现清算仲裁逻辑，防止一方提交过期旧状态（State Flashback）。


* **Integration**:
* **通道维护**：开启/关闭通道属于链上操作，走 Octane Gasless 路径。
* **微支付执行**：过程中的高频交易通过 WebSocket 或 P2P 发送 **Raw Signature**，不即时上链。



## 💳 支付流模式 (Payment Modes)

* **固定金额**: 扫码解析到 `amount` 后直接唤起指纹。
* **手动金额**: `amount` 缺失时弹出自定义输入 UI，实时校验余额。
* **原子性**: 交易必须依次包含：`ATA初始化(可选)` -> `主支付` -> `Relayer手续费`。

## 🔔 商家反馈

* **监听**: 后端 Helius Webhook 实时过滤 `reference` 账户。
* **播报**: 确认交易后调用 `react-native-tts` 播报：“收款成功，[Amount] USDC”。

## ⚡ 微支付体验规范 (BiøStream UX)
* **Session Auth**: 支持“一次验证，多次自动支付”模式。设置 `Session_Limit` 和 `Time_Window`。
* **Latency Target**: 链下签名交换延迟必须控制在 200ms 以内（WebSocket/P2P）。
* **Local Ledger**: 必须使用本地数据库（WatermelonDB）实时持久化每一笔微支付签名，防止 App 崩溃导致账本丢失。
* **Conflict Resolution**: 若链下状态与商家不一致，自动触发“协作对账”，失败则进入链上“争议期”。

## 🛒 日常消费模式 (Daily Spend Mode)
* **Session Keys**: 允许用户授权一个有效期 24h 的临时密钥，用于 $X$ 金额以下的免密支付。
* **Zero-Wait**: 商家端必须集成 `Biø-SDK` 以接收链下签名包，实现毫秒级“假确认”，随后异步同步到链上。
* **Offline-Pay**: 利用状态通道特性，支持在极端弱网环境下通过蓝牙/NFC 交换签名包，等有网络时再同步。

## 📡 近场通信规范 (Connectivity)
* **Transport**: 优先顺序 BLE > WebSocket Relay > NFC。
* **Handshake**: 扫码后建立 TLS 加密的 P2P 通道。
* **Packet Size**: 签名包必须压缩在 1KB 以内，以确保 BLE 传输延迟 < 100ms。
* **Offline Mode**: 支持完全离线生成签名包，待商家端联网后异步清算。

## 🔄 通道生命周期 (Channel Lifecycle)
* **Pre-opening**: 基于地理围栏 (Geo-fencing) 或历史消费习惯，后台静默通过 Octane 预开启通道。
* **Hot Swap**: 当 A 通道额度耗尽，后台自动开启 B 通道，实现消费逻辑的无缝切换。
* **Aggregation**: 优先使用“通用清算商”通道以减少链上交互次数。
* **Auto-Settlement**: 默认设置 7 天自动结算周期，或在用户离开特定地理区域时触发结算建议。

## 🏦 聚合清算架构 (Aggregator & Settlement)
* **Hub-and-Spoke Model**: 用户不直接与万千商家建通道，而是与 Hub (聚合商) 建立长期通道。
* **Virtual Balancing**: 聚合商负责链下记账。每一笔微支付必须包含 `User-to-Hub` 的有效签名包。
* **Liquidity Guarantee**: 聚合商必须在合约中预存 `Liquidity_Buffer`。
* **Atomic Settlement**: 商家结算支持“即时到账(链下)”与“定期清算(链上)”两种模式。

## ⚖️ 合约清算逻辑 (Settlement Logic)
* **Single-Truth**: 链上合约以用户最新 Nonce 的签名作为唯一真理。
* **Instruction Introspection**: 必须使用指令内省机制来解析并验证 Secp256r1 签名包。
* **Multi-Settle**: 支持一笔 Settment 指令同时清算给多个商家 PDA，最大化压缩 Gas 成本。

## ⚖️ 争议仲裁机制 (Dispute & Lawsuit)
* **Direct Claim**: 商家在持有“用户+聚合商”双重签名证据时，拥有绕过聚合商直接向合约索赔的权利。
* **Evidence Package**: 证据包必须包含 `User_to_Hub_Sig` 和 `Hub_to_Merchant_Intent`。
* **Slashing**: 频繁触发强制清算的聚合商将被合约自动降级，直至取消聚合资格。

## 📱 商家端规范 (Merchant App Standards)
* **Zero-Trust**: 商家端不信任聚合商的口头确认，必须本地验证用户原始签名。
* **Evidence-First**: 每一笔支付的原始 Data Packet 必须本地持久化，作为“打官司”的唯一凭证。
* **Hybrid Transport**: 强制要求收银端开启 BLE 广播，作为 WebSocket 的冗余备份。

## 📦 SDK 集成规范 (Biø-Connect SDK)
* **Zero-Conf**: 默认提供预置的公共聚合商列表，实现开箱即用。
* **Race-First Strategy**: 必须实现“多路并发监听”，确保在网络抖动时通过蓝牙/NFC 补位，首包响应必须 < 200ms。
* **Proof-Integrity**: SDK 必须保证每一笔支付的原始加密数据包 (Packet) 完整落盘，不允许只存交易结果。
* **Visual Standards**: 强制要求集成符合 Biø 品牌规范的“动态防伪成功动画”组件。

## 📡 离线支付协议 (Offline BLE Protocol)
* **MTU Optimization**: 签名包必须进行二进制压缩 (Protobuf/MsgPack)，确保单次 BLE 传输完成。
* **Hub-Intent Pre-fetch**: 用户 App 必须在联网状态下预先向聚合商申请“离线授信包 (Credit Vouchers)”。
* **Trustless Offline**: 商家本地验证逻辑严禁依赖任何外部 API，必须完全基于密码学证据。

## 🎨 交互规范 (UX Guidelines)
* **Biological Feedback**: 支付全程必须配合 Haptic (触觉) 反馈，模拟生物心跳。
* **Pulse Aesthetics**: 核心组件 `Pulse` 必须实时反映通道状态（Online/Offline/Pending）。
* **Zero-Cognition**: 隐藏所有“交易哈希”、“Gas 费”、“Nonce”等术语，仅保留“金额”、“商家”和“状态”。
* **Safety Visualization**: 离线额度必须以直观的“进度条”展示，防止用户在不知情下耗尽离线凭证。

## 🎨 视觉组件规范 (Component Specs)
* **BiøPulse**: 必须使用 `Reanimated` 的 `SharedValue` 驱动，确保 60FPS 的平滑度。
* **Color Transitions**: 状态切换时间设为 500ms，使用 `withSpring` 以获得自然的物理感。
* **Haptic Sync**: 动画的波纹峰值需同步触发 `ImpactFeedbackStyle.Light`。

## 💳 扫码支付业务逻辑 (Solana Pay)

### 1. 协议解析流程

* 使用 `@solana/pay` 的 `parseURL` 解析二维码。
* **固定金额模式**: 若 `amount` 存在，直接进入签名确认。
* **金额未定义模式 (User-Input)**: 若 `amount` 为 `undefined`，必须弹出 `AmountEntryScreen` 供用户输入。

### 2. 交易构建 (Atomic Transaction)

所有支付请求必须构建为单笔原子交易，包含以下顺序：

1. **(可选) ATA 初始化**: `createAssociatedTokenAccountIdempotent`。
2. **主支付指令**: `transferChecked` 指令，必须附带 `reference` 作为非签名、非写入的 AccountMeta。
3. **Octane 手续费指令**: `transferChecked` 给 Relayer 账户，金额需匹配 `octane-config`。

### 3. 指纹签名与代付 (Gasless)

* **Fee Payer**: 必须设为 Octane 的公钥。
* **Auth**: 调用 `signTransactionWithPasskey`。
* **Relay**: 将半签名交易封装为 Base64 发送至 Octane `/transfer` 接口。

## 🔔 商家端通知逻辑

* **监听方式**: 优先使用 Helius Webhook；前端使用 `connection.onLogs(reference, ...)` 作为即时反馈。
* **语音播报**: 收到 `confirmed` 状态后，调用 `react-native-tts` 播报：“收款成功，[Amount] USDC”。

## 📦 常用命令与限制

* **部署**: `anchor deploy --provider.cluster devnet`
* **调试**: `npx react-native run-android` (需 Saga/Seeker 真机)
* **唯一性**: 每个订单/通道必须使用唯一的 `reference` 或 `nonce`。

---
