这种支付模式在 Solana Pay 规范中被称为 **“金额未定义支付 (Undefined Amount Transfer)”**。

实现这种功能的关键在于：**商家生成的二维码 URL 中不包含 `amount` 参数**。当你的 App 扫描到这个二维码并解析时，由于金额缺失，App 需要主动弹出输入框让用户填写，然后再进行后续的指纹签名和代付流程。

---

### 1. 商家端：生成“空金额”二维码

商家只需要生成一个只包含收款地址（recipient）和追踪标识（reference）的 URL。

```tsx
import { encodeURL } from '@solana/pay';

const generateDynamicQR = (reference: PublicKey) => {
    const url = encodeURL({
        recipient: new PublicKey("商家钱包地址"),
        // amount: ...  <-- 留空，不传这个参数
        splToken: USDC_MINT, 
        reference: reference,
        label: "极客咖啡 (自助结账)",
        message: "请输入您要支付的金额",
    });
    return url;
};

```

---

### 2. 用户端（App）：解析与交互逻辑

你的 App 逻辑需要升级，以处理 `amount` 为 `undefined` 的情况。

```tsx
import { parseURL } from '@solana/pay';

const onCodeScanned = async (qrData: string) => {
    const { recipient, amount, splToken, reference, label } = parseURL(qrData);

    if (!amount) {
        // 核心逻辑：弹出自定义金额输入框
        const userEnteredAmount = await showAmountInputDialog(label); 
        
        if (userEnteredAmount) {
            // 继续执行支付逻辑
            await proceedToPayment({
                recipient,
                amount: userEnteredAmount,
                splToken,
                reference
            });
        }
    } else {
        // 固定金额模式，直接进入支付
        await proceedToPayment({ recipient, amount, splToken, reference });
    }
};

```

---

### 3. 构建输入 UI 的最佳实践

为了保证支付体验流畅，输入界面应包含以下元素：

* **实时汇率转换**：如果用户输入 USDC，显示约合多少人民币/日元，反之亦然。
* **余额检查**：在用户输入时，实时对比钱包余额，如果余额不足，直接将“支付”按钮置灰并提示。
* **商家信息展示**：显示解析出的 `label`（如：极客咖啡），让用户知道钱转给了谁。

---

### 4. 完整的 Gasless 闭环逻辑 (结合之前的功能)

在这种模式下，整个流程如下：

1. **用户**：扫描商家的“自助结账”码。
2. **App**：解析 URL，发现没金额。
3. **App**：弹出键盘，用户输入 `10.5` USDC。
4. **App**：后台自动计算两条指令：
* 指令 1: 转 10.5 USDC 给商家。
* 指令 2: 转 0.005 USDC 给你的 Octane 代付服务器。


5. **用户**：点击“确认支付”，弹出 **指纹验证**。
6. **硬件**：Seed Vault 释放签名。
7. **网络**：Octane 接收交易，补全 Gas 费签名，发送上链。
8. **商家**：通过 `reference` 轮询到账情况，显示“收款成功 10.5 USDC”。

---

### 🚀 方案对比

| 支付类型 | 场景 | 优点 |
| --- | --- | --- |
| **固定金额码** | 超市收银、自动贩卖机 | 用户只需扫码 + 指纹，速度最快。 |
| **自助金额码** | 餐厅桌贴、小费、打赏 | 商家无需为每笔订单换码，一张贴纸搞定。 |
| **交易请求 (Link)** | 会员卡领取、NFT 铸造 | 逻辑最复杂，可以根据用户等级动态给折扣。 |