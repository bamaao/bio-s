/**
 * Action Buttons Component
 *
 * Quick action buttons for main wallet operations.
 */

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';

interface ActionButtonsProps {
  onScanPress: () => void;
  onSendPress: () => void;
  onReceivePress: () => void;
}

export default function ActionButtons({
  onScanPress,
  onSendPress,
  onReceivePress,
}: ActionButtonsProps) {
  return (
    <View style={styles.container}>
      <ActionButton
        icon="📷"
        label="扫码支付"
        onPress={onScanPress}
        color="#00D9FF"
      />
      <ActionButton
        icon="↑"
        label="转账"
        onPress={onSendPress}
        color="#7C3AED"
      />
      <ActionButton
        icon="↓"
        label="收款"
        onPress={onReceivePress}
        color="#10B981"
      />
    </View>
  );
}

interface ActionButtonProps {
  icon: string;
  label: string;
  onPress: () => void;
  color: string;
}

function ActionButton({ icon, label, onPress, color }: ActionButtonProps) {
  return (
    <TouchableOpacity style={styles.button} onPress={onPress}>
      <View style={[styles.iconContainer, { backgroundColor: color + '20' }]}>
        <Text style={styles.icon}>{icon}</Text>
      </View>
      <Text style={styles.label}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    gap: 12,
  },
  button: {
    flex: 1,
    alignItems: 'center',
  },
  iconContainer: {
    width: 56,
    height: 56,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  icon: {
    fontSize: 24,
  },
  label: {
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: '500',
  },
});
