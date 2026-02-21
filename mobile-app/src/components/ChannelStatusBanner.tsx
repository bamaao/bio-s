/**
 * Channel Status Banner Component
 *
 * Shows channel status summary on home screen.
 */

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';

interface ChannelStatusBannerProps {
  channelCount: number;
  totalBalance: string;
  onPress: () => void;
}

export default function ChannelStatusBanner({
  channelCount,
  totalBalance,
  onPress,
}: ChannelStatusBannerProps) {
  return (
    <TouchableOpacity style={styles.container} onPress={onPress}>
      <View style={styles.iconContainer}>
        <Text style={styles.icon}>⚡</Text>
      </View>
      <View style={styles.content}>
        <Text style={styles.title}>
          {channelCount} 个活跃通道
        </Text>
        <Text style={styles.subtitle}>
          总余额 {totalBalance} USDC · 即时支付
        </Text>
      </View>
      <Text style={styles.arrow}>›</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 217, 255, 0.05)',
    marginHorizontal: 20,
    marginBottom: 20,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(0, 217, 255, 0.2)',
  },
  iconContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  icon: {
    fontSize: 18,
  },
  content: {
    flex: 1,
  },
  title: {
    fontSize: 14,
    fontWeight: '600',
    color: '#00D9FF',
    marginBottom: 2,
  },
  subtitle: {
    fontSize: 12,
    color: '#94A3B8',
  },
  arrow: {
    fontSize: 20,
    color: '#00D9FF',
  },
});
