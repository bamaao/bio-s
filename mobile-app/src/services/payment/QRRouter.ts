/**
 * 扫码支付路由选择器
 * 智能选择最优的支付路径
 */

import BigNumber from 'bignumber.js';
import { PaymentFlowConfig, PaymentResult } from './PaymentFlow';
// 使用现有的管理器类
import { ChannelManager } from '../channels/ChannelManager';
import AggregatorClientManager from '../websocket/AggregatorClient';
import { getDEXManager } from '../dex/DEXManager';
import { getCrossChainManager } from '../crosschain/CrossChainSwap';

// 路由策略枚举
export enum RoutingStrategy {
  COST_OPTIMIZED = 'cost',
  SPEED_OPTIMIZED = 'speed',
  RELIABILITY_OPTIMIZED = 'reliability',
  BALANCED = 'balanced'
}

// 路由选项接口
export type PaymentMethod = 'state_channel' | 'direct_onchain' | 'atomic_batch' | 'dex_swap' | 'cross_chain_swap';

export interface RouteOption {
  method: PaymentMethod;
  estimatedFee: BigNumber;
  estimatedTime: number; // 毫秒
  successProbability: number; // 0-1
  requires: string[]; // 需要的前置条件
  confidence: number; // 估算置信度 0-1
  metadata?: Record<string, any>; // 额外元数据
}

// QR 支付载荷
export interface QRPayload {
  merchantAddress: string;
  amount: BigNumber;
  currency: string;
  reference: string;
  userToken?: string; // 用户持有的代币
  preferredRoute?: PaymentMethod;
  maxFee?: BigNumber;
  minSpeed?: number;
  allowMultiRoute?: boolean;
  fromNetwork?: string;
  toNetwork?: string;
  isMultiMerchant?: boolean;
  batchPayments?: Array<{
    merchantAddress: string;
    amount: BigNumber;
    reference?: string;
  }>;
}

// 路由配置
export interface RoutingConfig {
  strategy: RoutingStrategy;
  maxRoutes: number;
  timeout: number; // 毫秒
  fallbackEnabled: boolean;
  minSuccessProbability: number;
}

// 路径发现器
export class PathDiscovery {
  private channelManager: ChannelManager;
  private aggregatorClient: any; // ReturnType<typeof AggregatorClientManager.getClient>
  private dexManager: ReturnType<typeof getDEXManager>;
  private crossChainManager: ReturnType<typeof getCrossChainManager>;

  constructor(
    channelManager: ChannelManager,
    aggregatorClient: any,
    dexManager: ReturnType<typeof getDEXManager>,
    crossChainManager: ReturnType<typeof getCrossChainManager>
  ) {
    this.channelManager = channelManager;
    this.aggregatorClient = aggregatorClient;
    this.dexManager = dexManager;
    this.crossChainManager = crossChainManager;
  }

  /**
   * 发现所有可用的支付路径
   */
  async discoverRoutes(payload: QRPayload): Promise<RouteOption[]> {
    const routes: RouteOption[] = [];
    const startTime = Date.now();

    try {
      // 检查批量支付
      if (payload.isMultiMerchant && payload.batchPayments && payload.batchPayments.length > 1) {
        const batchRoute = await this.discoverBatchRoute(payload);
        if (batchRoute) routes.push(batchRoute);
      }

      // 检查状态通道支付
      const stateChannelRoute = await this.discoverStateChannelRoute(payload);
      if (stateChannelRoute) routes.push(stateChannelRoute);

      // 检查直接链上支付
      const directRoute = await this.discoverDirectRoute(payload);
      if (directRoute) routes.push(directRoute);

      // 检查 DEX 兑换支付
      const dexRoute = await this.discoverDEXRoute(payload);
      if (dexRoute) routes.push(dexRoute);

      // 检查跨链支付
      const crossChainRoute = await this.discoverCrossChainRoute(payload);
      if (crossChainRoute) routes.push(crossChainRoute);

      console.log(`[PathDiscovery] Found ${routes.length} routes in ${Date.now() - startTime}ms`);
      return routes;

    } catch (error) {
      console.error('[PathDiscovery] Error discovering routes:', error);
      throw new Error(`Failed to discover payment routes: ${(error as Error).message}`);
    }
  }

