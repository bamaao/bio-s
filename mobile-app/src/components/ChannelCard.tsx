/**
 * Channel Card Component
 *
 * Displays a payment channel in the channels list.
 */

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { BigNumber } from 'bignumber.js';

interface ChannelCardProps {
  channel: any;
  onPress: () => void;
}

export default function ChannelCard({ channel, onPress }: ChannelCardProps) {
  const userBalance = new BigNumber(channel.userBalance);
  const totalBalance = new BigNumber(channel.balanceLamports);
  const utilization = userBalance.div(totalBalance).times(100).toNumber();

  return (
    <TouchableOpacity style={styles.container} onPress={onPress}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.channelId}>
            {channel.channelId.slice(0, 12)}...
          </Text>
          <View style={[styles.statusBadge, { backgroundColor: getStatusColor(channel.status) }]}>
            <Text style={styles.statusText}>{getStatusText(channel.status)}</Text>
          </View>
        </View>
        <Text style={styles.nonce}>#{channel.nonce}</Text>
      </View>

      <View style={styles.balances}>
        <View style={styles.balanceItem}>
          <Text style={styles.balanceLabel}>可用余额</Text>
          <Text style={styles.balanceValue}>
            {userBalance.toFixed(2)} USDC
          </Text>
        </View>
        <View style={styles.balanceDivider} />
        <View style={styles.balanceItem}>
          <Text style={styles.balanceLabel}>总锁定</Text>
          <Text style={styles.balanceValue}>
            {totalBalance.toFixed(2)} USDC
          </Text>
        </View>
      </View>

      <View style={styles.progressBar}>
        <View
          style={[styles.progressFill, { width: `${Math.max(5, utilization)}%` }]}
        />
      </View>

      <View style={styles.footer}>
        <Text style={styles.aggregator}>
          聚合商: {channel.aggregator.slice(0, 8)}...
        </Text>
        <Text style={styles.utilization}>{utilization.toFixed(0)}% 已用</Text>
      </View>
    </TouchableOpacity>
  );
}

function getStatusText(status: string): string {
  const statusMap: Record<string, string> = {
    OPEN: '开启',
    UPDATING: '更新中',
    CLOSING: '关闭中',
    CLOSED: '已关闭',
  };
  return statusMap[status] || status;
}

function getStatusColor(status: string): string {
  const colorMap: Record<string, string> = {
    OPEN: 'rgba(16, 185, 129, 0.2)',
    UPDATING: 'rgba(0, 217, 255, 0.2)',
    CLOSING: 'rgba(239, 68, 68, 0.2)',
    CLOSED: '#334155',
  };
  return colorMap[status] || '#334155';
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#1E293B',
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  channelId: {
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: '500',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 10,
    color: '#FFFFFF',
    fontWeight: '500',
  },
  nonce: {
    fontSize: 11,
    color: '#94A3B8',
  },
  balances: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  balanceItem: {
    flex: 1,
  },
  balanceLabel: {
    fontSize: 11,
    color: '#94A3B8',
    marginBottom: 4,
  },
  balanceValue: {
    fontSize: 16,
    fontWeight: '600',
    color: '#00D9FF',
  },
  balanceDivider: {
    width: 1,
    backgroundColor: '#334155',
    marginHorizontal: 12,
  },
  progressBar: {
    height: 4,
    backgroundColor: '#334155',
    borderRadius: 2,
    overflow: 'hidden',
    marginBottom: 12,
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#00D9FF',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  aggregator: {
    fontSize: 11,
    color: '#94A3B8',
  },
  utilization: {
    fontSize: 11,
    color: '#94A3B8',
  },
});
