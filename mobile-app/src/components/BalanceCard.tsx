/**
 * Balance Card Component
 *
 * Displays user's balance with channel balance indicator.
 */

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { BigNumber } from 'bignumber.js';

interface BalanceCardProps {
  balance: string;
  currency: string;
  channelBalance?: string;
}

export default function BalanceCard({
  balance,
  currency,
  channelBalance = '0',
}: BalanceCardProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.label}>总余额</Text>
      <View style={styles.balanceRow}>
        <Text style={styles.balance}>{balance}</Text>
        <Text style={styles.currency}>{currency}</Text>
      </View>

      {/* SPEC: 必须使用 BigNumber.js 处理金额，严禁使用原生 number */}
      {new BigNumber(channelBalance).isGreaterThan(0) && (
        <View style={styles.channelInfo}>
          <View style={styles.channelBadge}>
            <Text style={styles.channelBadgeText}>💰 通道余额</Text>
          </View>
          <Text style={styles.channelBalance}>
            {channelBalance} {currency}
          </Text>
        </View>
      )}

      <View style={styles.actions}>
        <View style={styles.actionItem}>
          <Text style={styles.actionIcon}>↓</Text>
          <Text style={styles.actionLabel}>收款</Text>
        </View>
        <View style={styles.actionDivider} />
        <View style={styles.actionItem}>
          <Text style={styles.actionIcon}>↑</Text>
          <Text style={styles.actionLabel}>付款</Text>
        </View>
        <View style={styles.actionDivider} />
        <View style={styles.actionItem}>
          <Text style={styles.actionIcon}>⚡</Text>
          <Text style={styles.actionLabel}>通道</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#1E293B',
    margin: 20,
    padding: 24,
    borderRadius: 20,
  },
  label: {
    fontSize: 14,
    color: '#94A3B8',
    marginBottom: 8,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: 16,
  },
  balance: {
    fontSize: 42,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  currency: {
    fontSize: 18,
    color: '#94A3B8',
    marginLeft: 8,
  },
  channelInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  channelBadge: {
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginRight: 8,
  },
  channelBadgeText: {
    fontSize: 11,
    color: '#00D9FF',
  },
  channelBalance: {
    fontSize: 13,
    color: '#00D9FF',
    fontWeight: '500',
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#334155',
  },
  actionItem: {
    alignItems: 'center',
    flex: 1,
  },
  actionIcon: {
    fontSize: 24,
    marginBottom: 4,
  },
  actionLabel: {
    fontSize: 12,
    color: '#94A3B8',
  },
  actionDivider: {
    width: 1,
    backgroundColor: '#334155',
  },
});
