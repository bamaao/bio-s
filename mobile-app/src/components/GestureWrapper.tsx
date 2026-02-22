/**
 * Gesture Handler Wrapper for Main Screen
 *
 * Implements swipe gestures:
 * - Swipe Down: Show payment QR code (for merchant reverse scan)
 * - Swipe Up: Open Biø-Stream micro-payment dashboard
 *
 * SPEC: Hand gesture: swipe down to show payment code, swipe up for Stream dashboard
 */

import React, { useCallback } from 'react';
import { StyleSheet, Dimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  runOnJS,
} from 'react-native-reanimated';

import { triggerHaptic } from '../services/haptic/HapticService';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

// Gesture threshold for activation
const SWIPE_THRESHOLD = 100;
const VELOCITY_THRESHOLD = 500;

interface GestureWrapperProps {
  children: React.ReactNode;
  onSwipeDown?: () => void;  // Show payment QR
  onSwipeUp?: () => void;    // Open Stream dashboard
  enabled?: boolean;
}

const GestureWrapper: React.FC<GestureWrapperProps> = ({
  children,
  onSwipeDown,
  onSwipeUp,
  enabled = true,
}) => {
  const translateY = useSharedValue(0);
  const context = useSharedValue({ y: 0 });

  // Haptic feedback on gesture threshold
  const triggerGestureHaptic = useCallback(() => {
    triggerHaptic('selection');
  }, []);

  // Handle swipe down action
  const handleSwipeDown = useCallback(() => {
    if (onSwipeDown) {
      triggerHaptic('medium');
      onSwipeDown();
    }
  }, [onSwipeDown]);

  // Handle swipe up action
  const handleSwipeUp = useCallback(() => {
    if (onSwipeUp) {
      triggerHaptic('medium');
      onSwipeUp();
    }
  }, [onSwipeUp]);

  const panGesture = Gesture.Pan()
    .enabled(enabled)
    .onStart(() => {
      context.value = { y: translateY.value };
    })
    .onUpdate((event) => {
      // Limit translation to prevent over-scroll
      const newY = context.value.y + event.translationY;
      translateY.value = Math.max(-SCREEN_HEIGHT * 0.3, Math.min(SCREEN_HEIGHT * 0.3, newY));

      // Haptic feedback when threshold is crossed
      if (Math.abs(event.translationY) >= SWIPE_THRESHOLD * 0.8) {
        runOnJS(triggerGestureHaptic)();
      }
    })
    .onEnd((event) => {
      const shouldTriggerDown = 
        event.translationY > SWIPE_THRESHOLD || 
        event.velocityY > VELOCITY_THRESHOLD;
      
      const shouldTriggerUp = 
        event.translationY < -SWIPE_THRESHOLD || 
        event.velocityY < -VELOCITY_THRESHOLD;

      // Trigger appropriate action
      if (shouldTriggerDown) {
        runOnJS(handleSwipeDown)();
      } else if (shouldTriggerUp) {
        runOnJS(handleSwipeUp)();
      }

      // Spring back to original position
      translateY.value = withSpring(0, {
        damping: 20,
        stiffness: 200,
      });
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View style={[styles.container, animatedStyle]}>
        {children}
      </Animated.View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});

export default GestureWrapper;
