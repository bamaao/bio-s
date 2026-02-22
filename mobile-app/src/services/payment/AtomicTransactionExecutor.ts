/**
 * 多路由原子交易执行器
 * 负责执行通过路由选择器选出的最优支付路径
 */

import BigNumber from 'bignumber.js';
import { RouteOption, QRPayload } from './QRRouter';
import { PaymentFlow, PaymentFlowConfig, PaymentResult } from './PaymentFlow';
import { getChannelManager } from '../channels/ChannelManager';
import { Channel } from '@shared/channel-logic';

// 原子交易执行配置
export interface AtomicExecutionConfig {
  maxRetries: number;
  retryDelay: number; // 毫秒
  timeout: number; // 毫秒
  rollbackOnFailure: boolean;
}

// 执行上下文
export interface ExecutionContext {
  route: RouteOption;
  payload: QRPayload;
  config: AtomicExecutionConfig;
  startTime: number;
  attempt: number;
}

// 执行结果
export interface ExecutionResult {
  success: boolean;
  route: RouteOption;
  result?: PaymentResult;
  error?: string;
  executionTime: number;
  attempt: number;
  rollbackPerformed: boolean;
}

// 原子交易执行器
export class AtomicTransactionExecutor {
  private paymentFlow: PaymentFlow;
  private defaultConfig: AtomicExecutionConfig;

  constructor(paymentFlow: PaymentFlow) {
    this.paymentFlow = paymentFlow;
    this.defaultConfig = {
      maxRetries: 3,
      retryDelay: 1000,
      timeout: 30000,
      rollbackOnFailure: true
    };
  }

  /**
   * 执行选定的路由
   */
  async executeRoute(
    route: RouteOption,
    payload: QRPayload,
    config: Partial<AtomicExecutionConfig> = {}
  ): Promise<ExecutionResult> {
    const executionConfig = { ...this.defaultConfig, ...config };
    const context: ExecutionContext = {
      route,
      payload,
      config: executionConfig,
      startTime: Date.now(),
      attempt: 1
    };

    console.log('[AtomicExecutor] 开始执行路由:', route.method);

    try {
      // 执行路由特定的支付逻辑
      const result = await this.executeRouteSpecificLogic(context);
      
      const executionTime = Date.now() - context.startTime;
      
      console.log('[AtomicExecutor] 路由执行完成:', {
        method: route.method,
        success: result.success,
        executionTime
      });

      return {
        success: result.success,
        route,
        result,
        executionTime,
        attempt: context.attempt,
        rollbackPerformed: false
      };

    } catch (error) {
      const executionTime = Date.now() - context.startTime;
      console.error('[AtomicExecutor] 路由执行失败:', error);

      // 执行回滚（如果需要）
      let rollbackPerformed = false;
      if (executionConfig.rollbackOnFailure) {
        try {
          await this.performRollback(context);
          rollbackPerformed = true;
        } catch (rollbackError) {
          console.error('[AtomicExecutor] 回滚失败:', rollbackError);
        }
      }

      return {
        success: false,
        route,
        error: (error as Error).message,
        executionTime,
        attempt: context.attempt,
        rollbackPerformed
      };
    }
  }

  /**
   * 执行路由特定的支付逻辑
   */
  private async executeRouteSpecificLogic(context: ExecutionContext): Promise<PaymentResult> {
    const { route, payload } = context;

    switch (route.method) {
      case 'state_channel':
        return await this.executeStateChannelPayment(payload);
      
      case 'direct_onchain':
        return await this.executeDirectPayment(payload);
      
      case 'atomic_batch':
        return await this.executeBatchPayment(payload);
      
      case 'dex_swap':
        return await this.executeDEXSwapPayment(payload);
      
      case 'cross_chain_swap':
        return await this.executeCrossChainPayment(payload);
      
      default:
        throw new Error(`不支持的支付方式: ${route.method}`);
    }
  }

  /**
   * 状态通道支付执行
   */
  private async executeStateChannelPayment(payload: QRPayload): Promise<PaymentResult> {
    console.log('[AtomicExecutor] 执行状态通道支付');
    
    const config: PaymentFlowConfig = {
      merchantAddress: payload.merchantAddress,
      amount: payload.amount,
      currency: payload.currency,
      reference: payload.reference,
      aggregatorAddress: 'default_aggregator', // 实际应用中应该从配置获取
      channelId: this.findBestChannel(payload.amount)
    };

    return await this.paymentFlow.executePayment(config);
  }

