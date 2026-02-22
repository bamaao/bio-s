# 扫码支付多路由原子交易系统设计

## 系统概述

本系统旨在为扫码支付场景提供智能的多路由选择和原子交易执行能力，确保支付的可靠性、效率和用户体验。

## 核心功能

### 1. 多路由支付支持
- **状态通道支付**：快速、低费用的链下支付
- **直接链上支付**：通用的 Solana Pay 标准支付
- **DEX 自动兑换**：货币不匹配时的自动兑换支付
- **跨链原子交换**：不同区块链间的信任less交换
- **批量原子支付**：多个商户的原子化支付

### 3. 原子交易执行
- **原子性保证**：确保跨多个路由的操作要么全部成功，要么全部失败
- **智能回滚**：失败时自动执行回滚操作，保障资金安全
- **重试机制**：支持带延迟的自动重试功能
- **并行执行**：支持多路由同时执行以提升效率
- **执行监控**：实时监控执行状态和性能指标

### 3. 原子交易保证
- **全有或全无**：多个操作要么全部成功，要么全部回滚
- **状态一致性**：确保支付系统状态的一致性
- **错误恢复**：自动回滚和重试机制

## 系统架构

### 核心组件

```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   QR Scanner    │───▶│  Route Selector  │───▶│ Payment Executor│
└─────────────────┘    └──────────────────┘    └─────────────────┘
        │                       │                       │
        ▼                       ▼                       ▼
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│  QR Parser      │    │ Path Optimizer   │    │ Atomic Manager  │
└─────────────────┘    └──────────────────┘    └─────────────────┘
```

### 数据流

1. **扫码解析**：解析 QR 码中的支付信息
2. **路由分析**：分析可用的支付路径和条件
3. **路径优化**：根据策略选择最优路径
4. **原子执行**：执行选中的支付路径
5. **结果反馈**：返回支付结果和状态

## API 设计

### QR 支付路由配置

```typescript
interface QRPayload {
  merchantAddress: string;
  amount: BigNumber;
  currency: string;
  reference: string;
  // 可选的路由提示
  preferredRoute?: PaymentMethod;
  maxFee?: BigNumber;
  minSpeed?: number; // 毫秒
  allowMultiRoute?: boolean;
}

interface RouteOption {
  method: PaymentMethod;
  estimatedFee: BigNumber;
  estimatedTime: number; // 毫秒
  successProbability: number; // 0-1
  requires: string[]; // 需要的条件
}
```

### 路由选择策略

```typescript
enum RoutingStrategy {
  COST_OPTIMIZED = 'cost',      // 成本优先
  SPEED_OPTIMIZED = 'speed',    // 速度优先
  RELIABILITY_OPTIMIZED = 'reliability', // 可靠性优先
  BALANCED = 'balanced'         // 综合平衡
}

interface RoutingConfig {
  strategy: RoutingStrategy;
  maxRoutes: number;
  timeout: number;
  fallbackEnabled: boolean;
}
```

## 实现细节

### 1. 路径发现模块

```typescript
class PathDiscovery {
  async discoverRoutes(payload: QRPayload): Promise<RouteOption[]> {
    const routes: RouteOption[] = [];
    
    // 检查状态通道可用性
    if (await this.canUseStateChannel(payload)) {
      routes.push({
        method: 'state_channel',
        estimatedFee: new BigNumber(0),
        estimatedTime: 50,
        successProbability: 0.95,
        requires: ['aggregator', 'channel']
      });
    }
    
    // 检查直接支付
    routes.push({
      method: 'direct_onchain',
      estimatedFee: await this.estimateOnchainFee(),
      estimatedTime: 3000,
      successProbability: 0.99,
      requires: ['rpc']
    });
    
    // 检查 DEX 兑换
    if (await this.needsCurrencySwap(payload)) {
      routes.push({
        method: 'dex_swap',
        estimatedFee: await this.estimateSwapFee(),
        estimatedTime: 8000,
        successProbability: 0.90,
        requires: ['dex', 'liquidity']
      });
    }
    
    return routes;
  }
}
```

### 2. 路径优化算法

```typescript
class PathOptimizer {
  optimize(routes: RouteOption[], strategy: RoutingStrategy): RouteOption[] {
    switch (strategy) {
      case RoutingStrategy.COST_OPTIMIZED:
        return routes.sort((a, b) => a.estimatedFee.comparedTo(b.estimatedFee));
      
      case RoutingStrategy.SPEED_OPTIMIZED:
        return routes.sort((a, b) => a.estimatedTime - b.estimatedTime);
      
      case RoutingStrategy.RELIABILITY_OPTIMIZED:
        return routes.sort((b, a) => a.successProbability - b.successProbability);
      
      case RoutingStrategy.BALANCED:
        return routes.sort((a, b) => {
          // 综合评分：费用权重0.4，时间权重0.3，可靠性权重0.3
          const scoreA = this.calculateScore(a);
          const scoreB = this.calculateScore(b);
          return scoreB - scoreA;
        });
    }
  }
  
  private calculateScore(route: RouteOption): number {
    // 标准化各指标到 0-1 范围
    const feeScore = 1 - (route.estimatedFee.toNumber() / MAX_FEE);
    const timeScore = 1 - (route.estimatedTime / MAX_TIME);
    const reliabilityScore = route.successProbability;
    
    return feeScore * 0.4 + timeScore * 0.3 + reliabilityScore * 0.3;
  }
}
```