  private async discoverBatchRoute(payload: QRPayload): Promise<RouteOption | null> {
    try {
      // 检查是否有可用的聚合器通道
      const hasChannel = this.channelManager.getActiveChannels().length > 0;
      
      if (!hasChannel) return null;

      // 检查所有商户是否在同一个聚合器网络中
      const merchantsInNetwork = await this.checkMerchantsInNetwork(payload.batchPayments || []);
      
      if (!merchantsInNetwork) return null;

      // 计算总金额
      const totalAmount = (payload.batchPayments || []).reduce(
        (sum, payment) => sum.plus(payment.amount),
        new BigNumber(0)
      );

      return {
        method: 'atomic_batch',
        estimatedFee: new BigNumber(0),
        estimatedTime: 100, // 原子批量支付很快
        successProbability: 0.95,
        requires: ['aggregator', 'channel', 'batch_support'],
        confidence: 0.9,
        metadata: {
          totalAmount,
          merchantCount: payload.batchPayments?.length || 0
        }
      };
    } catch (error) {
      console.warn('[PathDiscovery] Batch route discovery failed:', error);
      return null;
    }
  }

  private async discoverStateChannelRoute(payload: QRPayload): Promise<RouteOption | null> {
    try {
      // 检查是否有可用的聚合器
      const aggregatorAvailable = await this.aggregatorClient.isAvailable();
      if (!aggregatorAvailable) return null;

      // 检查是否有活跃通道
      const activeChannels = this.channelManager.getActiveChannels();
      if (activeChannels.length === 0) return null;

      // 检查通道余额
      const channelBalance = activeChannels.reduce((sum, channel) => 
        sum.plus(new BigNumber(channel.userBalance)), 
        new BigNumber(0)
      );
      if (channelBalance.lt(payload.amount)) return null;

      return {
        method: 'state_channel',
        estimatedFee: new BigNumber(0),
        estimatedTime: 50, // 状态通道支付极快
        successProbability: 0.98,
        requires: ['aggregator', 'channel'],
        confidence: 0.95
      };
    } catch (error) {
      console.warn('[PathDiscovery] State channel route discovery failed:', error);
      return null;
    }
  }

  private async discoverDirectRoute(payload: QRPayload): Promise<RouteOption | null> {
    try {
      // 估算链上费用
      const fee = await this.estimateOnchainFee();
      
      return {
        method: 'direct_onchain',
        estimatedFee: fee,
        estimatedTime: 3000, // 典型的确认时间
        successProbability: 0.99,
        requires: ['rpc_connection'],
        confidence: 0.98
      };
    } catch (error) {
      console.warn('[PathDiscovery] Direct route discovery failed:', error);
      return null;
    }
  }

  private async discoverDEXRoute(payload: QRPayload): Promise<RouteOption | null> {
    try {
      // 检查是否需要货币兑换
      const needsSwap = payload.userToken && payload.userToken !== payload.currency;
      if (!needsSwap) return null;

      // 检查 DEX 流动性 (模拟检查)
      const hasLiquidity = true; // 暂时假设总是有流动性
      
      if (!hasLiquidity) return null;

      // 估算兑换费用 (模拟估算)
      const swapFee = new BigNumber(10000); // 0.01 SOL 估算费用

      return {
        method: 'dex_swap',
        estimatedFee: swapFee,
        estimatedTime: 8000, // 包含兑换和支付时间
        successProbability: 0.90,
        requires: ['dex_support', 'liquidity'],
        confidence: 0.85,
        metadata: {
          fromToken: payload.userToken,
          toToken: payload.currency
        }
      };
    } catch (error) {
      console.warn('[PathDiscovery] DEX route discovery failed:', error);
      return null;
    }
  }

