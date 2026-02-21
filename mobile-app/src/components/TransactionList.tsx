/**
 * Transaction List Component
 *
 * Displays recent transactions in the wallet.
 */

import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Payment } from '@/types/payment';

interface TransactionListProps {
  limit?: number;
}

export default function TransactionList({ limit = 5 }: TransactionListProps) {
  const [transactions, setTransactions] = useState<Payment[]>([]);

  useEffect(() => {
    // Mock transactions - in production, fetch from database
    const mockTransactions: Payment[] = [
      {
        id: '1',
        from: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
        amount: '15.50',
        currency: 'USDC',
        type: 'offchain_channel',
        status: 'confirmed',
        createdAt: Date.now() - 30000,
        confirmedAt: Date.now() - 30000,
      },
      {
        id: '2',
        from: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
        amount: '42.00',
        currency: 'USDC',
        type: 'offchain_channel',
        status: 'confirmed',
        createdAt: Date.now() - 120000,
        confirmedAt: Date.now() - 120000,
      },
      {
        id: '3',
        from: '5oGBeNfqvAhLwUoqMTBj1DtQ9nD4y2mMgFHo4c9FeSq1',
        amount: '8.75',
        currency: 'USDC',
        type: 'onchain',
        status: 'confirmed',
        createdAt: Date.now() - 900000,
        confirmedAt: Date.now() - 900000,
      },
      {
        id: '4',
        from: 'GTHXoKxvG3dWR2jPYGFqXkEANpZhdKzvTcqRHY6XKsDg',
        amount: '125.00',
        currency: 'USDC',
        type: 'offchain_session',
        status: 'confirmed',
        createdAt: Date.now() - 3600000,
        confirmedAt: Date.now() - 3600000,
      },
    ];

    setTransactions(mockTransactions.slice(0, limit));
  }, [limit]);

  if (transactions.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyIcon}>📋</Text>
        <Text style={styles.emptyText}>暂无交易记录</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {transactions.map((tx) => (
        <TransactionItem key={tx.id} transaction={tx} />
      ))}
    </View>
  );
}

function TransactionItem({ transaction }: { transaction: Payment }) {
  const isReceived = transaction.type !== 'onchain'; // Simplified

  return (
    <TouchableOpacity style={styles.item}>
      <View style={styles.itemLeft}>
        <View style={styles.iconContainer}>
          <Text style={styles.icon}>{isReceived ? '↓' : '↑'}</Text>
        </View>
        <View style={styles.itemInfo}>
          <Text style={styles.itemTitle}>
            {isReceived ? '收款' : '付款'}
          </Text>
          <Text style={styles.itemTime}>{formatTime(transaction.createdAt)}</Text>
        </View>
      </View>
      <View style={styles.itemRight}>
        <Text
          style={[
            styles.itemAmount,
            isReceived ? styles.amountReceived : styles.amountSent,
          ]}
        >
          {isReceived ? '+' : '-'}
          {transaction.amount} {transaction.currency}
        </Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>
            {getTypeLabel(transaction.type)}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

function formatTime(timestamp: number): string {
  const now = Date.now();
  const diff = now - timestamp;
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes}分钟前`;
  if (hours < 24) return `${hours}小时前`;
  return `${days}天前`;
}

function getTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    onchain: '链上',
    offchain_channel: '通道',
    offchain_session: '会话',
  };
  return labels[type] || type;
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  empty: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyIcon: {
    fontSize: 32,
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    color: '#94A3B8',
  },
  item: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    padding: 12,
    borderRadius: 12,
  },
  itemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#0A0E27',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  icon: {
    fontSize: 20,
  },
  itemInfo: {
    flex: 1,
  },
  itemTitle: {
    fontSize: 15,
    fontWeight: '500',
    color: '#FFFFFF',
    marginBottom: 2,
  },
  itemTime: {
    fontSize: 12,
    color: '#94A3B8',
  },
  itemRight: {
    alignItems: 'flex-end',
  },
  itemAmount: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 4,
  },
  amountReceived: {
    color: '#10B981',
  },
  amountSent: {
    color: '#FFFFFF',
  },
  badge: {
    backgroundColor: '#0A0E27',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  badgeText: {
    fontSize: 10,
    color: '#94A3B8',
  },
});
