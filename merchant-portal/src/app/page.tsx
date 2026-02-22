'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import QRGenerator from '@/components/QRGenerator';
import PaymentList from '@/components/PaymentList';
import PaymentNotifications from '@/components/PaymentNotifications';
import RealtimeStats from '@/components/RealtimeStats';
import VoiceToggle from '@/components/VoiceToggle';
import { Payment } from '@/types/payment';

export default function DashboardPage() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [totalRevenue, setTotalRevenue] = useState('0');
  const [todayRevenue, setTodayRevenue] = useState('0');
  const [paymentCount, setPaymentCount] = useState(0);

  useEffect(() => {
    // Fetch initial payment data
    fetchPayments();
  }, []);

  const fetchPayments = async () => {
    try {
      // In production, this would fetch from your backend
      const response = await fetch('/api/payments/recent');
      const data = await response.json();
      setPayments(data.payments);
      setTotalRevenue(data.totalRevenue);
      setTodayRevenue(data.todayRevenue);
      setPaymentCount(data.count);
    } catch (error) {
      console.error('Failed to fetch payments:', error);
    }
  };

  return (
    <main className="min-h-screen p-8">
      <div className="max-w-7xl mx-auto">
        {/* Payment Notifications */}
        <PaymentNotifications />

        {/* Header */}
        <header className="mb-8 flex justify-between items-start">
          <div>
            <h1 className="text-4xl font-bold text-white mb-2">
              Biø <span className="text-bio-green">Merchant Portal</span>
            </h1>
            <p className="text-slate-400">接受生物识别即时支付</p>
          </div>
          <div className="flex items-center space-x-4">
            {/* SPEC: 语音播报开关 */}
            <VoiceToggle />
          </div>
        </header>

        {/* Real-time Stats */}
        <RealtimeStats />

        {/* Main Content */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* QR Code Generator */}
          <div className="card">
            <h2 className="text-xl font-bold text-white mb-4">接收支付</h2>
            <QRGenerator />
          </div>

          {/* Recent Payments */}
          <div className="card">
            <h2 className="text-xl font-bold text-white mb-4">最近支付</h2>
            <PaymentList payments={payments} />
          </div>
        </div>

        {/* Channel Status */}
        <div className="card mt-8">
          <h2 className="text-xl font-bold text-white mb-4">通道状态</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-slate-900/50 rounded-lg p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-slate-400">主通道</span>
                <span className="text-green-400 text-sm">活跃</span>
              </div>
              <p className="text-white font-semibold">余额: $5,000.00</p>
            </div>
            <div className="bg-slate-900/50 rounded-lg p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-slate-400">备用通道</span>
                <span className="text-yellow-400 text-sm">余额不足</span>
              </div>
              <p className="text-white font-semibold">余额: $500.00</p>
            </div>
          </div>
          <div className="mt-4 pt-4 border-t border-slate-700">
            <Link href="/settlement" className="text-bio-green hover:underline text-sm">
              管理通道与结算 →
            </Link>
          </div>
        </div>

        {/* Quick Links */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-8">
          <Link href="/settlement" className="card text-center hover:bg-slate-800/80 transition-colors">
            <span className="text-3xl mb-2">💰</span>
            <p className="text-white font-medium">结算管理</p>
            <p className="text-slate-500 text-sm">通道与提现</p>
          </Link>
          <Link href="/analytics" className="card text-center hover:bg-slate-800/80 transition-colors">
            <span className="text-3xl mb-2">📊</span>
            <p className="text-white font-medium">数据统计</p>
            <p className="text-slate-500 text-sm">经营报表</p>
          </Link>
          <Link href="#" className="card text-center hover:bg-slate-800/80 transition-colors">
            <span className="text-3xl mb-2">📡</span>
            <p className="text-white font-medium">离线收款</p>
            <p className="text-slate-500 text-sm">BLE/NFC</p>
          </Link>
          <Link href="#" className="card text-center hover:bg-slate-800/80 transition-colors">
            <span className="text-3xl mb-2">⚙️</span>
            <p className="text-white font-medium">设置</p>
            <p className="text-slate-500 text-sm">配置管理</p>
          </Link>
        </div>
      </div>
    </main>
  );
}
