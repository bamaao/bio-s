'use client';

/**
 * Settlement & Force Settle Page
 *
 * Merchant's settlement management center.
 * SPEC: Off-chain Balance - Display accumulated unsettled USDC at aggregators
 * SPEC: One-click Withdraw - Normal settlement or Force Settle
 * SPEC: Evidence submission when aggregator unresponsive > 24h
 */

import { useState, useEffect } from 'react';
import { BigNumber } from 'bignumber.js';

interface ChannelBalance {
  id: string;
  aggregatorName: string;
  aggregatorAddress: string;
  pendingBalance: string;
  lastSettlement: number;
  feeRate: string;
  status: 'active' | 'slow' | 'unresponsive';
}

export default function SettlementPage() {
  const [channels, setChannels] = useState<ChannelBalance[]>([]);
  const [loading, setLoading] = useState(true);
  const [settling, setSettling] = useState<string | null>(null);
  const [showForceSettleModal, setShowForceSettleModal] = useState(false);
  const [selectedChannel, setSelectedChannel] = useState<ChannelBalance | null>(null);

  useEffect(() => {
    fetchChannelBalances();
  }, []);

  const fetchChannelBalances = async () => {
    setLoading(true);
    try {
      // Mock data - in production fetch from API
      await new Promise(resolve => setTimeout(resolve, 500));

      setChannels([
        {
          id: 'ch_001',
          aggregatorName: '主聚合商',
          aggregatorAddress: 'Agg1...xyz',
          pendingBalance: '5280.50',
          lastSettlement: Date.now() - 2 * 60 * 60 * 1000, // 2 hours ago
          feeRate: '0.1',
          status: 'active',
        },
        {
          id: 'ch_002',
          aggregatorName: '备用聚合商',
          aggregatorAddress: 'Agg2...abc',
          pendingBalance: '1250.00',
          lastSettlement: Date.now() - 12 * 60 * 60 * 1000, // 12 hours ago
          feeRate: '0.15',
          status: 'slow',
        },
        {
          id: 'ch_003',
          aggregatorName: '离线聚合商',
          aggregatorAddress: 'Agg3...def',
          pendingBalance: '890.25',
          lastSettlement: Date.now() - 36 * 60 * 60 * 1000, // 36 hours ago (>24h)
          feeRate: '0.1',
          status: 'unresponsive',
        },
      ]);
    } catch (error) {
      console.error('Failed to fetch channel balances:', error);
    } finally {
      setLoading(false);
    }
  };

  const formatCurrency = (amount: string) => {
    // SPEC: 使用 BigNumber 处理金额
    return `$${new BigNumber(amount).toFormat(2)}`;
  };

  const formatTimeSince = (timestamp: number) => {
    const hours = Math.floor((Date.now() - timestamp) / (1000 * 60 * 60));
    if (hours < 1) return '刚刚';
    if (hours < 24) return `${hours}小时前`;
    const days = Math.floor(hours / 24);
    return `${days}天前`;
  };

  const getTotalPending = () => {
    return channels.reduce((sum, ch) => {
      return sum.plus(new BigNumber(ch.pendingBalance));
    }, new BigNumber(0)).toFixed(2);
  };

  const handleNormalSettle = async (channelId: string) => {
    setSettling(channelId);
    try {
      // In production: Call API to request normal settlement
      await new Promise(resolve => setTimeout(resolve, 2000));
      alert('结算请求已发送，聚合商将在24小时内处理');
      fetchChannelBalances();
    } catch (error) {
      alert('结算请求失败');
    } finally {
      setSettling(null);
    }
  };

  const handleForceSettle = async () => {
    if (!selectedChannel) return;

    setSettling(selectedChannel.id);
    try {
      // In production: Call claim_force_settle contract instruction
      // Package evidence and submit on-chain
      await new Promise(resolve => setTimeout(resolve, 3000));
      alert('强制清算已提交到链上，请等待确认');
      setShowForceSettleModal(false);
      fetchChannelBalances();
    } catch (error) {
      alert('强制清算失败');
    } finally {
      setSettling(null);
    }
  };

  const openForceSettleModal = (channel: ChannelBalance) => {
    setSelectedChannel(channel);
    setShowForceSettleModal(true);
  };

  const getStatusBadge = (status: ChannelBalance['status']) => {
    const configs = {
      active: { label: '正常', className: 'bg-green-500/20 text-green-400' },
      slow: { label: '响应慢', className: 'bg-yellow-500/20 text-yellow-400' },
      unresponsive: { label: '无响应', className: 'bg-red-500/20 text-red-400' },
    };
    const config = configs[status];
    return (
      <span className={`px-2 py-1 rounded text-xs font-medium ${config.className}`}>
        {config.label}
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-slate-950 p-8">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <header className="mb-8">
          <h1 className="text-3xl font-bold text-white">结算与通道管理</h1>
          <p className="text-slate-400 mt-1">管理待结算余额和聚合商通道</p>
        </header>

        {/* Total Pending Balance */}
        <div className="card bg-gradient-to-br from-blue-500/20 to-blue-500/5 mb-8">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-slate-400 text-sm">待结算总余额 (Off-chain)</p>
              <p className="text-4xl font-bold text-white mt-2">
                {formatCurrency(getTotalPending())}
              </p>
              <p className="text-blue-400 text-sm mt-1">USDC</p>
            </div>
            <button
              onClick={() => channels.forEach(ch => handleNormalSettle(ch.id))}
              className="btn-primary"
              disabled={!!settling}
            >
              一键结算全部
            </button>
          </div>
        </div>

        {/* Channel List */}
        <div className="space-y-4">
          <h2 className="text-xl font-bold text-white">聚合商通道</h2>

          {loading ? (
            <div className="flex items-center justify-center h-32">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-bio-green"></div>
            </div>
          ) : channels.length === 0 ? (
            <div className="card text-center text-slate-500 py-12">
              暂无活跃通道
            </div>
          ) : (
            channels.map((channel) => (
              <div key={channel.id} className="card">
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <div className="flex items-center space-x-3">
                      <h3 className="text-lg font-semibold text-white">
                        {channel.aggregatorName}
                      </h3>
                      {getStatusBadge(channel.status)}
                    </div>
                    <p className="text-slate-500 text-sm mt-1">
                      {channel.aggregatorAddress}
                    </p>
                    <div className="flex items-center space-x-4 mt-2 text-sm">
                      <span className="text-slate-400">
                        费率: <span className="text-white">{channel.feeRate}%</span>
                      </span>
                      <span className="text-slate-400">
                        上次结算: <span className="text-white">{formatTimeSince(channel.lastSettlement)}</span>
                      </span>
                    </div>
                  </div>

                  <div className="text-right ml-4">
                    <p className="text-2xl font-bold text-white">
                      {formatCurrency(channel.pendingBalance)}
                    </p>
                    <p className="text-slate-500 text-sm">待结算</p>

                    <div className="flex space-x-2 mt-3">
                      <button
                        onClick={() => handleNormalSettle(channel.id)}
                        className="px-3 py-1.5 bg-blue-500/20 text-blue-400 rounded-lg text-sm hover:bg-blue-500/30"
                        disabled={settling === channel.id}
                      >
                        {settling === channel.id ? '处理中...' : '普通结算'}
                      </button>

                      {channel.status === 'unresponsive' && (
                        <button
                          onClick={() => openForceSettleModal(channel)}
                          className="px-3 py-1.5 bg-red-500/20 text-red-400 rounded-lg text-sm hover:bg-red-500/30"
                          disabled={settling === channel.id}
                        >
                          强制清算
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Warning for unresponsive */}
                {channel.status === 'unresponsive' && (
                  <div className="mt-4 p-3 bg-red-500/10 border border-red-500/20 rounded-lg">
                    <div className="flex items-center space-x-2 text-red-400 text-sm">
                      <span>⚠️</span>
                      <span>聚合商超过24小时未响应，您可以发起强制清算</span>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Info Section */}
        <div className="card mt-8">
          <h3 className="text-lg font-semibold text-white mb-3">💡 结算说明</h3>
          <ul className="text-slate-400 text-sm space-y-2">
            <li>• <strong>普通结算</strong>：请求聚合商发起批量清算，0 Gas 费（由聚合商支付）</li>
            <li>• <strong>强制清算</strong>：聚合商超24小时无响应时，提交证据包发起链上索赔（需少量 Gas）</li>
            <li>• 强制清算将调用 <code className="text-bio-green">claim_force_settle</code> 合约指令</li>
          </ul>
        </div>
      </div>

      {/* Force Settle Modal */}
      {showForceSettleModal && selectedChannel && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
          <div className="bg-slate-900 rounded-2xl p-6 max-w-md w-full mx-4">
            <h3 className="text-xl font-bold text-white mb-4">⚠️ 强制清算确认</h3>

            <div className="bg-slate-800 rounded-lg p-4 mb-4">
              <p className="text-slate-400 text-sm">聚合商</p>
              <p className="text-white font-medium">{selectedChannel.aggregatorName}</p>
              <p className="text-slate-400 text-sm mt-3">待清算金额</p>
              <p className="text-2xl font-bold text-white">
                {formatCurrency(selectedChannel.pendingBalance)} USDC
              </p>
            </div>

            <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-lg p-3 mb-4">
              <p className="text-yellow-400 text-sm">
                强制清算将打包本地存储的所有 Biø-Evidence 证据，
                调用链上合约将资金从通道 PDA 划转至您的账户。
                此操作需要消耗少量 Gas 费。
              </p>
            </div>

            <div className="flex space-x-3">
              <button
                onClick={() => setShowForceSettleModal(false)}
                className="flex-1 btn-secondary"
              >
                取消
              </button>
              <button
                onClick={handleForceSettle}
                className="flex-1 bg-red-500 hover:bg-red-600 text-white py-3 rounded-xl font-medium"
                disabled={!!settling}
              >
                {settling ? '提交中...' : '确认强制清算'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