  /**
   * 直接链上支付执行
   */
  private async executeDirectPayment(payload: QRPayload): Promise<PaymentResult> {
    console.log('[AtomicExecutor] 执行直接链上支付');
    
    const config: PaymentFlowConfig = {
      merchantAddress: payload.merchantAddress,
      amount: payload.amount,
      currency: payload.currency,
      reference: payload.reference
      // 不指定聚合器，将使用直接支付
    };

    return await this.paymentFlow.executePayment(config);
  }

  /**
   * 批量支付执行
   */
  private async executeBatchPayment(payload: QRPayload): Promise<PaymentResult> {
    console.log('[AtomicExecutor] 执行批量支付');
    
    if (!payload.isMultiMerchant || !payload.batchPayments) {
      throw new Error('批量支付需要 isMultiMerchant 和 batchPayments 参数');
    }

    const config: PaymentFlowConfig = {
      merchantAddress: payload.merchantAddress,
      amount: payload.amount,
      currency: payload.currency,
      reference: payload.reference,
      isMultiMerchant: true,
      batchPayments: payload.batchPayments?.map(payment => ({
        ...payment,
        reference: payment.reference || 'batch_payment'
      })) || [],
      channelId: this.findBestChannel(
        payload.batchPayments.reduce((sum, p) => sum.plus(p.amount), new BigNumber(0))
      )
    };

    return await this.paymentFlow.executePayment(config);
  }

  /**
   * DEX 兑换支付执行
   */
  private async executeDEXSwapPayment(payload: QRPayload): Promise<PaymentResult> {
    console.log('[AtomicExecutor] 执行 DEX 兑换支付');
    
    if (!payload.userToken) {
      throw new Error('DEX 支付需要 userToken 参数');
    }

    const config: PaymentFlowConfig = {
      merchantAddress: payload.merchantAddress,
      amount: payload.amount,
      currency: payload.currency,
      reference: payload.reference,
      userToken: payload.userToken,
      slippageTolerance: 100 // 1% 滑点容忍度
    };

    return await this.paymentFlow.executePayment(config);
  }

  /**
   * 跨链支付执行
   */
  private async executeCrossChainPayment(payload: QRPayload): Promise<PaymentResult> {
    console.log('[AtomicExecutor] 执行跨链支付');
    
    if (!payload.fromNetwork || !payload.toNetwork) {
      throw new Error('跨链支付需要 fromNetwork 和 toNetwork 参数');
    }

    const config: PaymentFlowConfig = {
      merchantAddress: payload.merchantAddress,
      amount: payload.amount,
      currency: payload.currency,
      reference: payload.reference,
      fromNetwork: payload.fromNetwork as any,
      toNetwork: payload.toNetwork as any
    };

    return await this.paymentFlow.executePayment(config);
  }

  /**
   * 查找最佳通道
   */
  private findBestChannel(amount: BigNumber): string | undefined {
    const channelManager = getChannelManager();
    const activeChannels = channelManager.getActiveChannels();
    
    // 查找余额足够的通道
    const suitableChannels = activeChannels.filter(channel => {
      const channelBalance = new BigNumber(channel.userBalance);
      return channelBalance.isGreaterThanOrEqualTo(amount);
    });

    if (suitableChannels.length === 0) {
      return undefined;
    }

    // 选择余额最接近的通道（避免浪费）
    suitableChannels.sort((a, b) => {
      const diffA = new BigNumber(a.userBalance).minus(amount).abs();
      const diffB = new BigNumber(b.userBalance).minus(amount).abs();
      return diffA.minus(diffB).toNumber();
    });

    return suitableChannels[0].channelId;
  }

  /**
   * 执行回滚操作
   */
  private async performRollback(context: ExecutionContext): Promise<void> {
    console.log('[AtomicExecutor] 执行回滚操作');
    
    // 根据不同的路由类型执行相应的回滚逻辑
    switch (context.route.method) {
      case 'state_channel':
        await this.rollbackStateChannel(context);
        break;
      
      case 'atomic_batch':
        await this.rollbackBatchPayment(context);
        break;
      
      // 其他类型的回滚逻辑可以在这里添加
      default:
        console.log('[AtomicExecutor] 该路由类型无需特殊回滚');
    }
  }

  /**
   * 状态通道回滚
   */
  private async rollbackStateChannel(context: ExecutionContext): Promise<void> {
    console.log('[AtomicExecutor] 回滚状态通道操作');
    // 实际的回滚逻辑会涉及：
    // 1. 恢复通道状态到执行前的状态
    // 2. 撤销任何已签名的状态更新
    // 3. 通知聚合器取消操作
    // 这里是简化实现
  }

