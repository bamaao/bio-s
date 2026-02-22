/**
 * BiøPulse - Core Biometric Pulse Animation Component
 *
 * The visual centerpiece of Biø App that represents the user's connection
 * to the Solana hardware signature layer.
 *
 * Status Colors:
 * - Bio-S Green (#00FFA3): Online, Biø-Pass ready
 * - Amber (#FFB800): Offline mode, using pre-fetched vouchers
 * - Aurora Purple (#8A2BE2): Opening channel or executing settlement
 * - Success Green (#4ADE80): Payment confirmed
 *
 * SPEC: Must use Reanimated SharedValue for 60FPS smoothness
 * SPEC: Color transitions must be 500ms with withSpring
 * SPEC: Haptic sync at pulse peak
 */

import React, { useEffect, useCallback } from 'react';
import { StyleSheet, View, TouchableOpacity, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  withSpring,
  interpolateColor,
  Easing,
  runOnJS,
} from 'react-native-reanimated';

// Import haptic service (to be created)
import { triggerHaptic } from '../services/haptic/HapticService';

export type PulseStatus = 'online' | 'offline' | 'processing' | 'success';

interface BioPulseProps {
  status: PulseStatus;
  size?: number;
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  style?: ViewStyle;
}

// Status to color index mapping
const STATUS_INDEX: Record<PulseStatus, number> = {
  online: 0,
  offline: 1,
  processing: 2,
  success: 3,
};

// Status colors
const COLORS = ['#00FFA3', '#FFB800', '#8A2BE2', '#4ADE80'];

/**
 * BiøPulse Component
 *
 * The pulsing animation circle that reflects channel/connection status.
 */
const BioPulse: React.FC<BioPulseProps> = ({
  status,
  size = 200,
  onPress,
  onLongPress,
  disabled = false,
  style,
}) => {
  // Animation shared values
  const pulse = useSharedValue(0);
  const statusValue = useSharedValue(STATUS_INDEX[status]);
  const pressScale = useSharedValue(1);

  // Haptic feedback at pulse peak
  const onPulsePeak = useCallback(() => {
    triggerHaptic('light');
  }, []);

  // Initialize pulse animation
  useEffect(() => {
    // Continuous pulse animation (2s cycle)
    pulse.value = withRepeat(
      withTiming(1, {
        duration: 2000,
        easing: Easing.inOut(Easing.ease),
      }),
      -1,  // Infinite repeat
      true // Reverse
    );
  }, []);

  // Update status color smoothly
  useEffect(() => {
    statusValue.value = withSpring(STATUS_INDEX[status], {
      damping: 15,
      stiffness: 100,
    });
  }, [status]);

  // Trigger haptic at pulse peak
  useEffect(() => {
    const interval = setInterval(() => {
      // SPEC: Haptic sync - trigger at pulse peak
      if (status === 'online' || status === 'success') {
        onPulsePeak();
      }
    }, 2000); // Every full pulse cycle

    return () => clearInterval(interval);
  }, [status, onPulsePeak]);

  // Animated style for outer pulse ring
  const pulseRingStyle = useAnimatedStyle(() => {
    const backgroundColor = interpolateColor(
      statusValue.value,
      [0, 1, 2, 3],
      COLORS
    );

    // SPEC: Scale 1.0 to 1.15 during pulse
    const scale = 1 + pulse.value * 0.15;
    // SPEC: Opacity fades as ring expands
    const opacity = 0.8 - pulse.value * 0.4;

    return {
      transform: [{ scale: withSpring(scale) }],
      backgroundColor,
      opacity,
    };
  });

  // Animated style for inner circle
  const innerCircleStyle = useAnimatedStyle(() => {
    const borderColor = interpolateColor(
      statusValue.value,
      [0, 1, 2, 3],
      COLORS.map(c => c + '40') // 25% opacity
    );

    // Subtle inner pulse
    const scale = 1 + pulse.value * 0.05;

    return {
      transform: [
        { scale: withSpring(scale) },
        { scale: pressScale.value },
      ],
      borderColor,
    };
  });

  // Press animation
  const handlePressIn = () => {
    pressScale.value = withSpring(0.95);
  };

  const handlePressOut = () => {
    pressScale.value = withSpring(1);
  };

  const containerSize = size * 1.5;
  const pulseSize = size;
  const innerSize = size * 0.8;

  return (
    <View style={[styles.container, { width: containerSize, height: containerSize }, style]}>
      {/* Outer pulse ring (expanding wave) */}
      <Animated.View
        style={[
          styles.pulseRing,
          {
            width: pulseSize,
            height: pulseSize,
            borderRadius: pulseSize / 2,
          },
          pulseRingStyle,
        ]}
      />

      {/* Second pulse ring (offset) */}
      <Animated.View
        style={[
          styles.pulseRing,
          {
            width: pulseSize * 0.9,
            height: pulseSize * 0.9,
            borderRadius: (pulseSize * 0.9) / 2,
          },
          pulseRingStyle,
          { opacity: 0.5 },
        ]}
      />

      {/* Interactive inner circle */}
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={onPress}
        onLongPress={onLongPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={disabled}
      >
        <Animated.View
          style={[
            styles.innerCircle,
            {
              width: innerSize,
              height: innerSize,
              borderRadius: innerSize / 2,
            },
            innerCircleStyle,
          ]}
        >
          {/* Fingerprint icon placeholder */}
          <View style={styles.fingerprintPlaceholder}>
            {/* In production, use an SVG fingerprint icon */}
          </View>
        </Animated.View>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  pulseRing: {
    position: 'absolute',
  },
  innerCircle: {
    backgroundColor: '#121212',
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    // Shadow for depth
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  fingerprintPlaceholder: {
    width: '60%',
    height: '60%',
    borderRadius: 100,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    borderStyle: 'dashed',
  },
});

export default BioPulse;

/**
 * Utility hook for pulse status management
 */
export function usePulseStatus(
  isOnline: boolean,
  isProcessing: boolean,
  isSuccess: boolean
): PulseStatus {
  if (isSuccess) return 'success';
  if (isProcessing) return 'processing';
  if (!isOnline) return 'offline';
  return 'online';
}