### 3. 原子执行器

```typescript
class AtomicPaymentExecutor {
  async executeRoute(payload: QRPayload, route: RouteOption): Promise<PaymentResult> {
    try {
      // 验证前置条件
      await this.validateRequirements(route.requires);
      
      // 开始原子交易
      const atomicTx = await this.atomicManager.beginTransaction();
      
      switch (route.method) {
        case 'state_channel':
          await this.executeStateChannelPayment(atomicTx, payload);
          break;
          
        case 'direct_onchain':
          await this.executeDirectPayment(atomicTx, payload);
          break;
          
        case 'dex_swap':
          await this.executeDEXSwapPayment(atomicTx, payload);
          break;
          
        case 'atomic_batch':
          await this.executeBatchPayment(atomicTx, payload);
          break;
      }
      
      // 提交原子交易
      await this.atomicManager.commitTransaction(atomicTx);
      
      return {
        success: true,
        paymentMethod: route.method,
        transactionId: atomicTx.id,
        fee: route.estimatedFee,
        executionTime: Date.now() - atomicTx.startTime
      };
      
    } catch (error) {
      // 回滚所有操作
      await this.atomicManager.rollbackTransaction();
      throw error;
    }
  }
}
```

## 错误处理和重试

### 重试策略

```typescript
interface RetryConfig {
  maxAttempts: number;
  backoffBase: number; // 毫秒
  backoffMultiplier: number;
  maxBackoff: number;
}

class PaymentRetryHandler {
  async executeWithRetry(
    executor: () => Promise<PaymentResult>,
    config: RetryConfig
  ): Promise<PaymentResult> {
    let lastError: Error;
    
    for (let attempt = 1; attempt <= config.maxAttempts; attempt++) {
      try {
        return await executor();
      } catch (error) {
        lastError = error;
        
        if (attempt < config.maxAttempts) {
          const delay = Math.min(
            config.backoffBase * Math.pow(config.backoffMultiplier, attempt - 1),
            config.maxBackoff
          );
          await this.sleep(delay);
        }
      }
    }
    
    throw lastError;
  }
}
```

## 监控和指标

### 关键指标

```typescript
interface PaymentMetrics {
  // 路由相关
  routeDiscoveryTime: number;
  routeSelectionTime: number;
  routeSuccessRate: number;
  
  // 执行相关
  executionSuccessRate: number;
  averageExecutionTime: number;
  feeEfficiency: number; // 实际费用 vs 估算费用
  
  // 用户体验
  userSatisfaction: number;
  retryRate: number;
  fallbackUsage: number;
}
```

## 安全考虑

### 1. 路由安全验证
- 验证所有路由选项的合法性
- 检查商户地址的有效性
- 验证金额和货币的正确性

### 2. 原子性保证
- 使用数据库事务确保状态一致性
- 实现完善的回滚机制
- 记录所有操作日志用于审计

### 3. 防重放攻击
- 使用一次性引用号
- 实现时间戳验证
- 添加随机数防止预测

## 性能优化

### 1. 缓存策略
- 缓存路由发现结果
- 缓存费用估算数据
- 缓存 DEX 流动性信息

### 2. 并行处理
- 并行查询多个路由选项
- 并行验证前置条件
- 异步执行非关键操作

### 3. 预计算
- 预计算常用路径的费用
- 预加载 DEX 价格信息
- 预验证商户信息

## 部署架构

### 服务组件

```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   Mobile App    │───▶│  Payment Router  │───▶│ Aggregator Node │
└─────────────────┘    └──────────────────┘    └─────────────────┘
                              │
                              ▼
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   Merchant UI   │───▶│  Route Database  │───▶│ DEX API         │
└─────────────────┘    └──────────────────┘    └─────────────────┘
```

## 后续扩展

### 1. 机器学习优化
- 基于历史数据优化路由选择
- 预测成功率和执行时间
- 动态调整策略权重

### 2. 多链支持
- 扩展到其他区块链
- 实现跨链路由优化
- 支持更多货币类型

### 3. 智能合约集成
- 在链上实现路由逻辑
- 使用预言机获取实时数据
- 实现去中心化路由发现

## 总结

本设计提供了一个完整的扫码支付多路由原子交易解决方案，具有以下特点：

✅ **智能路由**：自动选择最优支付路径
✅ **原子保证**：确保支付的一致性和可靠性
✅ **灵活配置**：支持多种优化策略
✅ **易于扩展**：模块化设计便于功能扩展
✅ **性能优化**：高效的缓存和并行处理机制
✅ **安全保障**：完善的错误处理和安全验证

该系统将显著提升扫码支付的用户体验和系统可靠性。