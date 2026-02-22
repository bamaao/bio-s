/**
 * Haptic Feedback Service
 *
 * Provides tactile feedback for payment interactions.
 * Simulates biometric "heartbeat" feel during transactions.
 *
 * SPEC: Payment must include Haptic feedback to simulate bio-heartbeat
 * SPEC: Pulse peak must sync with ImpactFeedbackStyle.Light
 */

import { Platform, Vibration } from 'react-native';

// Haptic feedback intensity levels
export type HapticIntensity = 'light' | 'medium' | 'heavy' | 'selection' | 'success' | 'warning' | 'error';

// Vibration patterns (in ms)
const VIBRATION_PATTERNS: Record<HapticIntensity, number | number[]> = {
  light: 10,
  medium: 20,
  heavy: 40,
  selection: 5,
  success: [0, 50, 50, 100], // Double pulse for success
  warning: [0, 100, 50, 100], // Alert pattern
  error: [0, 100, 100, 100, 100, 100], // Triple pulse for error
};

// Haptic feedback queue to prevent spam
let lastHapticTime = 0;
const MIN_HAPTIC_INTERVAL = 50; // Minimum ms between haptics

/**
 * Trigger haptic feedback
 *
 * @param intensity - The intensity of the haptic feedback
 */
export function triggerHaptic(intensity: HapticIntensity = 'light'): void {
  const now = Date.now();

  // Prevent haptic spam
  if (now - lastHapticTime < MIN_HAPTIC_INTERVAL) {
    return;
  }

  lastHapticTime = now;

  try {
    // Use expo-haptics if available (preferred)
    // Falls back to React Native Vibration API
    const pattern = VIBRATION_PATTERNS[intensity];

    if (Platform.OS === 'ios') {
      // iOS: Use single vibration for light/medium, pattern for others
      if (typeof pattern === 'number') {
        Vibration.vibrate(pattern);
      } else {
        Vibration.vibrate(pattern);
      }
    } else {
      // Android: Direct vibration
      Vibration.vibrate(pattern);
    }
  } catch (error) {
    console.warn('[HapticService] Haptic feedback failed:', error);
  }
}

/**
 * Trigger payment-specific haptic feedback
 *
 * Simulates a "heartbeat" double-tap for bio-feel
 */
export function triggerPaymentHaptic(): void {
  // SPEC: Payment haptic should feel like a heartbeat
  // Two quick pulses like "lub-dub"
  triggerHaptic('success');
}

/**
 * Trigger scan success haptic
 */
export function triggerScanSuccessHaptic(): void {
  triggerHaptic('medium');
}

/**
 * Trigger biometric authentication haptic
 */
export function triggerBiometricHaptic(): void {
  triggerHaptic('light');
}

/**
 * Trigger payment confirmed haptic (strong confirmation)
 */
export function triggerPaymentConfirmedHaptic(): void {
  // Strong double-pulse to confirm payment
  Vibration.vibrate([0, 80, 80, 150]);
}

/**
 * Trigger error haptic
 */
export function triggerErrorHaptic(): void {
  triggerHaptic('error');
}

/**
 * Trigger offline mode alert haptic
 */
export function triggerOfflineAlertHaptic(): void {
  triggerHaptic('warning');
}

/**
 * Cancel all pending vibrations
 */
export function cancelAllHaptics(): void {
  Vibration.cancel();
}

/**
 * React hook for haptic feedback
 */
export function useHaptic() {
  return {
    trigger: triggerHaptic,
    payment: triggerPaymentHaptic,
    scanSuccess: triggerScanSuccessHaptic,
    biometric: triggerBiometricHaptic,
    confirmed: triggerPaymentConfirmedHaptic,
    error: triggerErrorHaptic,
    offlineAlert: triggerOfflineAlertHaptic,
    cancel: cancelAllHaptics,
  };
}

export default {
  triggerHaptic,
  triggerPaymentHaptic,
  triggerScanSuccessHaptic,
  triggerBiometricHaptic,
  triggerPaymentConfirmedHaptic,
  triggerErrorHaptic,
  triggerOfflineAlertHaptic,
  cancelAllHaptics,
};
