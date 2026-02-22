'use client';

/**
 * Analytics Dashboard Page
 *
 * Provides business insights and payment statistics.
 * SPEC: Business overview - daily/weekly/monthly income statistics
 * SPEC: Channel distribution - BiøPass micro-payments vs direct payments
 * SPEC: Customer analysis - new vs returning customers (based on public key)
 */

import { useState, useEffect } from 'react';
import { BigNumber } from 'bignumber.js';

interface AnalyticsData {
  totalRevenue: string;
  periodRevenue: string;
  transactionCount: number;
  channelPayments: number;
  directPayments: number;
  newCustomers: number;
  returningCustomers: number;
  averageTransaction: string;
}

type Period = 'day' | 'week' | 'month';

export default function AnalyticsPage() {
  const [period, setPeriod] = useState<Period>('day');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAnalytics();
  }, [period]);

  const fetchAnalytics = async () => {
    setLoading(true);
    try {
      // In production, fetch from API
      // Mock data for now
      await new Promise(resolve => setTimeout(resolve, 500));

      const mockData: Record<Period, AnalyticsData> = {
        day: {
          totalRevenue: '125000.00',
          periodRevenue: '3500.00',
          transactionCount: 128,
          channelPayments: 95,
          directPayments: 33,
          newCustomers: 12,
          returningCustomers: 45,
          averageTransaction: '27.34',
        },
        week: {
          totalRevenue: '125000.00',
          periodRevenue: '24500.00',
          transactionCount: 896,
          channelPayments: 665,
          directPayments: 231,
          newCustomers: 84,
          returningCustomers: 312,
          averageTransaction: '27.34',
        },
        month: {
          totalRevenue: '125000.00',
          periodRevenue: '98000.00',
          transactionCount: 3584,
          channelPayments: 2660,
          directPayments: 924,
          newCustomers: 336,
          returningCustomers: 1248,
          averageTransaction: '27.34',
        },
      };

      setData(mockData[period]);
    } catch (error) {
      console.error('Failed to fetch analytics:', error);
    } finally {
      setLoading(false);
    }
  };

  const periodLabels: Record<Period, string> = {
    day: '今日',
    week: '本周',
    month: '本月',
  };

  const formatCurrency = (amount: string) => {
    // SPEC: 使用 BigNumber 处理金额
    return `$${new BigNumber(amount).toFormat(2)}`;
  };

  const calculatePercentage = (part: number, total: number) => {
    if (total === 0) return '0';
    return ((part / total) * 100).toFixed(1);
  };

  return (
    <div className="min-h-screen bg-slate-950 p-8">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <header className="mb-8 flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold text-white">数据统计</h1>
            <p className="text-slate-400 mt-1">经营分析与报表</p>
          </div>

          {/* Period Selector */}
          <div className="flex space-x-2 bg-slate-800 rounded-lg p-1">
            {(['day', 'week', 'month'] as Period[]).map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-4 py-2 rounded-md transition-colors ${
                  period === p
                    ? 'bg-bio-green text-slate-900 font-medium'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {periodLabels[p]}
              </button>
            ))}
          </div>
        </header>

        {loading ? (
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-bio-green"></div>
          </div>
        ) : data ? (
          <>
            {/* Revenue Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
              <div className="card bg-gradient-to-br from-green-500/20 to-green-500/5">
                <p className="text-slate-400 text-sm">{periodLabels[period]}收入</p>
                <p className="text-3xl font-bold text-white mt-2">
                  {formatCurrency(data.periodRevenue)}
                </p>
                <p className="text-green-400 text-sm mt-1">USDC</p>
              </div>

              <div className="card">
                <p className="text-slate-400 text-sm">交易笔数</p>
                <p className="text-3xl font-bold text-white mt-2">
                  {data.transactionCount.toLocaleString()}
                </p>
                <p className="text-slate-500 text-sm mt-1">笔</p>
              </div>

              <div className="card">
                <p className="text-slate-400 text-sm">平均交易</p>
                <p className="text-3xl font-bold text-white mt-2">
                  {formatCurrency(data.averageTransaction)}
                </p>
                <p className="text-slate-500 text-sm mt-1">USDC/笔</p>
              </div>
            </div>

            {/* Channel Distribution */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
              <div className="card">
                <h2 className="text-xl font-bold text-white mb-4">通道分布</h2>
                <div className="space-y-4">
                  {/* Channel Payments Bar */}
                  <div>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="text-slate-400">Biø-Pass 微支付</span>
                      <span className="text-white">
                        {data.channelPayments} ({calculatePercentage(data.channelPayments, data.transactionCount)}%)
                      </span>
                    </div>
                    <div className="h-3 bg-slate-700 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-bio-green rounded-full"
                        style={{
                          width: `${calculatePercentage(data.channelPayments, data.transactionCount)}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Direct Payments Bar */}
                  <div>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="text-slate-400">大额直付</span>
                      <span className="text-white">
                        {data.directPayments} ({calculatePercentage(data.directPayments, data.transactionCount)}%)
                      </span>
                    </div>
                    <div className="h-3 bg-slate-700 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-500 rounded-full"
                        style={{
                          width: `${calculatePercentage(data.directPayments, data.transactionCount)}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Legend */}
                <div className="flex space-x-6 mt-4 pt-4 border-t border-slate-700">
                  <div className="flex items-center space-x-2">
                    <div className="w-3 h-3 rounded-full bg-bio-green"></div>
                    <span className="text-slate-400 text-sm">Biø-Pass</span>
                  </div>
                  <div className="flex items-center space-x-2">
                    <div className="w-3 h-3 rounded-full bg-blue-500"></div>
                    <span className="text-slate-400 text-sm">大额直付</span>
                  </div>
                </div>
              </div>

              {/* Customer Analysis */}
              <div className="card">
                <h2 className="text-xl font-bold text-white mb-4">顾客分析</h2>
                <div className="space-y-4">
                  {/* New Customers */}
                  <div className="flex items-center justify-between p-3 bg-slate-800/50 rounded-lg">
                    <div className="flex items-center space-x-3">
                      <span className="text-2xl">👤</span>
                      <div>
                        <p className="text-white font-medium">新顾客</p>
                        <p className="text-slate-500 text-sm">首次支付</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-2xl font-bold text-white">{data.newCustomers}</p>
                      <p className="text-green-400 text-sm">
                        {calculatePercentage(data.newCustomers, data.newCustomers + data.returningCustomers)}%
                      </p>
                    </div>
                  </div>

                  {/* Returning Customers */}
                  <div className="flex items-center justify-between p-3 bg-slate-800/50 rounded-lg">
                    <div className="flex items-center space-x-3">
                      <span className="text-2xl">👥</span>
                      <div>
                        <p className="text-white font-medium">回头客</p>
                        <p className="text-slate-500 text-sm">多次支付</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-2xl font-bold text-white">{data.returningCustomers}</p>
                      <p className="text-blue-400 text-sm">
                        {calculatePercentage(data.returningCustomers, data.newCustomers + data.returningCustomers)}%
                      </p>
                    </div>
                  </div>
                </div>

                <p className="text-slate-500 text-xs mt-4 pt-4 border-t border-slate-700">
                  * 基于公钥唯一性统计，不收集隐私信息
                </p>
              </div>
            </div>

            {/* Total Revenue */}
            <div className="card">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-slate-400">累计总收入</p>
                  <p className="text-4xl font-bold text-white mt-2">
                    {formatCurrency(data.totalRevenue)}
                  </p>
                  <p className="text-green-400 text-sm mt-1">USDC</p>
                </div>
                <button className="btn-secondary">
                  导出报表
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="text-center text-slate-500 py-20">
            暂无数据
          </div>
        )}
      </div>
    </div>
  );
}
