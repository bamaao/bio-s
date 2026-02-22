/**
 * MWA Authorization Screen
 *
 * Handles external app authorization requests.
 * Shows app details and asks user to approve/deny connection.
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Types
interface AuthorizationRequest {
  sessionId: string;
  appName: string;
  appIcon?: string;
  cluster: string;
  origin?: string;
}

interface MWAAuthorizationScreenProps {
  visible: boolean;
  request: AuthorizationRequest | null;
  onApprove: (result: { 
    publicKey: string; 
    accountLabel: string;
    credentialId?: string;
  }) => void;
  onReject: () => void;
  loading?: boolean;
}

export default function MWAAuthorizationScreen({
  visible,
  request,
  onApprove,
  onReject,
  loading = false,
}: MWAAuthorizationScreenProps) {
  const insets = useSafeAreaInsets();
  const [selectedAccount, setSelectedAccount] = useState<string>('default');

  // Mock accounts - in real implementation, this would come from wallet
  const accounts = [
    {
      id: 'default',
      name: '主账户',
      publicKey: 'B16B00B5F00D1234567890ABCDEF1234567890ABCDEF1234567890ABCDEF1234',
      balance: '1.25 SOL',
    },
    {
      id: 'secondary',
      name: '备用账户',
      publicKey: 'CAFEBABE1234567890ABCDEF1234567890ABCDEF1234567890ABCDEF12345678',
      balance: '0.87 SOL',
    },
  ];

  const handleApprove = () => {
    const selectedAccountData = accounts.find(acc => acc.id === selectedAccount);
    if (selectedAccountData) {
      onApprove({
        publicKey: selectedAccountData.publicKey,
        accountLabel: selectedAccountData.name,
        credentialId: selectedAccountData.id,
      });
    }
  };

  const getClusterName = (cluster: string) => {
    const clusterNames: Record<string, string> = {
      'mainnet-beta': '主网',
      'devnet': '开发网',
      'testnet': '测试网',
    };
    return clusterNames[cluster] || cluster;
  };

  if (!request) {
    return null;
  }

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.overlay}>
        <View style={[styles.container, { paddingBottom: insets.bottom + 20 }]}>
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.headerTitle}>应用连接请求</Text>
            <Text style={styles.headerSubtitle}>来自外部应用的授权请求</Text>
          </View>

          <ScrollView style={styles.content}>
            {/* App Info Card */}
            <View style={styles.appCard}>
              <View style={styles.appIconContainer}>
                <Text style={styles.appIcon}>📱</Text>
              </View>
              <Text style={styles.appName}>{request.appName}</Text>
              {request.origin && (
                <Text style={styles.appOrigin}>{request.origin}</Text>
              )}
              <View style={styles.clusterBadge}>
                <Text style={styles.clusterText}>
                  {getClusterName(request.cluster)}
                </Text>
              </View>
            </View>

            {/* Security Warning */}
            <View style={styles.warningCard}>
              <Text style={styles.warningIcon}>⚠️</Text>
              <View style={styles.warningContent}>
                <Text style={styles.warningTitle}>安全提醒</Text>
                <Text style={styles.warningText}>
                  此应用将能够请求您签署交易。请确认您信任此应用。
                </Text>
              </View>
            </View>

            {/* Account Selection */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>选择账户</Text>
              <Text style={styles.sectionSubtitle}>选择要授权的账户</Text>
              
              {accounts.map((account) => (
                <TouchableOpacity
                  key={account.id}
                  style={[
                    styles.accountOption,
                    selectedAccount === account.id && styles.accountOptionSelected,
                  ]}
                  onPress={() => setSelectedAccount(account.id)}
                >
                  <View style={styles.accountRadio}>
                    {selectedAccount === account.id && (
                      <View style={styles.accountRadioSelected} />
                    )}
                  </View>
                  
                  <View style={styles.accountInfo}>
                    <Text style={styles.accountName}>{account.name}</Text>
                    <Text style={styles.accountPublicKey} numberOfLines={1}>
                      {account.publicKey.slice(0, 6)}...{account.publicKey.slice(-4)}
                    </Text>
                    <Text style={styles.accountBalance}>{account.balance}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>

            {/* Permissions Info */}
            <View style={styles.permissionsCard}>
              <Text style={styles.permissionsTitle}>授权权限</Text>
              <View style={styles.permissionItem}>
                <Text style={styles.permissionIcon}>✅</Text>
                <Text style={styles.permissionText}>查看账户公钥</Text>
              </View>
              <View style={styles.permissionItem}>
                <Text style={styles.permissionIcon}>✅</Text>
                <Text style={styles.permissionText}>请求交易签名</Text>
              </View>
              <View style={styles.permissionItem}>
                <Text style={styles.permissionIcon}>❌</Text>
                <Text style={styles.permissionText}>无需私钥访问</Text>
              </View>
            </View>
          </ScrollView>

          {/* Action Buttons */}
          <View style={styles.footer}>
            <TouchableOpacity
              style={[styles.rejectButton, loading && styles.buttonDisabled]}
              onPress={onReject}
              disabled={loading}
            >
              <Text style={styles.rejectButtonText}>拒绝</Text>
            </TouchableOpacity>
            
            <TouchableOpacity
              style={[styles.approveButton, loading && styles.buttonDisabled]}
              onPress={handleApprove}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#0A0E27" />
              ) : (
                <Text style={styles.approveButtonText}>授权连接</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
  },
  container: {
    flex: 1,
    backgroundColor: '#0A0E27',
    margin: 16,
    borderRadius: 24,
    overflow: 'hidden',
  },
  header: {
    backgroundColor: '#1E293B',
    padding: 24,
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  headerSubtitle: {
    fontSize: 14,
    color: '#94A3B8',
  },
  content: {
    flex: 1,
    padding: 20,
  },
  appCard: {
    backgroundColor: '#1E293B',
    padding: 24,
    borderRadius: 16,
    alignItems: 'center',
    marginBottom: 20,
  },
  appIconContainer: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  appIcon: {
    fontSize: 32,
  },
  appName: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  appOrigin: {
    fontSize: 14,
    color: '#94A3B8',
    marginBottom: 12,
  },
  clusterBadge: {
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  clusterText: {
    color: '#00D9FF',
    fontSize: 12,
    fontWeight: '500',
  },
  warningCard: {
    flexDirection: 'row',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    padding: 16,
    borderRadius: 12,
    marginBottom: 20,
  },
  warningIcon: {
    fontSize: 20,
    marginRight: 12,
  },
  warningContent: {
    flex: 1,
  },
  warningTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#EF4444',
    marginBottom: 4,
  },
  warningText: {
    fontSize: 14,
    color: '#F87171',
    lineHeight: 20,
  },
  section: {
    backgroundColor: '#1E293B',
    padding: 16,
    borderRadius: 16,
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  sectionSubtitle: {
    fontSize: 14,
    color: '#94A3B8',
    marginBottom: 16,
  },
  accountOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderWidth: 2,
    borderColor: '#334155',
    borderRadius: 12,
    marginBottom: 12,
  },
  accountOptionSelected: {
    borderColor: '#00D9FF',
    backgroundColor: 'rgba(0, 217, 255, 0.05)',
  },
  accountRadio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#64748B',
    marginRight: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  accountRadioSelected: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#00D9FF',
  },
  accountInfo: {
    flex: 1,
  },
  accountName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 2,
  },
  accountPublicKey: {
    fontSize: 12,
    color: '#94A3B8',
    marginBottom: 4,
  },
  accountBalance: {
    fontSize: 14,
    color: '#00D9FF',
    fontWeight: '500',
  },
  permissionsCard: {
    backgroundColor: '#1E293B',
    padding: 16,
    borderRadius: 16,
  },
  permissionsTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 12,
  },
  permissionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
  },
  permissionIcon: {
    fontSize: 16,
    width: 24,
    marginRight: 12,
  },
  permissionText: {
    fontSize: 14,
    color: '#94A3B8',
  },
  footer: {
    flexDirection: 'row',
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    gap: 12,
  },
  rejectButton: {
    flex: 1,
    paddingVertical: 16,
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 12,
    alignItems: 'center',
  },
  approveButton: {
    flex: 1,
    paddingVertical: 16,
    backgroundColor: '#00D9FF',
    borderRadius: 12,
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  rejectButtonText: {
    color: '#EF4444',
    fontSize: 16,
    fontWeight: '600',
  },
  approveButtonText: {
    color: '#0A0E27',
    fontSize: 16,
    fontWeight: '600',
  },
});