'use client';

import { useState, useEffect } from 'react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

interface RealtimeStatsProps {
  channelId?: string;
}

export default function RealtimeStats({ channelId }: RealtimeStatsProps) {
  const [stats, setStats] = useState({
    todayRevenue: 0,
    paymentCount: 0,
    averageAmount: 0,
  });

  const [chartData, setChartData] = useState<Array<{ time: string; amount: number }>>([]);

  useEffect(() => {
    // Simulate real-time updates
    const interval = setInterval(() => {
      const now = new Date();
      const timeStr = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });

      // Generate random payment data
      if (Math.random() > 0.7) {
        const amount = Math.random() * 100 + 10;
        setChartData((prev) => [...prev.slice(-11), { time: timeStr, amount }]);
        setStats((prev) => ({
          todayRevenue: prev.todayRevenue + amount,
          paymentCount: prev.paymentCount + 1,
          averageAmount: (prev.todayRevenue + amount) / (prev.paymentCount + 1),
        }));
      }
    }, 5000);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
      {/* Revenue Chart */}
      <div className="card md:col-span-2">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-xl font-bold text-white">实时收款趋势</h3>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse"></span>
            <span className="text-sm text-slate-400">实时更新</span>
          </div>
        </div>

        <ResponsiveContainer width="100%" height={200}>
          <LineChart data={chartData}>
            <XAxis
              dataKey="time"
              stroke="#64748B"
              fontSize={12}
            />
            <YAxis
              stroke="#64748B"
              fontSize={12}
              width={60}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#1E293B',
                border: '1px solid #334155',
                borderRadius: '8px',
                color: '#FFFFFF',
              }}
              labelStyle={{ color: '#94A3B8' }}
              formatter={(value: number) => [`$${value.toFixed(2)}`, '金额']}
            />
            <Line
              type="monotone"
              dataKey="amount"
              stroke="#00D9FF"
              strokeWidth={2}
              dot={{ fill: '#00D9FF', r: 4 }}
              activeDot={{ r: 6 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Stats Cards */}
      <div className="space-y-6">
        <div className="card">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-slate-400 text-sm">今日收款</h4>
            <span className="text-2xl">💰</span>
          </div>
          <p className="text-3xl font-bold text-bio-green">
            ${stats.todayRevenue.toFixed(2)}
          </p>
          <p className="text-xs text-slate-500 mt-2">
            {stats.paymentCount} 笔交易
          </p>
        </div>

        <div className="card">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-slate-400 text-sm">平均金额</h4>
            <span className="text-2xl">📊</span>
          </div>
          <p className="text-3xl font-bold text-white">
            ${stats.averageAmount.toFixed(2)}
          </p>
          <p className="text-xs text-slate-500 mt-2">
            每笔平均值
          </p>
        </div>
      </div>
    </div>
  );
}
