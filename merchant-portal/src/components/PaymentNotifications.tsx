'use client';

import { useState, useEffect } from 'react';
import { useChannelListener } from '@/services/ChannelListener';
import { announcePayment } from '@bio-s/merchant-sdk';

/**
 * Real-time Payment Notifications
 *
 * Displays real-time payment alerts with TTS announcement.
 */
export default function PaymentNotifications() {
  const { payments, isConnected } = useChannelListener({
    aggregatorEndpoint: 'ws://localhost:3002',
    merchantAddress: process.env.NEXT_PUBLIC_MERCHANT_WALLET_ADDRESS || 'MerchantWallet',
  });

  const [lastPayment, setLastPayment] = useState<typeof payments[0] | null>(null);

  useEffect(() => {
    if (payments.length > 0 && payments[0] !== lastPayment) {
      const newPayment = payments[0];
      setLastPayment(newPayment);

      // Announce payment with TTS
      announcePayment(newPayment.amount, newPayment.currency);

      // Show browser notification
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('收款成功', {
          body: `${newPayment.amount} ${newPayment.currency}`,
          icon: '/icon.png',
        });
      }
    }
  }, [payments]);

  useEffect(() => {
    // Request notification permission
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, []);

  return (
    <>
      {/* Connection Status Indicator */}
      <div className="fixed top-4 right-4 z-50">
        <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium ${
          isConnected
            ? 'bg-green-500/20 text-green-400 border border-green-500/30'
            : 'bg-red-500/20 text-red-400 border border-red-500/30'
        }`}>
          <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-400' : 'bg-red-400 animate-pulse'}`} />
          {isConnected ? '已连接' : '未连接'}
        </div>
      </div>

      {/* Payment Success Toast */}
      {lastPayment && payments[0] === lastPayment && (
        <div className="fixed top-16 right-4 z-50 animate-bounce">
          <div className="bg-gradient-to-r from-green-500 to-emerald-600 text-white px-6 py-4 rounded-xl shadow-2xl flex items-center gap-3">
            <div className="text-3xl success-check">✓</div>
            <div>
              <p className="font-bold text-lg">收款成功</p>
              <p className="text-green-100">{lastPayment.amount} {lastPayment.currency}</p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