  private async discoverCrossChainRoute(payload: QRPayload): Promise<RouteOption | null> {
    try {
      const isCrossChain = payload.fromNetwork && payload.toNetwork && 
                          payload.fromNetwork !== payload.toNetwork;
      
      if (!isCrossChain) return null;

      // 检查跨链支持 (模拟检查)
      const supported = true; // 暂时假设总是支持
      
      if (!supported) return null;

      // 估算跨链费用 (模拟估算)
      const crossChainFee = new BigNumber(50000); // 0.05 SOL 估算费用

      return {
        method: 'cross_chain_swap',
        estimatedFee: crossChainFee,
        estimatedTime: 300000, // 5分钟跨链时间
        successProbability: 0.85,
        requires: ['cross_chain_support'],
        confidence: 0.80,
        metadata: {
          fromNetwork: payload.fromNetwork,
          toNetwork: payload.toNetwork
        }
      };
    } catch (error) {
      console.warn('[PathDiscovery] Cross-chain route discovery failed:', error);
      return null;
    }
  }

  private async estimateOnchainFee(): Promise<BigNumber> {
    // 这里应该调用实际的费用估算服务
    // 暂时返回一个估算值
    return new BigNumber(5000); // 0.005 SOL
  }

  private async checkMerchantsInNetwork(merchants: Array<{merchantAddress: string}>): Promise<boolean> {
    // 检查所有商户是否在同一个聚合器网络中
    // 这是一个简化的实现
    return merchants.length > 0;
  }
}

// 路径优化器
export class PathOptimizer {
  /**
   * 根据策略优化路由选项
   */
  optimize(routes: RouteOption[], strategy: RoutingStrategy, config: RoutingConfig): RouteOption[] {
    // 过滤不符合最小成功率的路由
    let filteredRoutes = routes.filter(
      route => route.successProbability >= config.minSuccessProbability
    );

    // 应用策略排序
    switch (strategy) {
      case RoutingStrategy.COST_OPTIMIZED:
        filteredRoutes = this.sortByCost(filteredRoutes);
        break;
        
      case RoutingStrategy.SPEED_OPTIMIZED:
        filteredRoutes = this.sortBySpeed(filteredRoutes);
        break;
        
      case RoutingStrategy.RELIABILITY_OPTIMIZED:
        filteredRoutes = this.sortByReliability(filteredRoutes);
        break;
        
      case RoutingStrategy.BALANCED:
        filteredRoutes = this.sortByBalancedScore(filteredRoutes);
        break;
    }

    // 限制返回的路由数量
    return filteredRoutes.slice(0, config.maxRoutes);
  }

  private sortByCost(routes: RouteOption[]): RouteOption[] {
    return [...routes].sort((a, b) => {
      const comparison = a.estimatedFee.comparedTo(b.estimatedFee);
      return comparison === null ? 0 : comparison;
    });
  }

  private sortBySpeed(routes: RouteOption[]): RouteOption[] {
    return [...routes].sort((a, b) => 
      a.estimatedTime - b.estimatedTime
    );
  }

  private sortByReliability(routes: RouteOption[]): RouteOption[] {
    return [...routes].sort((b, a) => 
      a.successProbability - b.successProbability
    );
  }

  private sortByBalancedScore(routes: RouteOption[]): RouteOption[] {
    return [...routes].sort((b, a) => {
      const scoreA = this.calculateBalancedScore(a);
      const scoreB = this.calculateBalancedScore(b);
      return scoreB - scoreA;
    });
  }

  private calculateBalancedScore(route: RouteOption): number {
    // 标准化各指标到 0-1 范围
    const maxFee = new BigNumber(1000000); // 1 SOL
    const maxTime = 300000; // 5分钟
    
    const feeScore = 1 - Math.min(route.estimatedFee.div(maxFee).toNumber(), 1);
    const timeScore = 1 - Math.min(route.estimatedTime / maxTime, 1);
    const reliabilityScore = route.successProbability;
    const confidenceScore = route.confidence || 0.5;

    // 综合评分：费用40%，时间30%，可靠性20%，置信度10%
    return feeScore * 0.4 + timeScore * 0.3 + reliabilityScore * 0.2 + confidenceScore * 0.1;
  }
}

// QR 路由选择器主类
export class QRRouter {
  private pathDiscovery: PathDiscovery;
  private pathOptimizer: PathOptimizer;
  private defaultConfig: RoutingConfig;

