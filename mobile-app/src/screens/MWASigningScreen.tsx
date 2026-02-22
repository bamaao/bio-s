/**
 * MWA Transaction Signing Screen
 *
 * Displays parsed transaction details and requests biometric confirmation
 * for external app transaction signing requests.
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
import { PublicKey } from '@solana/web3.js';

// Types
interface TransactionDetails {
  feePayer?: string;
  recentBlockhash?: string;
  instructions: Array<{
    programId: string;
    keys: Array<{
      pubkey: string;
      isSigner: boolean;
      isWritable: boolean;
    }>;
    data: string;
  }>;
}

interface MWASigningScreenProps {
  visible: boolean;
  transactions: TransactionDetails[];
  appName: string;
  onApprove: (signatures: Uint8Array[]) => void;
  onReject: () => void;
  loading?: boolean;
}

export default function MWASigningScreen({
  visible,
  transactions,
  appName,
  onApprove,
  onReject,
  loading = false,
}: MWASigningScreenProps) {
  const insets = useSafeAreaInsets();
  const [showDetails, setShowDetails] = useState(false);

  // Parse transaction for display
  const parseTransactionInfo = (tx: TransactionDetails) => {
    const info = {
      type: '未知交易',
      amount: '0 SOL',
      recipient: '',
      program: '',
      warning: '',
    };

    // Check for transfer instructions
    const transferIx = tx.instructions.find(ix => 
      ix.programId === '11111111111111111111111111111111' // System Program
    );

    if (transferIx) {
      // Parse transfer instruction
      const keys = transferIx.keys;
      if (keys.length >= 2) {
        const fromKey = keys[0].pubkey;
        const toKey = keys[1].pubkey;
        
        // Try to extract amount from instruction data
        try {
          const data = Buffer.from(transferIx.data, 'base64');
          if (data.length >= 12) {
            // Transfer instruction format: [instruction_id: 1 byte][lamports: 8 bytes]
            const amountLamports = data.readBigUInt64LE(1);
            const amountSol = Number(amountLamports) / 1_000_000_000;
            info.amount = `${amountSol.toFixed(4)} SOL`;
          }
        } catch (e) {
          info.amount = '未知金额';
        }

        info.type = '转账交易';
        info.recipient = toKey;
        info.program = 'System Program';
      }
    } else if (tx.instructions.length > 0) {
      // Generic program call
      const firstIx = tx.instructions[0];
      info.type = '程序调用';
      info.program = firstIx.programId;
      info.warning = '这是一个复杂的程序调用，请仔细检查';
    }

    return info;
  };

  const handleApprove = async () => {
    // In real implementation, this would trigger biometric authentication
    // and then sign the transactions
    try {
      // Mock signatures - in real implementation, use actual signing
      const mockSignatures = transactions.map(() => 
        new Uint8Array(64).fill(0) // Mock 64-byte signature
      );
      
      onApprove(mockSignatures);
    } catch (error) {
      Alert.alert('签名失败', error instanceof Error ? error.message : '未知错误');
    }
  };

  const getTransactionSummary = () => {
    if (transactions.length === 0) return '无交易';
    if (transactions.length === 1) {
      const info = parseTransactionInfo(transactions[0]);
      return `${info.type} - ${info.amount}`;
    }
    return `${transactions.length} 个交易`;
  };

  if (!visible || transactions.length === 0) {
    return null;
  }

  const firstTx = transactions[0];
  const txInfo = parseTransactionInfo(firstTx);

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.overlay}>
        <View style={[styles.container, { paddingBottom: insets.bottom + 20 }]}>
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.headerTitle}>交易签名请求</Text>
            <Text style={styles.headerSubtitle}>
              来自 {appName} 的签名请求
            </Text>
          </View>

          <ScrollView style={styles.content}>
            {/* Transaction Summary Card */}
            <View style={styles.summaryCard}>
              <View style={styles.summaryIcon}>
                <Text style={styles.summaryIconText}>📝</Text>
              </View>
              <Text style={styles.summaryTitle}>交易摘要</Text>
              <Text style={styles.summaryText}>{getTransactionSummary()}</Text>
              
              {txInfo.warning && (
                <View style={styles.warningBox}>
                  <Text style={styles.warningIcon}>⚠️</Text>
                  <Text style={styles.warningText}>{txInfo.warning}</Text>
                </View>
              )}
            </View>

            {/* Transaction Details */}
            <View style={styles.detailsSection}>
              <View style={styles.detailsHeader}>
                <Text style={styles.detailsTitle}>交易详情</Text>
                <TouchableOpacity 
                  onPress={() => setShowDetails(!showDetails)}
                  style={styles.toggleButton}
                >
                  <Text style={styles.toggleText}>
                    {showDetails ? '收起' : '展开'}
                  </Text>
                </TouchableOpacity>
              </View>

              {showDetails && (
                <View style={styles.detailsContent}>
                  <DetailItem label="交易类型" value={txInfo.type} />
                  <DetailItem label="金额" value={txInfo.amount} highlight />
                  {txInfo.recipient && (
                    <DetailItem 
                      label="收款方" 
                      value={`${txInfo.recipient.slice(0, 8)}...${txInfo.recipient.slice(-4)}`} 
                    />
                  )}
                  <DetailItem label="程序" value={txInfo.program} />
                  
                  {firstTx.feePayer && (
                    <DetailItem 
                      label="手续费支付者" 
                      value={`${firstTx.feePayer.slice(0, 8)}...${firstTx.feePayer.slice(-4)}`} 
                    />
                  )}
                  
                  {firstTx.recentBlockhash && (
                    <DetailItem 
                      label="区块哈希" 
                      value={`${firstTx.recentBlockhash.slice(0, 8)}...${firstTx.recentBlockhash.slice(-4)}`} 
                    />
                  )}
                </View>
              )}
            </View>

            {/* Security Warning */}
            <View style={styles.securityCard}>
              <Text style={styles.securityIcon}>🔒</Text>
              <View style={styles.securityContent}>
                <Text style={styles.securityTitle}>安全提醒</Text>
                <Text style={styles.securityText}>
                  您即将为外部应用的交易进行签名。请确保您信任此应用并确认所有交易详情。
                </Text>
              </View>
            </View>

            {/* Instructions */}
            <View style={styles.instructionsCard}>
              <Text style={styles.instructionsTitle}>操作说明</Text>
              <View style={styles.instructionItem}>
                <Text style={styles.instructionNumber}>1</Text>
                <Text style={styles.instructionText}>仔细检查交易详情</Text>
              </View>
              <View style={styles.instructionItem}>
                <Text style={styles.instructionNumber}>2</Text>
                <Text style={styles.instructionText}>确认收款方和金额正确</Text>
              </View>
              <View style={styles.instructionItem}>
                <Text style={styles.instructionNumber}>3</Text>
                <Text style={styles.instructionText}>使用生物识别确认签名</Text>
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
                <Text style={styles.approveButtonText}>确认签名</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

