/**
 * Payment Confirmation Screen
 *
 * CRITICAL: Displays parsed transaction details before biometric signing.
 * NO BLIND SIGNING - User must see and confirm all details.
 */

import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BigNumber } from 'bignumber.js';

// Services
import { getPasskeyService } from '../services/biometric/PasskeyService';
import { getChannelManager, findBestChannelForPayment } from '../services/channels/ChannelManager';
import { createGaslessTransactionService } from '../services/octane/GaslessTransaction';
import { getPaymentValidator } from '../services/payment/PaymentValidator';
import { PublicKey } from '@solana/web3.js';

// Components
import BiometricPrompt from '../components/BiometricPrompt';

interface RouteParams {
  recipient: string;
  amount: string;
  currency: string;
  reference?: string;
  memo?: string;
}

interface Props {
  route: { params: RouteParams };
  navigation: any;
}

export default function PaymentConfirmationScreen({ route, navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { recipient, amount, currency, reference, memo } = route.params;

  const [loading, setLoading] = useState(false);
  const [biometricVisible, setBiometricVisible] = useState(false);
  const [useChannel, setUseChannel] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<'channel' | 'onchain'>('channel');

  const channelManager = getChannelManager();
  const validator = getPaymentValidator();

  const amountBig = new BigNumber(amount);
  const formattedAmount = `${currency} ${amountBig.toFixed(2)}`;

  // Check channel availability
  const activeChannels = channelManager.getActiveChannels();
  const bestChannel = findBestChannelForPayment(amountBig, activeChannels);

  const handleConfirm = async () => {
    // Show biometric prompt
    setBiometricVisible(true);
  };

  const handleBiometricSuccess = async () => {
    setBiometricVisible(false);
    setLoading(true);

    try {
      // Validate payment
      const validation = await validator.validatePayment({
        from: 'UserAddress', // Would get from wallet
        to: recipient,
        amount: amountBig,
        currency,
        forceOnChain: paymentMethod === 'onchain',
      });

      if (!validation.valid) {
        Alert.alert('验证失败', validation.error);
        setLoading(false);
        return;
      }

      // Process payment based on method
      if (paymentMethod === 'channel' && bestChannel) {
        // State channel payment
        await processChannelPayment();
      } else {
        // On-chain gasless payment
        await processGaslessPayment();
      }
    } catch (error) {
      console.error('[PaymentConfirmation] Error:', error);
      Alert.alert('支付失败', error instanceof Error ? error.message : '未知错误');
      setLoading(false);
    }
  };

  const processChannelPayment = async () => {
    try {
      const result = await channelManager.updateChannel(
        bestChannel!.channelId,
        amountBig,
        'aggregator'
      );

      setLoading(false);

      Alert.alert(
        '支付成功',
        `已支付 ${formattedAmount}\n通过状态通道`,
        [
          {
            text: '确定',
            onPress: () => navigation.goBack(),
          },
        ]
      );
    } catch (error) {
      throw error;
    }
  };

  const processGaslessPayment = async () => {
    try {
      const gaslessService = createGaslessTransactionService();

      // TODO: Get actual user wallet address
      const userPubkey = new PublicKey('11111111111111111111111111111111');
      const recipientPubkey = new PublicKey(recipient);

      const result = await gaslessService.sendGaslessPayment({
        from: userPubkey,
        to: recipientPubkey,
        amount: amountBig,
        currency,
      });

      setLoading(false);

      Alert.alert(
        '支付成功',
        `交易签名: ${result.signature.slice(0, 8)}...`,
        [
          {
            text: '确定',
            onPress: () => navigation.goBack(),
          },
        ]
      );
    } catch (error) {
      throw error;
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Text style={styles.headerBack}>← 返回</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>确认支付</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView style={styles.scrollView}>
        {/* Payment Amount Card */}
        <View style={styles.amountCard}>
          <Text style={styles.amountLabel}>支付金额</Text>
          <Text style={styles.amountValue}>{formattedAmount}</Text>
          {bestChannel && paymentMethod === 'channel' && (
            <View style={styles.channelBadge}>
              <Text style={styles.channelBadgeText}>⚡ 通道支付 - 即时到账</Text>
            </View>
          )}
        </View>

        {/* Transaction Details */}
        <View style={styles.detailsSection}>
          <Text style={styles.detailsTitle}>交易详情</Text>

          <DetailRow label="收款方" value={recipient.slice(0, 8) + '...' + recipient.slice(-4)} />
          <DetailRow label="金额" value={formattedAmount} />
          <DetailRow label="货币" value={currency} />

          {reference && <DetailRow label="参考号" value={reference} />}
          {memo && <DetailRow label="备注" value={memo} />}

          <View style={styles.warningBox}>
            <Text style={styles.warningIcon}>⚠️</Text>
            <Text style={styles.warningText}>
              请仔细核对收款方和金额，确认后无法撤销
            </Text>
          </View>
        </View>

        {/* Payment Method Selection */}
        {bestChannel && (
          <View style={styles.methodSection}>
            <Text style={styles.methodTitle}>支付方式</Text>

            <TouchableOpacity
              style={[styles.methodOption, paymentMethod === 'channel' && styles.methodOptionSelected]}
              onPress={() => setPaymentMethod('channel')}
            >
              <View style={styles.methodRadio}>
                {paymentMethod === 'channel' && <View style={styles.methodRadioSelected} />}
              </View>
              <View style={styles.methodInfo}>
                <Text style={styles.methodName}>状态通道</Text>
                <Text style={styles.methodDesc}>即时确认，无Gas费用</Text>
              </View>
              <Text style={styles.methodSpeed}>⚡</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.methodOption, paymentMethod === 'onchain' && styles.methodOptionSelected]}
              onPress={() => setPaymentMethod('onchain')}
            >
              <View style={styles.methodRadio}>
                {paymentMethod === 'onchain' && <View style={styles.methodRadioSelected} />}
              </View>
              <View style={styles.methodInfo}>
                <Text style={styles.methodName}>链上支付</Text>
                <Text style={styles.methodDesc}>直接上链，Gasless</Text>
              </View>
              <Text style={styles.methodSpeed}>🔗</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {/* Confirm Button */}
      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.confirmButton, loading && styles.confirmButtonDisabled]}
          onPress={handleConfirm}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#0A0E27" />
          ) : (
            <Text style={styles.confirmButtonText}>确认支付</Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Biometric Prompt Modal */}
      <BiometricPrompt
        visible={biometricVisible}
        amount={formattedAmount}
        recipient={recipient}
        onSuccess={handleBiometricSuccess}
        onCancel={() => setBiometricVisible(false)}
        onError={(error) => {
          setBiometricVisible(false);
          Alert.alert('生物识别失败', error);
        }}
      />
    </View>
  );
}

