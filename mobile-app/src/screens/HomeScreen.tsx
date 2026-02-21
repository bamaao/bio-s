/**
 * Home Screen - Main Wallet Dashboard
 *
 * Displays balance, recent transactions, and quick actions.
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Components
import BalanceCard from '../components/BalanceCard';
import ActionButtons from '../components/ActionButtons';
import TransactionList from '../components/TransactionList';
import ChannelStatusBanner from '../components/ChannelStatusBanner';

// Services
import { getChannelManager } from '../services/channels/ChannelManager';

interface HomeScreenProps {
  navigation: any;
}

export default function HomeScreen({ navigation }: HomeScreenProps) {
  const insets = useSafeAreaInsets();
  const channelManager = getChannelManager();

  const [balance, setBalance] = useState('1000.00');
  const [currency, setCurrency] = useState('USDC');
  const [refreshing, setRefreshing] = useState(false);
  const [channelCount, setChannelCount] = useState(0);
  const [totalChannelBalance, setTotalChannelBalance] = useState('0');

  useEffect(() => {
    loadChannelData();
  }, []);

  const loadChannelData = () => {
    const channels = channelManager.getActiveChannels();
    setChannelCount(channels.length);

    const totalBalance = channels.reduce((sum, ch) => {
      return sum + parseFloat(ch.userBalance);
    }, 0);

    setTotalChannelBalance(totalBalance.toFixed(2));
  };

  const onRefresh = async () => {
    setRefreshing(true);
    // Simulate refresh
    await new Promise(resolve => setTimeout(resolve, 1000));
    loadChannelData();
    setRefreshing(false);
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Biø 钱包</Text>
        <TouchableOpacity style={styles.headerButton}>
          <Text style={styles.headerButtonText}>🔔</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scrollView}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#00D9FF"
          />
        }
      >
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
