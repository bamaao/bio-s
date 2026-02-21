/**
 * Channel Detail Screen
 *
 * Shows detailed information about a specific payment channel.
 */

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BigNumber } from 'bignumber.js';

// Services
import { getChannelManager } from '../services/channels/ChannelManager';

interface RouteParams {
  channelId: string;
}

interface Props {
  route: { params: RouteParams };
  navigation: any;
}

export default function ChannelDetailScreen({ route, navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { channelId } = route.params;

  const channelManager = getChannelManager();
  const channel = channelManager.getChannel(channelId);

  if (!channel) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <Text style={styles.errorText}>通道不存在</Text>
      </View>
    );
  }

  const userBalance = new BigNumber(channel.userBalance);
  const totalBalance = new BigNumber(channel.balanceLamports);
  const utilization = userBalance.div(totalBalance).times(100).toNumber();

  const handleCloseChannel = () => {
    // Handle channel close
  };

  const handleAddFunds = () => {
    // Handle add funds
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Text style={styles.backButton}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>通道详情</Text>
        <View style={{ width: 20 }} />
      </View>

      <ScrollView style={styles.scrollView}>
        {/* Balance Card */}
        <View style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>我的余额</Text>
          <Text style={styles.balanceValue}>
            {userBalance.toFixed(2)} USDC
          </Text>
          <View style={styles.balanceBar}>
            <View
              style={[
                styles.balanceBarFill,
                { width: `${Math.max(10, utilization)}%` },
              ]}
            />
          </View>
          <Text style={styles.balanceHint}>
            {utilization.toFixed(1)}% 可用
          </Text>
        </View>

        {/* Channel Info */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>通道信息</Text>

          <InfoRow
            label="通道地址"
            value={channel.channelId.slice(0, 8) + '...' + channel.channelId.slice(-8)}
          />
          <InfoRow label="状态" value={getStatusText(channel.status)} />
          <InfoRow label="Nonce" value={channel.nonce.toString()} />
          <InfoRow
            label="创建时间"
            value={new Date(channel.createdAt).toLocaleString('zh-CN')}
          />
          <InfoRow
            label="最后更新"
            value={new Date(channel.lastUpdated).toLocaleString('zh-CN')}
          />
        </View>

        {/* Balances */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>余额分布</Text>

          <View style={styles.balanceRow}>
            <View style={styles.balanceItem}>
              <Text style={styles.balanceItemLabel}>用户余额</Text>
              <Text style={styles.balanceItemValue}>
                {channel.userBalance}
              </Text>
            </View>
            <View style={styles.balanceItem}>
              <Text style={styles.balanceItemLabel}>聚合商余额</Text>
              <Text style={styles.balanceItemValue}>
                {channel.aggregatorBalance}
              </Text>
            </View>
          </View>

          <View style={styles.totalBalance}>
            <Text style={styles.totalBalanceLabel}>总锁定金额</Text>
            <Text style={styles.totalBalanceValue}>
              {totalBalance.toFixed(2)} USDC
            </Text>
          </View>
        </View>

        {/* Aggregator Info */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>聚合商</Text>
          <InfoRow
            label="地址"
            value={channel.aggregator.slice(0, 8) + '...' + channel.aggregator.slice(-4)}
          />
        </View>
      </ScrollView>

      {/* Actions */}
      <View style={styles.actions}>
        <TouchableOpacity style={styles.actionButton} onPress={handleAddFunds}>
          <Text style={styles.actionButtonText}>+ 充值</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.actionButton, styles.closeButton]}
          onPress={handleCloseChannel}
        >
          <Text style={[styles.actionButtonText, styles.closeButtonText]}>
            关闭通道
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function getStatusText(status: string): string {
  const statusMap: Record<string, string> = {
    OPENING: '开启中',
    OPEN: '开启',
    UPDATING: '更新中',
    CLOSING: '关闭中',
    CLOSED: '已关闭',
    CHALLENGE: '争议中',
  };
  return statusMap[status] || status;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0A0E27',
  },
  errorText: {
    color: '#FFFFFF',
    textAlign: 'center',
    marginTop: 40,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  backButton: {
    fontSize: 24,
    color: '#00D9FF',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  scrollView: {
    flex: 1,
  },
  balanceCard: {
    backgroundColor: '#1E293B',
    margin: 20,
    padding: 24,
    borderRadius: 16,
    alignItems: 'center',
  },
  balanceLabel: {
    fontSize: 14,
    color: '#94A3B8',
    marginBottom: 8,
  },
  balanceValue: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#00D9FF',
    marginBottom: 16,
  },
  balanceBar: {
    width: '100%',
    height: 8,
    backgroundColor: '#334155',
    borderRadius: 4,
    overflow: 'hidden',
  },
  balanceBarFill: {
    height: '100%',
    backgroundColor: '#00D9FF',
  },
  balanceHint: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 8,
  },
  section: {
    backgroundColor: '#1E293B',
    marginHorizontal: 20,
    marginBottom: 20,
    padding: 16,
    borderRadius: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 12,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  infoLabel: {
    fontSize: 14,
    color: '#94A3B8',
  },
  infoValue: {
    fontSize: 14,
    color: '#FFFFFF',
  },
  balanceRow: {
    flexDirection: 'row',
    gap: 12,
  },
  balanceItem: {
    flex: 1,
    backgroundColor: '#0A0E27',
    padding: 12,
    borderRadius: 8,
  },
  balanceItemLabel: {
    fontSize: 12,
    color: '#94A3B8',
    marginBottom: 4,
  },
  balanceItemValue: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  totalBalance: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#334155',
  },
  totalBalanceLabel: {
    fontSize: 12,
    color: '#94A3B8',
  },
  totalBalanceValue: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#00D9FF',
    marginTop: 4,
  },
  actions: {
    flexDirection: 'row',
    padding: 20,
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  actionButton: {
    flex: 1,
    backgroundColor: '#00D9FF',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  actionButtonText: {
    color: '#0A0E27',
    fontSize: 16,
    fontWeight: '600',
  },
  closeButton: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#EF4444',
  },
  closeButtonText: {
    color: '#EF4444',
  },
});
