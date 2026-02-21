/**
 * Biometric Prompt Component
 *
 * CRITICAL: Shows biometric authentication prompt for payment confirmation.
 * This prevents unauthorized transactions.
 */

import React, { useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Services
import { getPasskeyService } from '../services/biometric/PasskeyService';

interface BiometricPromptProps {
  visible: boolean;
  amount: string;
  recipient: string;
  onSuccess: () => void;
  onCancel: () => void;
  onError: (error: string) => void;
}

export default function BiometricPrompt({
  visible,
  amount,
  recipient,
  onSuccess,
  onCancel,
  onError,
}: BiometricPromptProps) {
  const insets = useSafeAreaInsets();
  const [authenticating, setAuthenticating] = React.useState(false);

  useEffect(() => {
    if (visible) {
      authenticate();
    }
  }, [visible]);

  const authenticate = async () => {
    setAuthenticating(true);

    try {
      const passkeyService = getPasskeyService();

      // Create payment message
      const message = JSON.stringify({
        action: 'payment',
        recipient,
        amount,
        timestamp: Date.now(),
      });

      const messageBytes = new TextEncoder().encode(message);

      // Authenticate with passkey
      await passkeyService.authenticate(messageBytes);

      // Success
      setAuthenticating(false);
      onSuccess();
    } catch (error) {
      setAuthenticating(false);
      onError(error instanceof Error ? error.message : '生物识别失败');
    }
  };

  return (
    <Modal visible={visible} animationType="fade" transparent>
      <View style={styles.overlay}>
        <View style={[styles.content, { paddingBottom: insets.bottom + 20 }]}>
          {/* Icon */}
          <View style={styles.iconContainer}>
            {authenticating ? (
              <ActivityIndicator size="large" color="#00D9FF" />
            ) : (
              <Text style={styles.icon}>🔐</Text>
            )}
          </View>

          {/* Title */}
          <Text style={styles.title}>生物识别验证</Text>

          {/* Message */}
          <Text style={styles.message}>
            使用生物识别确认支付
          </Text>

          {/* Payment Details */}
          <View style={styles.details}>
            <Text style={styles.detailsLabel}>支付金额</Text>
            <Text style={styles.detailsValue}>{amount}</Text>
          </View>

          <View style={styles.details}>
            <Text style={styles.detailsLabel}>收款方</Text>
            <Text style={styles.detailsValue}>
              {recipient.slice(0, 8)}...{recipient.slice(-4)}
            </Text>
          </View>

          {/* Instructions */}
          <View style={styles.instructions}>
            <Text style={styles.instructionText}>
              {authenticating
                ? '正在验证生物识别...'
                : '请使用指纹或面容ID进行验证'}
            </Text>
          </View>

          {/* Cancel Button */}
          {!authenticating && (
            <TouchableOpacity style={styles.cancelButton} onPress={onCancel}>
              <Text style={styles.cancelButtonText}>取消</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  content: {
    backgroundColor: '#1E293B',
    borderRadius: 24,
    padding: 32,
    width: '100%',
    alignItems: 'center',
  },
  iconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  icon: {
    fontSize: 36,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginBottom: 8,
  },
  message: {
    fontSize: 14,
    color: '#94A3B8',
    textAlign: 'center',
    marginBottom: 24,
  },
  details: {
    width: '100%',
    backgroundColor: '#0A0E27',
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
  },
  detailsLabel: {
    fontSize: 12,
    color: '#94A3B8',
    marginBottom: 4,
  },
  detailsValue: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  instructions: {
    backgroundColor: 'rgba(0, 217, 255, 0.05)',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 8,
    marginBottom: 20,
  },
  instructionText: {
    fontSize: 13,
    color: '#00D9FF',
    textAlign: 'center',
  },
  cancelButton: {
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 12,
  },
  cancelButtonText: {
    color: '#EF4444',
    fontSize: 16,
    fontWeight: '600',
  },
});
