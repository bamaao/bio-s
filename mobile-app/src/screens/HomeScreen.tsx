/**
 * Home Screen - Main Wallet Dashboard
 *
 * Displays balance, recent transactions, and quick actions.
 * SPEC: Center visual is BiøPulse dynamic circle + fingerprint interaction layer
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BigNumber } from 'bignumber.js';
import NetInfo from '@react-native-community/netinfo';

// Components
import BalanceCard from '../components/BalanceCard';
import ActionButtons from '../components/ActionButtons';
import TransactionList from '../components/TransactionList';
import ChannelStatusBanner from '../components/ChannelStatusBanner';
import BioPulse, { PulseStatus, usePulseStatus } from '../components/BioPulse';
import OfflineStatusBanner from '../components/OfflineStatusBanner';

// Services
import { getChannelManager } from '../services/channels/ChannelManager';
import { triggerPaymentHaptic } from '../services/haptic/HapticService';

interface HomeScreenProps {
  navigation: any;
}

export default function HomeScreen({ navigation }: HomeScreenProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const channelManager = getChannelManager();

  const [balance, setBalance] = useState('1000.00');
  const [currency, setCurrency] = useState('USDC');
  const [refreshing, setRefreshing] = useState(false);
  const [channelCount, setChannelCount] = useState(0);
  const [totalChannelBalance, setTotalChannelBalance] = useState('0');

  // SPEC: BiøPulse status states
  const [isOnline, setIsOnline] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [voucherCount, setVoucherCount] = useState(10); // Mock voucher count

  // Derive pulse status from states
  const pulseStatus = usePulseStatus(isOnline, isProcessing, isSuccess);

  // Monitor network status
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener(state => {
      setIsOnline(state.isConnected ?? true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    loadChannelData();
  }, []);

  const loadChannelData = () => {
    const channels = channelManager.getActiveChannels();
    setChannelCount(channels.length);

    // SPEC: 必须使用 BigNumber.js 处理金额，严禁使用原生 number
    const totalBalance = channels.reduce((sum, ch) => {
      return sum.plus(new BigNumber(ch.userBalance));
    }, new BigNumber(0));

    setTotalChannelBalance(totalBalance.toFixed(2));
  };

  const onRefresh = async () => {
    setRefreshing(true);
    // Simulate refresh
    await new Promise(resolve => setTimeout(resolve, 1000));
    loadChannelData();
    setRefreshing(false);
  };

  // Handle pulse press - navigate to scan
  const handlePulsePress = () => {
    triggerPaymentHaptic();
    navigation.navigate('Scan');
  };

  // Handle pulse long press - open channel management
  const handlePulseLongPress = () => {
    navigation.navigate('Channels');
  };

  // Calculate pulse size based on screen width
  const pulseSize = Math.min(width * 0.5, 200);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Biø 钱包</Text>
        <TouchableOpacity style={styles.headerButton}>
          <Text style={styles.headerButtonText}>🔔</Text>
        </TouchableOpacity>
      </View>

      {/* SPEC: Offline status banner with amber color */}
      <OfflineStatusBanner
        isOffline={!isOnline}
        voucherCount={voucherCount}
        onPress={() => navigation.navigate('Settings')}
      />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#00D9FF"
          />
        }
      >
        {/* SPEC: BiøPulse as central visual element */}
        <View style={styles.pulseContainer}>
          <BioPulse
            status={pulseStatus}
            size={pulseSize}
            onPress={handlePulsePress}
            onLongPress={handlePulseLongPress}
          />
          <Text style={styles.pulseHint}>点按扫码支付</Text>
          <Text style={styles.pulseSubHint}>长按管理通道</Text>
        </View>

        {/* Balance Card */}
        <BalanceCard
          balance={balance}
          currency={currency}
          channelBalance={totalChannelBalance}
        />

        {/* Channel Status Banner */}
        {channelCount > 0 && (
          <ChannelStatusBanner
            channelCount={channelCount}
            totalBalance={totalChannelBalance}
            onPress={() => navigation.navigate('Channels')}
          />
        )}

        {/* Action Buttons */}
        <ActionButtons
          onScanPress={() => navigation.navigate('Scan')}
          onSendPress={() => {}}
          onReceivePress={() => {}}
        />

        {/* Recent Transactions */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>最近交易</Text>
            <TouchableOpacity>
              <Text style={styles.sectionLink}>查看全部</Text>
            </TouchableOpacity>
          </View>
          <TransactionList limit={5} />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0A0E27',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  headerButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#1E293B',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerButtonText: {
    fontSize: 20,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 40,
  },
  // SPEC: BiøPulse center container
  pulseContainer: {
    alignItems: 'center',
    paddingVertical: 32,
  },
  pulseHint: {
    color: '#94A3B8',
    fontSize: 14,
    marginTop: 16,
  },
  pulseSubHint: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 4,
  },
  section: {
    paddingHorizontal: 20,
    marginTop: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  sectionLink: {
    fontSize: 14,
    color: '#00D9FF',
  },
});
