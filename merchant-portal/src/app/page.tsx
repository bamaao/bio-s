'use client';

import { useState, useEffect } from 'react';
import QRGenerator from '@/components/QRGenerator';
import PaymentList from '@/components/PaymentList';
import PaymentNotifications from '@/components/PaymentNotifications';
import RealtimeStats from '@/components/RealtimeStats';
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
        <header className="mb-8">
          <h1 className="text-4xl font-bold text-white mb-2">
            Biø <span className="text-bio-green">Merchant Portal</span>
          </h1>
          <p className="text-slate-400">接受生物识别即时支付</p>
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
        </div>
      </div>
    </main>
  );
}