  /**
   * 批量支付回滚
   */
  private async rollbackBatchPayment(context: ExecutionContext): Promise<void> {
    console.log('[AtomicExecutor] 回滚批量支付操作');
    // 批量支付的回滚需要：
    // 1. 撤销所有已执行的支付
    // 2. 恢复所有相关通道的状态
    // 3. 确保原子性（要么全部回滚，要么全部不回滚）
  }

  /**
   * 带重试的执行
   */
  async executeWithRetry(
    route: RouteOption,
    payload: QRPayload,
    config: Partial<AtomicExecutionConfig> = {}
  ): Promise<ExecutionResult> {
    const executionConfig = { ...this.defaultConfig, ...config };
    
    for (let attempt = 1; attempt <= executionConfig.maxRetries; attempt++) {
      console.log(`[AtomicExecutor] 第 ${attempt} 次尝试执行路由: ${route.method}`);
      
      const result = await this.executeRoute(route, payload, executionConfig);
      
      if (result.success) {
        console.log(`[AtomicExecutor] 第 ${attempt} 次尝试成功`);
        return result;
      }
      
      if (attempt < executionConfig.maxRetries) {
        console.log(`[AtomicExecutor] 第 ${attempt} 次尝试失败，等待 ${executionConfig.retryDelay}ms 后重试`);
        await this.sleep(executionConfig.retryDelay);
      }
    }
    
    console.log(`[AtomicExecutor] 所有 ${executionConfig.maxRetries} 次尝试都失败了`);
    return await this.executeRoute(route, payload, executionConfig);
  }

  /**
   * 睡眠函数
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// 多路由执行协调器
export class MultiRouteCoordinator {
  private executor: AtomicTransactionExecutor;
  private paymentFlow: PaymentFlow;

  constructor(paymentFlow: PaymentFlow) {
    this.paymentFlow = paymentFlow;
    this.executor = new AtomicTransactionExecutor(paymentFlow);
  }

  /**
   * 执行多个路由（备用方案）
   */
  async executeMultipleRoutes(
    routes: RouteOption[],
    payload: QRPayload,
    config: Partial<AtomicExecutionConfig> = {}
  ): Promise<ExecutionResult[]> {
    console.log(`[MultiRouteCoordinator] 开始执行 ${routes.length} 个备选路由`);
    
    const results: ExecutionResult[] = [];
    
    for (const route of routes) {
      console.log(`[MultiRouteCoordinator] 尝试路由: ${route.method}`);
      
      const result = await this.executor.executeWithRetry(route, payload, config);
      results.push(result);
      
      if (result.success) {
        console.log(`[MultiRouteCoordinator] 路由 ${route.method} 执行成功`);
        break; // 成功后停止尝试其他路由
      }
      
      console.log(`[MultiRouteCoordinator] 路由 ${route.method} 执行失败: ${result.error}`);
    }
    
    return results;
  }

  /**
   * 并行执行多个路由
   */
  async executeRoutesParallel(
    routes: RouteOption[],
    payload: QRPayload,
    config: Partial<AtomicExecutionConfig> = {}
  ): Promise<ExecutionResult[]> {
    console.log(`[MultiRouteCoordinator] 并行执行 ${routes.length} 个路由`);
    
    // 并行执行所有路由
    const executionPromises = routes.map(route => 
      this.executor.executeWithRetry(route, payload, config)
    );
    
    const results = await Promise.all(executionPromises);
    
    // 找到第一个成功的执行结果
    const successfulResult = results.find(result => result.success);
    
    if (successfulResult) {
      console.log(`[MultiRouteCoordinator] 并行执行成功，使用路由: ${successfulResult.route.method}`);
      return [successfulResult];
    }
    
    console.log('[MultiRouteCoordinator] 所有并行路由都失败了');
    return results;
  }

  /**
   * 获取最佳执行结果
   */
  getBestResult(results: ExecutionResult[]): ExecutionResult | null {
    // 优先选择成功的执行结果
    const successfulResults = results.filter(result => result.success);
    if (successfulResults.length > 0) {
      // 选择执行时间最短的成功结果
      return successfulResults.sort((a, b) => a.executionTime - b.executionTime)[0];
    }
    
    // 如果都没有成功，返回执行时间最短的失败结果
    return results.sort((a, b) => a.executionTime - b.executionTime)[0] || null;
  }
}

// 导出工厂函数
export function createAtomicTransactionExecutor(paymentFlow: PaymentFlow): AtomicTransactionExecutor {
  return new AtomicTransactionExecutor(paymentFlow);
}

export function createMultiRouteCoordinator(paymentFlow: PaymentFlow): MultiRouteCoordinator {
  return new MultiRouteCoordinator(paymentFlow);
}