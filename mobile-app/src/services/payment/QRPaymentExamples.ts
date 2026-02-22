/**
 * 扫码支付路由使用示例
 */

import BigNumber from 'bignumber.js';
import { RoutingStrategy } from './QRRouter';

// 示例支付载荷
interface PaymentExample {
  name: string;
  payload: any;
  config?: any;
}

// 基本支付示例
export const basicPaymentExample: PaymentExample = {
  name: '基本扫码支付',
  payload: {
    merchantAddress: 'merchant_pubkey_here',
    amount: new BigNumber('1000000'), // 1 USDC
    currency: 'USDC',
    reference: 'order_123'
  }
};

// 成本优化示例
export const costOptimizedExample: PaymentExample = {
  name: '成本优化支付',
  payload: {
    merchantAddress: 'merchant_pubkey_here',
    amount: new BigNumber('50000000'), // 50 USDC
    currency: 'USDC',
    reference: 'expensive_order',
    maxFee: new BigNumber('100000') // 最大 0.1 SOL 费用
  },
  config: {
    strategy: RoutingStrategy.COST_OPTIMIZED,
    minSuccessProbability: 0.9
  }
};

// 速度优先示例
export const speedOptimizedExample: PaymentExample = {
  name: '速度优先支付',
  payload: {
    merchantAddress: 'merchant_pubkey_here',
    amount: new BigNumber('1000000'), // 1 USDC
    currency: 'USDC',
    reference: 'urgent_order',
    minSpeed: 1000 // 要求 1 秒内完成
  },
  config: {
    strategy: RoutingStrategy.SPEED_OPTIMIZED,
    maxRoutes: 2
  }
};

// 批量支付示例
export const batchPaymentExample: PaymentExample = {
  name: '批量支付',
  payload: {
    merchantAddress: 'primary_merchant',
    amount: new BigNumber('0'),
    currency: 'USDC',
    reference: 'batch_order_123',
    isMultiMerchant: true,
    batchPayments: [
      {
        merchantAddress: 'merchant_1',
        amount: new BigNumber('2000000'), // 2 USDC
        reference: 'item_1'
      },
      {
        merchantAddress: 'merchant_2',
        amount: new BigNumber('3000000'), // 3 USDC
        reference: 'item_2'
      }
    ]
  }
};

// DEX 兑换示例
export const dexPaymentExample: PaymentExample = {
  name: 'DEX 兑换支付',
  payload: {
    merchantAddress: 'merchant_pubkey_here',
    amount: new BigNumber('10000000'), // 10 USDC
    currency: 'USDC',
    reference: 'swap_order',
    userToken: 'native' // 用户持有 SOL
  }
};

// 跨链支付示例
export const crossChainExample: PaymentExample = {
  name: '跨链支付',
  payload: {
    merchantAddress: 'eth_merchant_address',
    amount: new BigNumber('50000000'), // 50 USDC
    currency: 'USDC',
    reference: 'cross_chain_order',
    fromNetwork: 'Solana',
    toNetwork: 'Ethereum'
  }
};

// 约束条件支付示例
export const constrainedExample: PaymentExample = {
  name: '约束条件支付',
  payload: {
    merchantAddress: 'merchant_pubkey_here',
    amount: new BigNumber('25000000'), // 25 USDC
    currency: 'USDC',
    reference: 'constrained_order',
    maxFee: new BigNumber('50000'), // 最大 0.05 SOL
    minSpeed: 5000, // 最快 5 秒
    preferredRoute: 'state_channel'
  },
  config: {
    strategy: RoutingStrategy.BALANCED,
    minSuccessProbability: 0.95
  }
};

// 所有示例
export const allExamples: PaymentExample[] = [
  basicPaymentExample,
  costOptimizedExample,
  speedOptimizedExample,
  batchPaymentExample,
  dexPaymentExample,
  crossChainExample,
  constrainedExample
];

// 使用说明
export const usageInstructions = `
🚀 扫码支付路由系统使用说明

1. 基本使用:
   const router = createQRRouter();
   const route = await router.selectRoute(payload);

2. 带配置的使用:
   const route = await router.selectRoute(payload, config);

3. 获取备选路由:
   const routes = await router.getAlternativeRoutes(payload, config);

4. 支持的路由策略:
   - COST_OPTIMIZED: 成本优先
   - SPEED_OPTIMIZED: 速度优先  
   - RELIABILITY_OPTIMIZED: 可靠性优先
   - BALANCED: 综合平衡

5. 约束条件:
   - maxFee: 最大接受费用
   - minSpeed: 最小执行速度
   - preferredRoute: 首选路由方式
   - isMultiMerchant: 是否批量支付
`;

export default {
  basicPaymentExample,
  costOptimizedExample,
  speedOptimizedExample,
  batchPaymentExample,
  dexPaymentExample,
  crossChainExample,
  constrainedExample,
  allExamples,
  usageInstructions
};