/**
 * Offline Status Banner
 *
 * Displays amber-colored status bar when device is offline.
 * Shows remaining vouchers for offline payments.
 *
 * SPEC: Amber status bar when offline: "Biø-Pass: Offline (Vouchers: X remaining)"
 */

import React from 'react';
import { StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

interface OfflineStatusBannerProps {
  isOffline: boolean;
  voucherCount: number;
  onPress?: () => void;
}

const OfflineStatusBanner: React.FC<OfflineStatusBannerProps> = ({
  isOffline,
  voucherCount,
  onPress,
}) => {
  const pulseOpacity = useSharedValue(1);

  // Subtle pulse animation for attention
  React.useEffect(() => {
    if (isOffline) {
      pulseOpacity.value = withRepeat(
        withSequence(
          withTiming(0.7, { duration: 1000 }),
          withTiming(1, { duration: 1000 })
        ),
        -1,
        false
      );
    }
  }, [isOffline]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: pulseOpacity.value,
  }));

  if (!isOffline) {
    return null;
  }

  const hasVouchers = voucherCount > 0;
  const voucherText = hasVouchers
    ? `Vouchers: ${voucherCount} remaining`
    : 'No vouchers - payments unavailable';

  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8}>
      <Animated.View style={[styles.container, animatedStyle]}>
        <View style={styles.iconContainer}>
          <Text style={styles.icon}>📡</Text>
        </View>
        <View style={styles.textContainer}>
          <Text style={styles.title}>Biø-Pass: Offline</Text>
          <Text style={[styles.subtitle, !hasVouchers && styles.warningText]}>
            {voucherText}
          </Text>
        </View>
        {hasVouchers && (
          <View style={styles.indicator}>
            <Text style={styles.indicatorText}>BLE Ready</Text>
          </View>
        )}
      </Animated.View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FFB800', // Amber for offline
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    marginHorizontal: 16,
    marginVertical: 8,
    borderRadius: 12,
  },
  iconContainer: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  icon: {
    fontSize: 16,
  },
  textContainer: {
    flex: 1,
  },
  title: {
    color: '#000',
    fontSize: 14,
    fontWeight: '600',
  },
  subtitle: {
    color: 'rgba(0, 0, 0, 0.7)',
    fontSize: 12,
    marginTop: 2,
  },
  warningText: {
    color: '#D00',
  },
  indicator: {
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  indicatorText: {
    color: '#000',
    fontSize: 10,
    fontWeight: '600',
  },
});

export default OfflineStatusBanner;