  constructor(
    pathDiscovery: PathDiscovery,
    pathOptimizer: PathOptimizer
  ) {
    this.pathDiscovery = pathDiscovery;
    this.pathOptimizer = pathOptimizer;
    this.defaultConfig = {
      strategy: RoutingStrategy.BALANCED,
      maxRoutes: 3,
      timeout: 5000,
      fallbackEnabled: true,
      minSuccessProbability: 0.8
    };
  }

  /**
   * 为 QR 支付选择最优路由
   */
  async selectRoute(
    payload: QRPayload,
    config: Partial<RoutingConfig> = {}
  ): Promise<RouteOption | null> {
    const finalConfig = { ...this.defaultConfig, ...config };
    const startTime = Date.now();

    try {
      console.log('[QRRouter] Starting route selection for:', {
        merchant: payload.merchantAddress,
        amount: payload.amount.toString(),
        currency: payload.currency
      });

      // 如果指定了首选路由，优先检查该路由
      if (payload.preferredRoute) {
        const preferredRoute = await this.findPreferredRoute(payload, finalConfig);
        if (preferredRoute) {
          console.log('[QRRouter] Using preferred route:', preferredRoute.method);
          return preferredRoute;
        }
        console.warn('[QRRouter] Preferred route not available, falling back to discovery');
      }

      // 发现所有可用路由
      console.log('[QRRouter] Discovering available routes...');
      const routes = await this.pathDiscovery.discoverRoutes(payload);

      if (routes.length === 0) {
        console.warn('[QRRouter] No routes available');
        return null;
      }

      // 优化路由选择
      console.log(`[QRRouter] Optimizing ${routes.length} routes with strategy: ${finalConfig.strategy}`);
      const optimizedRoutes = this.pathOptimizer.optimize(routes, finalConfig.strategy, finalConfig);

      // 选择最佳路由
      const bestRoute = optimizedRoutes[0];
      console.log('[QRRouter] Selected route:', {
        method: bestRoute.method,
        estimatedFee: bestRoute.estimatedFee.toString(),
        estimatedTime: bestRoute.estimatedTime,
        successProbability: bestRoute.successProbability
      });

      // 检查是否满足用户约束
      if (payload.maxFee && bestRoute.estimatedFee.gt(payload.maxFee)) {
        console.warn('[QRRouter] Best route exceeds max fee constraint');
        return null;
      }

      if (payload.minSpeed && bestRoute.estimatedTime > payload.minSpeed) {
        console.warn('[QRRouter] Best route exceeds min speed constraint');
        return null;
      }

      console.log(`[QRRouter] Route selection completed in ${Date.now() - startTime}ms`);
      return bestRoute;

    } catch (error) {
      console.error('[QRRouter] Route selection failed:', error);
      throw new Error(`Route selection failed: ${(error as Error).message}`);
    }
  }

  private async findPreferredRoute(
    payload: QRPayload,
    config: RoutingConfig
  ): Promise<RouteOption | null> {
    try {
      const routes = await this.pathDiscovery.discoverRoutes(payload);
      const preferredRoute = routes.find(route => route.method === payload.preferredRoute);
      
      if (preferredRoute && preferredRoute.successProbability >= config.minSuccessProbability) {
        return preferredRoute;
      }
      
      return null;
    } catch (error) {
      console.warn('[QRRouter] Failed to find preferred route:', error);
      return null;
    }
  }

  /**
   * 获取多个备选路由（用于用户选择）
   */
  async getAlternativeRoutes(
    payload: QRPayload,
    config: Partial<RoutingConfig> = {}
  ): Promise<RouteOption[]> {
    const finalConfig = { ...this.defaultConfig, ...config, maxRoutes: 5 };
    
    try {
      const routes = await this.pathDiscovery.discoverRoutes(payload);
      return this.pathOptimizer.optimize(routes, finalConfig.strategy, finalConfig);
    } catch (error) {
      console.error('[QRRouter] Failed to get alternative routes:', error);
      return [];
    }
  }
}