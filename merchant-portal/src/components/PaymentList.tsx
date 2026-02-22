'use client';

import { Payment } from '@/types/payment';
import { BigNumber } from 'bignumber.js';

interface PaymentListProps {
  payments: Payment[];
}

export default function PaymentList({ payments }: PaymentListProps) {
  if (payments.length === 0) {
    return (
      <div className="text-center py-8">
        <p className="text-slate-400">No payments yet</p>
        <p className="text-slate-500 text-sm mt-2">Payments will appear here automatically</p>
      </div>
    );
  }

  return (
    <div className="space-y-3 max-h-96 overflow-y-auto">
      {payments.map((payment) => (
        <PaymentItem key={payment.id} payment={payment} />
      ))}
    </div>
  );
}

function PaymentItem({ payment }: { payment: Payment }) {
  const statusColors = {
    confirmed: 'text-green-400',
    pending: 'text-yellow-400',
    failed: 'text-red-400',
    settled: 'text-blue-400',
  };

  const typeLabels = {
    onchain: 'On-Chain',
    offchain_channel: 'Channel',
    offchain_session: 'Session',
  };

  const formatAmount = (amount: string, currency: string) => {
    // SPEC: 必须使用 BigNumber.js 处理金额，严禁使用 parseFloat
    return `${currency} ${new BigNumber(amount).toFixed(2)}`;
  };

  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}d ago`;
  };

  return (
    <div className="bg-slate-900/50 rounded-lg p-4 hover:bg-slate-900/70 transition-colors">
      <div className="flex items-center justify-between">
        {/* Amount and Type */}
        <div className="flex-1">
          <div className="flex items-center space-x-2">
            <p className="text-white font-semibold">
              {formatAmount(payment.amount, payment.currency)}
            </p>
            <span className="text-xs text-slate-500 bg-slate-800 px-2 py-1 rounded">
              {typeLabels[payment.type]}
            </span>
          </div>
          <p className="text-slate-500 text-sm mt-1">
            From: {payment.from.slice(0, 8)}...{payment.from.slice(-4)}
          </p>
        </div>

        {/* Status and Time */}
        <div className="text-right">
          <p className={`text-sm font-medium ${statusColors[payment.status]}`}>
            {payment.status.charAt(0).toUpperCase() + payment.status.slice(1)}
          </p>
          <p className="text-slate-500 text-xs mt-1">{formatTime(payment.createdAt)}</p>
        </div>
      </div>

      {/* Reference (if exists) */}
      {payment.reference && (
        <div className="mt-2 pt-2 border-t border-slate-800">
          <p className="text-slate-500 text-xs">
            Ref: {payment.reference}
          </p>
        </div>
      )}

      {/* Success Animation for Confirmed Payments */}
      {payment.status === 'confirmed' && (
        <div className="mt-2 flex items-center space-x-2 text-green-400">
          <svg
            className="w-4 h-4 success-check"
            fill="currentColor"
            viewBox="0 0 20 20"
          >
            <path
              fillRule="evenodd"
              d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
              clipRule="evenodd"
            />
          </svg>
          <span className="text-sm">Payment received</span>
        </div>
      )}
    </div>
  );
}
