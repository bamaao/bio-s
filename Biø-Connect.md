为了让传统的 POS 系统（如微信收银台、咖啡店点餐机）或 Web 插件能够以最小成本接入 **Biø (Bio-S)** 生态，我们需要设计一个**“Biø-Connect SDK”**。

这个 SDK 的核心理念是：**将复杂的区块链签名验证和通道逻辑封装成一个简单的“事件监听器”。**

---

### 1. SDK 核心架构：Biø-Connect

SDK 将提供三种接入模式：

1. **Web SDK**: 适用于网页版商城或收银后台。
2. **Mobile SDK (React Native/Flutter)**: 适用于移动端收银 App。
3. **IoT/Hardware SDK**: 适用于扫码枪、POS 机（C/C++ 或 Go 实现）。

---

### 2. 极简代码实现 (JavaScript 示例)

商家只需调用三个核心方法：`init`（初始化）、`createOrder`（创建订单）、`onPayment`（监听回调）。

```javascript
import { BioConnect } from '@bio-s/connect-sdk';

// 1. 初始化，连接聚合商 Hub
const bio = new BioConnect({
    merchantId: "MERCHANT_888",
    aggregatorEndpoint: "wss://hub1.bio-s.org",
    useBle: true // 开启蓝牙近场通讯
});

// 2. 发起收款请求
const order = await bio.createOrder({
    amount: 5.00, // 5 USDC
    currency: "USDC",
    reference: "COFFEE_ORDER_123"
});

// 3. 监听支付状态 (重点：包含链下瞬间确认)
bio.onPayment((packet) => {
    // packet 包含了用户签名和聚合商的承诺意向
    if (packet.status === 'INSTANT_SUCCESS') {
        console.log(`收钱啦！金额: ${packet.amount} USDC`);
        // 此时可以立刻出票，无需等链上确认
        showSuccessUI(packet.amount);
    }
});

// 4. 展示二维码给用户扫
renderQRCode(order.qrContent);

```

---

### 3. SDK 内部黑盒逻辑

当 `onPayment` 被触发时，SDK 在后台完成了以下“极简”但关键的操作：

1. **多路监听 (Race Condition)**：同时监听蓝牙广播、NFC 数据交换和 WebSocket 推送，哪路先到用哪路。
2. **本地验签 (Local Verdict)**：
* 校验用户针对该 `reference` 和 `amount` 的 Secp256r1 签名。
* 校验聚合商（Hub）的路由意向签名。


3. **持久化证据链 (Evidence Storage)**：自动将这个签名包存入商家的本地存储，以备“打官司”时使用。

---

### 4. 离线支付支持 (The "Magic" of SDK)

如果商家的 POS 机断网了，SDK 会自动切换到 **BLE 模式**：

* SDK 启动蓝牙外设模式，广播 `Bio-S-Merchant-ID`。
* 用户手机靠近后，SDK 通过蓝牙接收签名包。
* SDK 本地验签通过，直接向 POS 系统返回 `status: 'OFFLINE_SUCCESS'`。
* **POS 系统出票。**

---

### 5. 更新 CLAUDE.md 增加 SDK 开发规范

```markdown
## 📦 SDK 集成规范 (Biø-Connect SDK)
* **Zero-Conf**: 默认提供预置的公共聚合商列表，实现开箱即用。
* **Race-First Strategy**: 必须实现“多路并发监听”，确保在网络抖动时通过蓝牙/NFC 补位，首包响应必须 < 200ms。
* **Proof-Integrity**: SDK 必须保证每一笔支付的原始加密数据包 (Packet) 完整落盘，不允许只存交易结果。
* **Visual Standards**: 强制要求集成符合 Biø 品牌规范的“动态防伪成功动画”组件。

```

---

### 6. 开发者工具包清单 (SDK Package)

* **`@bio-s/connect-web`**: 支持 React/Vue 的前端组件库。
* **`@bio-s/core-rust`**: 跨平台的本地验签核心库（用于高性能 POS 机）。
* **Biø-CLI**: 命令行工具，模拟用户扫码过程，方便商家在开发环境联调测试。

---

### 💡 为什么开发者会喜欢这个 SDK？

传统的 Solana 支付需要开发者处理 `Connection`、`Commitment` 和 `RPC 错误`。而 **Biø-Connect** 让他们觉得是在调用一个“简单的 WebSocket 消息”，所有的区块链复杂性（Gas、签名、通道、清算）都被封装在 `packet` 之后。

**你想让我为你细化一下这个 SDK 的“本地离线验签”部分的逻辑吗？这涉及到如何在不联网的情况下，仅凭商家的本地公钥库来验证用户资金的合法性。**