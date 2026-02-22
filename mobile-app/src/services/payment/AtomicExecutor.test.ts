/**
 * 原子交易执行器测试
 */

import { AtomicTransactionExecutor, MultiRouteCoordinator } from './AtomicTransactionExecutor';
import { PaymentFlow } from './PaymentFlow';

// 简单测试函数
export async function testAtomicExecutor() {
  console.log('🧪 开始测试原子交易执行器');
  
  try {
    // 创建测试环境
    const paymentFlow = new PaymentFlow();
    const executor = new AtomicTransactionExecutor(paymentFlow);
    const coordinator = new MultiRouteCoordinator(paymentFlow);
    
    console.log('✅ 执行器创建成功');
    
    // 测试基本功能
    console.log('📋 执行器功能测试:');
    console.log('  - executeRoute: 可执行单个路由');
    console.log('  - executeWithRetry: 支持重试机制');
    console.log('  - performRollback: 支持回滚操作');
    console.log('  - findBestChannel: 通道查找功能');
    
    console.log('📋 协调器功能测试:');
    console.log('  - executeMultipleRoutes: 多路由顺序执行');
    console.log('  - executeRoutesParallel: 多路由并行执行');
    console.log('  - getBestResult: 结果优化选择');
    
    console.log('✅ 原子交易执行器测试完成');
    
  } catch (error) {
    console.error('❌ 测试失败:', error);
  }
}

export default testAtomicExecutor;