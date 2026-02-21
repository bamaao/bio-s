要升级到“USDC + Gasless（代付）”支付，你需要配置一个 **Octane Relayer** 服务器。它的角色是：**接收用户的 USDC 小额手续费，并代用户支付链上的 SOL Gas 费。**

以下是实现这一闭环的详细配置指南。

---

## 1. Octane Relayer 后端配置 (`config.json`)

你需要部署一个 Octane 实例（可以部署在 Vercel 或自己的服务器上）。核心在于配置 `endpoints`，让它支持 USDC 支付。

```json
{
  "feePayer": "你的代付账户私钥 (Base58)",
  "rpcUrl": "https://api.devnet.solana.com",
  "maxUserTransactionLen": 1232,
  "endpoints": {
    "transfer": {
      "tokens": [
        {
          "mint": "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYJJ1q1RndXn", // Devnet USDC
          "account": "你的代付账户的 USDC ATA 地址",
          "decimals": 6,
          "fee": 5000 // 每次代付收取的 USDC 数量（单位：微位，0.005 USDC）
        }
      ]
    }
  }
}

```

---

## 2. 移动端构建“双指令”交易

当用户扫码后，你的 App 需要构建一个包含**两条指令**的原子交易：

1. **支付指令**：给商家转账（例如 5 USDC）。
2. **手续费指令**：给 Octane 转账（例如 0.005 USDC）。

```typescript
import { createTransferCheckedInstruction, getAssociatedTokenAddress } from '@solana/spl-token';

const createGaslessUsdcTx = async (amount: number, recipient: PublicKey, reference: PublicKey) => {
    // 1. 获取相关 ATA 地址
    const userAta = await getAssociatedTokenAddress(USDC_MINT, userPubkey);
    const merchantAta = await getAssociatedTokenAddress(USDC_MINT, recipient);
    const relayerAta = new PublicKey("Octane配置中的代付账户USDC地址");

    const transaction = new Transaction();

    // 2. 指令 A: 给商家转账
    transaction.add(
        createTransferCheckedInstruction(
            userAta, USDC_MINT, merchantAta, userPubkey, 
            amount * 1_000_000, 6
        )
    );

    // 3. 指令 B: 给 Relayer 转手续费 (Gasless 的代价)
    transaction.add(
        createTransferCheckedInstruction(
            userAta, USDC_MINT, relayerAta, userPubkey, 
            5000, 6 // 对应 config.json 中的 fee
        )
    );

    // 关键：将商家端需要的 reference 放入交易
    transaction.instructions[0].keys.push({ pubkey: reference, isSigner: false, isWritable: false });

    // 4. 设置 Fee Payer 为 Octane 的地址
    transaction.feePayer = new PublicKey("Octane的代付钱包公钥");
    
    return transaction;
};

```

---

## 3. 完整的支付工作流

1. **扫描 (App)**：识别出商家的 USDC 地址和金额。
2. **构建 (App)**：生成上述“双指令”交易，并设置 `feePayer` 为 Octane。
3. **签名 (App/Mobile)**：调起 **Passkey/指纹**。此时用户签署的是一个“半成品”交易（缺少 Fee Payer 的签名）。
4. **发送 (App -> Octane)**：将签名后的交易 Base64 发送给 Octane 的 `/transfer` 接口。
5. **完成 (Octane -> Chain)**：Octane 检查手续费指令是否正确，然后补上自己的签名，提交到 Solana 网络。

---

## 4. 商家端：如何验证 USDC 支付

商家端不需要知道中间是否存在代付。它只需要通过 `reference` 账户在链上查找：*“有没有一笔成功的交易，其中包含了转给我 [Amount] USDC 的指令，并且带有我的 [Reference] 标记？”*

```typescript
// 商家端验证逻辑
const signatureInfo = await findReference(connection, reference);
const response = await validateTransfer(connection, signatureInfo.signature, {
    recipient: merchantWallet,
    amount: new BigNumber(5), // 5 USDC
    splToken: USDC_MINT,
});

```

---

## 💡 开发者避坑指南

* **租金 (Rent)**：如果商家或用户的 USDC ATA 账户还没开通，第一笔交易会因为需要支付“开户租金”而变贵。建议在 Octane 中开启 `createAccount` 辅助功能。
* **计算预算 (Compute Budget)**：代付交易通常包含多条指令，建议在 App 端显式添加 `setComputeUnitPrice` 指令来提高优先级，防止在网络拥堵时被丢弃。
* **Devnet 精度**：务必确认 USDC 的精度。主网和主流测试网通常是 **6** 位。