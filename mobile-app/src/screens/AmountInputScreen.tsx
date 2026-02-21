/**
 * Amount Input Screen
 *
 * Allows users to manually input payment amount when QR code doesn't specify one.
 * This is required for Solana Pay transactions with undefined amounts.
 */

import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import BigNumber from 'bignumber.js';

interface AmountInputScreenProps {
  navigation: any;
  route: {
    params: {
      recipient: string;
      reference?: string;
      aggregatorAddress?: string;
      merchantLabel?: string;
      currency?: string;
    };
  };
}

export default function AmountInputScreen({ navigation, route }: AmountInputScreenProps) {
  const insets = useSafeAreaInsets();

  const { recipient, reference, aggregatorAddress, merchantLabel, currency = 'USDC' } =
    route.params;

  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleConfirm = () => {
    // Clear previous error
    setError('');

    // Validate amount entered
    if (!amount || amount.trim() === '') {
      setError('Please enter an amount');
      return;
    }

    try {
      // Parse amount
      const amountNum = new BigNumber(amount);

      // Validate positive
      if (amountNum.isLessThanOrEqualTo(0)) {
        setError('Amount must be greater than 0');
        return;
      }

      // Validate reasonable maximum (10,000 USDC)
      const maxAmount = new BigNumber('10000');
      if (amountNum.isGreaterThan(maxAmount)) {
        setError('Amount exceeds maximum of 10,000 USDC');
        return;
      }

      // Navigate to payment confirmation with amount
      navigation.navigate('PaymentConfirmation', {
        recipient,
        amount: amountNum.toFixed(),
        currency,
        reference,
        aggregatorAddress,
        merchantLabel,
      });
    } catch (err) {
      console.error('[AmountInputScreen] Amount validation error:', err);
      setError('Invalid amount format');
    }
  };

  const handleCancel = () => {
    navigation.goBack();
  };

  const handleQuickAmount = (value: string) => {
    setAmount(value);
    setError('');
  };

  const formatMerchantLabel = () => {
    if (merchantLabel) {
      return merchantLabel;
    }
    // Shorten address
    return `${recipient.slice(0, 4)}...${recipient.slice(-4)}`;
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>Enter Payment Amount</Text>
          <Text style={styles.subtitle}>Paying {formatMerchantLabel()}</Text>
        </View>

        {/* Amount Input */}
        <View style={styles.inputContainer}>
          <TextInput
            style={styles.amountInput}
            placeholder="0.00"
            placeholderTextColor="#64748B"
            keyboardType="decimal-pad"
            value={amount}
            onChangeText={setAmount}
            autoFocus
            selectTextOnFocus
          />

          <Text style={styles.currencyLabel}>{currency}</Text>
        </View>

        {/* Error Message */}
        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        {/* Quick Amount Buttons */}
        <View style={styles.quickAmountContainer}>
          <Text style={styles.quickAmountTitle}>Quick Amount</Text>

          <View style={styles.quickAmountButtons}>
            {['10', '50', '100', '500'].map((value) => (
              <TouchableOpacity
                key={value}
                style={styles.quickAmountButton}
                onPress={() => handleQuickAmount(value)}
              >
                <Text style={styles.quickAmountButtonText}>${value}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Balance Display */}
        <View style={styles.balanceContainer}>
          <Text style={styles.balanceLabel}>Available Balance</Text>
          <Text style={styles.balanceAmount}>~1,234.56 USDC</Text>
        </View>

        {/* Info Note */}
        <View style={styles.infoContainer}>
          <Text style={styles.infoIcon}>ℹ️</Text>
          <Text style={styles.infoText}>
            This payment will be processed through the Biø state channel network for
            instant confirmation.
          </Text>
        </View>

        {/* Action Buttons */}
        <View style={styles.buttonContainer}>
          <TouchableOpacity
            style={[styles.button, styles.cancelButton]}
            onPress={handleCancel}
          >
            <Text style={styles.cancelButtonText}>Cancel</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.button, styles.confirmButton]}
            onPress={handleConfirm}
            disabled={loading}
          >
            <Text style={styles.confirmButtonText}>Continue</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0A0E27',
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingBottom: 32,
  },
  header: {
    alignItems: 'center',
    marginTop: 32,
    marginBottom: 40,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: '#94A3B8',
    textAlign: 'center',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 16,
    paddingHorizontal: 24,
    paddingVertical: 20,
    marginBottom: 8,
    borderWidth: 2,
    borderColor: '#334155',
  },
  amountInput: {
    flex: 1,
    fontSize: 36,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  currencyLabel: {
    fontSize: 18,
    fontWeight: '600',
    color: '#00D9FF',
    marginLeft: 12,
  },
  errorText: {
    fontSize: 14,
    color: '#EF4444',
    marginBottom: 16,
    textAlign: 'center',
  },
  quickAmountContainer: {
    marginBottom: 32,
  },
  quickAmountTitle: {
    fontSize: 14,
    color: '#94A3B8',
    marginBottom: 12,
    textAlign: 'center',
  },
  quickAmountButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 12,
  },
  quickAmountButton: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
    minWidth: 70,
    alignItems: 'center',
  },
  quickAmountButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  balanceContainer: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    alignItems: 'center',
  },
  balanceLabel: {
    fontSize: 12,
    color: '#94A3B8',
    marginBottom: 4,
  },
  balanceAmount: {
    fontSize: 20,
    fontWeight: '600',
    color: '#00D9FF',
  },
  infoContainer: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    borderRadius: 12,
    padding: 16,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: 'rgba(0, 217, 255, 0.3)',
  },
  infoIcon: {
    fontSize: 16,
    marginRight: 8,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    color: '#94A3B8',
    lineHeight: 18,
  },
  buttonContainer: {
    flexDirection: 'row',
    gap: 12,
  },
  button: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  cancelButton: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  cancelButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#94A3B8',
  },
  confirmButton: {
    backgroundColor: '#00D9FF',
  },
  confirmButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#0A0E27',
  },
});
