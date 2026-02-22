/**
 * Payment QR Screen - User's Payment QR Code
 *
 * Shows user's payment QR code for merchant reverse scan.
 * SPEC: Swipe down to show payment code (for merchant reverse scan)
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { triggerHaptic } from '../services/haptic/HapticService';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const QR_SIZE = SCREEN_WIDTH * 0.65;

interface PaymentQRScreenProps {
  navigation: any;
  route?: {
    params?: {
      userAddress?: string;
    };
  };
}

export default function PaymentQRScreen({ navigation, route }: PaymentQRScreenProps) {
  const insets = useSafeAreaInsets();
  const userAddress = route?.params?.userAddress || 'BioUserAddress111111111111111111111111111';

  // Animation for QR code glow
  const glowOpacity = useSharedValue(0.5);

  useEffect(() => {
    // Pulse glow animation
    glowOpacity.value = withRepeat(
      withTiming(1, { duration: 1500 }),
      -1,
      true
    );

    // Haptic feedback on show
    triggerHaptic('light');
  }, []);

  const glowStyle = useAnimatedStyle(() => ({
    opacity: glowOpacity.value,
  }));

  // Build Solana Pay URL for receiving
  const qrData = `solana:${userAddress}?label=Biø用户`;

  const handleClose = () => {
    triggerHaptic('selection');
    navigation.goBack();
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={handleClose} style={styles.closeButton}>
          <Text style={styles.closeButtonText}>✕</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>我的付款码</Text>
        <View style={styles.closeButton} />
      </View>

      {/* QR Code Container */}
      <View style={styles.qrContainer}>
        {/* Glow Effect */}
        <Animated.View style={[styles.qrGlow, glowStyle]} />
        
        {/* QR Code */}
        <View style={styles.qrWrapper}>
          <QRCode
            value={qrData}
            size={QR_SIZE}
            backgroundColor="#FFFFFF"
            color="#0A0E27"
          />
        </View>
      </View>

      {/* User Info */}
      <View style={styles.infoContainer}>
        <Text style={styles.infoLabel}>向商家出示此码</Text>
        <Text style={styles.addressText}>
          {userAddress.slice(0, 8)}...{userAddress.slice(-8)}
        </Text>
      </View>

      {/* Instructions */}
      <View style={styles.instructionsContainer}>
        <Text style={styles.instructionText}>💡 商家扫描后可向您收款</Text>
        <Text style={styles.instructionText}>🔒 仅在您确认后才会扣款</Text>
      </View>

      {/* Pull indicator */}
      <View style={styles.pullIndicator}>
        <View style={styles.pullBar} />
        <Text style={styles.pullText}>下滑关闭</Text>
      </View>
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
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#1E293B',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButtonText: {
    color: '#FFFFFF',
    fontSize: 18,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  qrContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  qrGlow: {
    position: 'absolute',
    width: QR_SIZE + 40,
    height: QR_SIZE + 40,
    borderRadius: 24,
    backgroundColor: '#00FFA3',
    opacity: 0.3,
  },
  qrWrapper: {
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    elevation: 10,
    shadowColor: '#00FFA3',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 20,
  },
  infoContainer: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  infoLabel: {
    fontSize: 16,
    color: '#94A3B8',
    marginBottom: 8,
  },
  addressText: {
    fontSize: 14,
    color: '#64748B',
    fontFamily: 'monospace',
  },
  instructionsContainer: {
    paddingHorizontal: 40,
    paddingVertical: 20,
  },
  instructionText: {
    fontSize: 14,
    color: '#64748B',
    marginVertical: 4,
    textAlign: 'center',
  },
  pullIndicator: {
    alignItems: 'center',
    paddingBottom: 40,
  },
  pullBar: {
    width: 40,
    height: 4,
    backgroundColor: '#334155',
    borderRadius: 2,
    marginBottom: 8,
  },
  pullText: {
    fontSize: 12,
    color: '#64748B',
  },
});