// Helper Components
function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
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
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  headerBack: {
    fontSize: 16,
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
  amountCard: {
    backgroundColor: '#1E293B',
    margin: 20,
    padding: 24,
    borderRadius: 16,
    alignItems: 'center',
  },
  amountLabel: {
    fontSize: 14,
    color: '#94A3B8',
    marginBottom: 8,
  },
  amountValue: {
    fontSize: 36,
    fontWeight: 'bold',
    color: '#00D9FF',
  },
  channelBadge: {
    marginTop: 12,
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  channelBadgeText: {
    fontSize: 12,
    color: '#00D9FF',
    fontWeight: '500',
  },
  detailsSection: {
    backgroundColor: '#1E293B',
    marginHorizontal: 20,
    marginBottom: 20,
    padding: 16,
    borderRadius: 16,
  },
  detailsTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 16,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  detailLabel: {
    fontSize: 14,
    color: '#94A3B8',
  },
  detailValue: {
    fontSize: 14,
    color: '#FFFFFF',
    fontWeight: '500',
  },
  warningBox: {
    flexDirection: 'row',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 8,
    marginTop: 16,
  },
  warningIcon: {
    fontSize: 16,
    marginRight: 8,
  },
  warningText: {
    flex: 1,
    fontSize: 12,
    color: '#EF4444',
    lineHeight: 18,
  },
  methodSection: {
    backgroundColor: '#1E293B',
    marginHorizontal: 20,
    marginBottom: 20,
    padding: 16,
    borderRadius: 16,
  },
  methodTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 12,
  },
  methodOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderWidth: 2,
    borderColor: '#334155',
    borderRadius: 12,
    marginBottom: 8,
  },
  methodOptionSelected: {
    borderColor: '#00D9FF',
    backgroundColor: 'rgba(0, 217, 255, 0.05)',
  },
  methodRadio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#64748B',
    marginRight: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  methodRadioSelected: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#00D9FF',
  },
  methodInfo: {
    flex: 1,
  },
  methodName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  methodDesc: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 2,
  },
  methodSpeed: {
    fontSize: 20,
  },
  footer: {
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  confirmButton: {
    backgroundColor: '#00D9FF',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  confirmButtonDisabled: {
    opacity: 0.6,
  },
  confirmButtonText: {
    color: '#0A0E27',
    fontSize: 16,
    fontWeight: 'bold',
  },
});