// Helper Components
function DetailItem({ 
  label, 
  value, 
  highlight = false 
}: { 
  label: string; 
  value: string; 
  highlight?: boolean; 
}) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={[
        styles.detailValue, 
        highlight && styles.detailValueHighlight
      ]}>
        {value}
      </Text>
    </View>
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
  summaryCard: {
    backgroundColor: '#1E293B',
    padding: 24,
    borderRadius: 16,
    alignItems: 'center',
    marginBottom: 20,
  },
  summaryIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  summaryIconText: {
    fontSize: 24,
  },
  summaryTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 8,
  },
  summaryText: {
    fontSize: 16,
    color: '#94A3B8',
    textAlign: 'center',
    marginBottom: 12,
  },
  warningBox: {
    flexDirection: 'row',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  warningIcon: {
    fontSize: 16,
    marginRight: 8,
  },
  warningText: {
    flex: 1,
    fontSize: 14,
    color: '#EF4444',
    lineHeight: 20,
  },
  detailsSection: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    marginBottom: 20,
    overflow: 'hidden',
  },
  detailsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  detailsTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  toggleButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    borderRadius: 8,
  },
  toggleText: {
    color: '#00D9FF',
    fontSize: 14,
    fontWeight: '500',
  },
  detailsContent: {
    padding: 16,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  detailLabel: {
    fontSize: 14,
    color: '#94A3B8',
  },
  detailValue: {
    fontSize: 14,
    color: '#FFFFFF',
    fontWeight: '500',
  },
  detailValueHighlight: {
    color: '#00D9FF',
    fontWeight: '600',
  },
  securityCard: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    padding: 16,
    borderRadius: 12,
    marginBottom: 20,
  },
  securityIcon: {
    fontSize: 20,
    marginRight: 12,
  },
  securityContent: {
    flex: 1,
  },
  securityTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#00D9FF',
    marginBottom: 4,
  },
  securityText: {
    fontSize: 14,
    color: '#67E8F9',
    lineHeight: 20,
  },
  instructionsCard: {
    backgroundColor: '#1E293B',
    padding: 16,
    borderRadius: 16,
  },
  instructionsTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 12,
  },
  instructionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  instructionNumber: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#00D9FF',
    color: '#0A0E27',
    fontSize: 12,
    fontWeight: 'bold',
    textAlign: 'center',
    lineHeight: 24,
    marginRight: 12,
  },
  instructionText: {
    flex: 1,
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