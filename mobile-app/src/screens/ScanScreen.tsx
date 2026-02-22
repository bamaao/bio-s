/**
 * Scan Screen - QR Code Scanner for Payments
 *
 * Uses camera to scan Solana Pay QR codes.
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BarCodeScanner } from 'expo-barcode-scanner';

// Utils
import { parseSolanaPayURL } from '../utils/SolanaPayParser';

interface ScanScreenProps {
  navigation: any;
}

export default function ScanScreen({ navigation }: ScanScreenProps) {
  const insets = useSafeAreaInsets();
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [scanned, setScanned] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    (async () => {
      const { status } = await BarCodeScanner.requestPermissionsAsync();
      setHasPermission(status === 'granted');
    })();
  }, []);

  const handleBarCodeScanned = async ({ type, data }: { type: string; data: string }) => {
    if (scanned) return;

    setScanned(true);
    setLoading(true);

    try {
      console.log('[ScanScreen] Scanned:', data);

      // Parse Solana Pay URL
      const result = parseSolanaPayURL(data);

      if (!result.success) {
        Alert.alert('扫描失败', result.error || '无效的二维码');
        setScanned(false);
        setLoading(false);
        return;
      }

      const { recipient, amount, reference, memo, currency, label } = result.data!;

      // Validate parsed data
      if (!amount) {
        // If no amount, navigate to AmountInputScreen
        navigation.navigate('AmountInput', {
          recipient: recipient.toBase58(),
          reference,
          aggregatorAddress: memo,
          merchantLabel: label || '商家',
          currency: currency || 'USDC',
        });

        setScanned(false);
        setLoading(false);
        return;
      }

      // Navigate to payment confirmation
      navigation.navigate('PaymentConfirmation', {
        recipient: recipient.toBase58(),
        amount: amount.toFixed(),
        currency: currency || 'USDC',
        reference,
      });

      setLoading(false);
    } catch (error) {
      console.error('[ScanScreen] Scan error:', error);
      Alert.alert('错误', '无法解析二维码');
      setScanned(false);
      setLoading(false);
    }
  };

  if (hasPermission === null) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color="#00D9FF" />
          <Text style={styles.messageText}>请求相机权限...</Text>
        </View>
      </View>
    );
  }

  if (hasPermission === false) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.centerContainer}>
          <Text style={styles.errorText}>📷</Text>
          <Text style={styles.messageText}>没有相机权限</Text>
          <TouchableOpacity style={styles.button}>
            <Text style={styles.buttonText}>前往设置</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>扫描支付</Text>
        <Text style={styles.headerSubtitle}>将二维码放入框内</Text>
      </View>

      {/* Scanner */}
      <View style={styles.scannerContainer}>
        <BarCodeScanner
          onBarCodeScanned={scanned ? undefined : handleBarCodeScanned}
          style={StyleSheet.absoluteFillObject}
        />

        {/* Scanner Overlay */}
        <View style={styles.overlay}>
          <View style={styles.overlayTop} />
          <View style={styles.overlayMiddle}>
            <View style={styles.overlaySide} />
            <View style={styles.scanArea}>
              <View style={styles.corner} />
              <View style={[styles.corner, styles.cornerTR]} />
              <View style={[styles.corner, styles.cornerBL]} />
              <View style={[styles.corner, styles.cornerBR]} />
            </View>
            <View style={styles.overlaySide} />
          </View>
          <View style={styles.overlayBottom} />
        </View>

        {/* Loading Indicator */}
        {loading && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#00D9FF" />
            <Text style={styles.loadingText}>处理中...</Text>
          </View>
        )}

        {/* Hint */}
        <View style={styles.hintContainer}>
          <Text style={styles.hintText}>支持 Solana Pay 二维码</Text>
        </View>
      </View>

      {/* Reset Button */}
      {scanned && (
        <TouchableOpacity
          style={styles.resetButton}
          onPress={() => {
            setScanned(false);
            setLoading(false);
          }}
        >
          <Text style={styles.resetButtonText}>再次扫描</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0A0E27',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  messageText: {
    fontSize: 16,
    color: '#94A3B8',
    marginTop: 16,
  },
  errorText: {
    fontSize: 48,
    marginBottom: 16,
  },
  button: {
    backgroundColor: '#00D9FF',
    paddingHorizontal: 32,
    paddingVertical: 12,
    borderRadius: 8,
    marginTop: 24,
  },
  buttonText: {
    color: '#0A0E27',
    fontSize: 16,
    fontWeight: '600',
  },
  header: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  headerSubtitle: {
    fontSize: 14,
    color: '#94A3B8',
    marginTop: 4,
  },
  scannerContainer: {
    flex: 1,
    margin: 20,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#000',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
  },
  overlayTop: {
    flex: 1,
    backgroundColor: 'rgba(10, 14, 39, 0.8)',
  },
  overlayMiddle: {
    flexDirection: 'row',
    flex: 2,
  },
  overlaySide: {
    flex: 1,
    backgroundColor: 'rgba(10, 14, 39, 0.8)',
  },
  overlayBottom: {
    flex: 1,
    backgroundColor: 'rgba(10, 14, 39, 0.8)',
  },
  scanArea: {
    flex: 3,
    borderWidth: 2,
    borderColor: '#00D9FF',
    borderRadius: 12,
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderColor: '#00D9FF',
    borderWidth: 4,
    top: -2,
    left: -2,
  },
  cornerTR: {
    top: -2,
    left: undefined,
    right: -2,
  },
  cornerBL: {
    top: undefined,
    bottom: -2,
    left: -2,
  },
  cornerBR: {
    top: undefined,
    bottom: -2,
    left: undefined,
    right: -2,
  },
  loadingContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(10, 14, 39, 0.9)',
  },
  loadingText: {
    color: '#FFFFFF',
    marginTop: 12,
    fontSize: 16,
  },
  hintContainer: {
    position: 'absolute',
    bottom: 40,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  hintText: {
    color: '#FFFFFF',
    fontSize: 14,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  resetButton: {
    margin: 20,
    backgroundColor: '#00D9FF',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  resetButtonText: {
    color: '#0A0E27',
    fontSize: 16,
    fontWeight: '600',
  },
});
