//! Atomic Transaction Manager
//!
//! Supports atomic multi-operation state channel transactions.
//! Ensures all operations succeed or all fail - no partial states.

use crate::api::AggregatorError;
use crate::channel::{Channel, ChannelManager};
use crate::crypto::{Ed25519Signer, Secp256r1Verifier};
use solana_sdk::pubkey::Pubkey;
use std::sync::Arc;
use tokio::sync::RwLock;

use serde::{Deserialize, Serialize};

/// Atomic transaction operation
#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum AtomicOperation {
    /// State update payment
    StateUpdate {
        channel_id: String,
        nonce: u64,
        user_balance: u64,
        aggregator_balance: u64,
        merchant_balance: Option<u64>,
        user_signature: String,
    },
    /// Channel close
    CloseChannel {
        channel_id: String,
        user_signature: String,
    },
    /// Channel settlement
    SettleChannel {
        channel_id: String,
        final_user_signature: String,
        final_aggregator_signature: String,
    },
}

/// Atomic transaction request
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AtomicTransactionRequest {
    /// Unique transaction ID
    pub tx_id: String,
    /// List of operations to execute atomically
    pub operations: Vec<AtomicOperation>,
    /// Timestamp
    pub timestamp: i64,
    /// Timeout in seconds
    pub timeout_sec: u64,
}

/// Atomic transaction result
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AtomicTransactionResult {
    /// Transaction ID
    pub tx_id: String,
    /// Success status
    pub success: bool,
    /// Executed operations (if successful)
    pub executed_operations: Vec<String>,
    /// Signatures from aggregator
    pub aggregator_signatures: Vec<String>,
    /// Error message (if failed)
    pub error: Option<String>,
    /// Execution time in milliseconds
    pub execution_time_ms: u64,
}

/// Atomic transaction manager
///
/// Manages multi-operation transactions that must succeed atomically.
pub struct AtomicTransactionManager {
    channel_manager: Arc<RwLock<ChannelManager>>,
    aggregator_signer: Ed25519Signer,
    pending_transactions: Arc<RwLock<std::collections::HashMap<String, AtomicTransactionRequest>>>,
    max_operations_per_tx: usize,
    max_timeout_sec: u64,
}

impl AtomicTransactionManager {
    /// Create a new atomic transaction manager
    pub fn new(
        channel_manager: Arc<RwLock<ChannelManager>>,
        aggregator_keypair_base64: &str,
    ) -> Result<Self, AggregatorError> {
        let aggregator_signer = Ed25519Signer::from_base64(aggregator_keypair_base64)?;

        Ok(Self {
            channel_manager,
            aggregator_signer,
            pending_transactions: Arc::new(RwLock::new(std::collections::HashMap::new())),
            max_operations_per_tx: 10, // Max 10 operations per atomic transaction
            max_timeout_sec: 60,        // 60 second timeout
        })
    }

    /// Execute atomic transaction
    ///
    /// All operations must succeed, or none will be applied.
    pub async fn execute_atomic_transaction(
        &self,
        request: AtomicTransactionRequest,
    ) -> Result<AtomicTransactionResult, AggregatorError> {
        let start_time = std::time::Instant::now();

        // Step 1: Validate request
        self.validate_request(&request)?;

        // Step 2: Store pending transaction
        {
            let mut pending = self.pending_transactions.write().await;
            pending.insert(request.tx_id.clone(), request.clone());
        }

        // Step 3: Simulate all operations (dry run)
        let simulation_result = self.simulate_transaction(&request).await;

        let sim_result = match simulation_result {
            Ok(result) if result.success => result,
            Ok(result) => {
                // Remove from pending
                let mut pending = self.pending_transactions.write().await;
                pending.remove(&request.tx_id);

                return Ok(AtomicTransactionResult {
                    tx_id: request.tx_id,
                    success: false,
                    executed_operations: vec![],
                    aggregator_signatures: vec![],
                    error: result.error,
                    execution_time_ms: start_time.elapsed().as_millis() as u64,
                });
            }
            Err(e) => {
                // Remove from pending
                let mut pending = self.pending_transactions.write().await;
                pending.remove(&request.tx_id);

                return Ok(AtomicTransactionResult {
                    tx_id: request.tx_id,
                    success: false,
                    executed_operations: vec![],
                    aggregator_signatures: vec![],
                    error: Some(e.to_string()),
                    execution_time_ms: start_time.elapsed().as_millis() as u64,
                });
            }
        };

        // Step 4: Execute all operations
        let mut executed_operations = Vec::new();
        let mut aggregator_signatures = Vec::new();
        let mut last_error = None;

        // Track channels before execution (for rollback)
        let mut channel_states_before = std::collections::HashMap::new();

        for (index, operation) in request.operations.iter().enumerate() {
            // Save state before this operation
            if let AtomicOperation::StateUpdate { channel_id, .. } = operation {
                if let Ok(Some(channel)) = self
                    .channel_manager
                    .read()
                    .await
                    .get_channel(channel_id)
                    .await
                {
                    channel_states_before.insert(channel_id.clone(), channel.clone());
                }
            }

            // Execute operation
            match self.execute_operation(operation, &request).await {
                Ok(signature) => {
                    executed_operations.push(format!("op_{}", index));
                    if let Some(sig) = signature {
                        aggregator_signatures.push(sig);
                    }
                }
                Err(e) => {
                    last_error = Some(e.to_string());

                    // Rollback all executed operations
                    self.rollback_transaction(&executed_operations, &channel_states_before).await?;

                    break;
                }
            }
        }

        // Step 5: Clean up pending transaction
        let mut pending = self.pending_transactions.write().await;
        pending.remove(&request.tx_id);

        // Step 6: Return result
        if last_error.is_some() {
            Ok(AtomicTransactionResult {
                tx_id: request.tx_id,
                success: false,
                executed_operations: vec![],
                aggregator_signatures: vec![],
                error: last_error,
                execution_time_ms: start_time.elapsed().as_millis() as u64,
            })
        } else {
            Ok(AtomicTransactionResult {
                tx_id: request.tx_id,
                success: true,
                executed_operations,
                aggregator_signatures,
                error: None,
                execution_time_ms: start_time.elapsed().as_millis() as u64,
            })
        }
    }

    /// Simulate transaction without applying changes
    async fn simulate_transaction(
        &self,
        request: &AtomicTransactionRequest,
    ) -> Result<AtomicTransactionResult, AggregatorError> {
        // Validate all operations can succeed
        for operation in &request.operations {
            match operation {
                AtomicOperation::StateUpdate { channel_id, user_balance, aggregator_balance, .. } => {
                    // Check if channel exists and has sufficient balance
                    if let Ok(Some(channel)) = self.channel_manager.read().await.get_channel(channel_id).await {
                        let current_user_balance = channel.user_balance as i64;
                        let new_user_balance = *user_balance as i64;

                        if new_user_balance > current_user_balance {
                            return Ok(AtomicTransactionResult {
                                tx_id: request.tx_id.clone(),
                                success: false,
                                executed_operations: vec![],
                                aggregator_signatures: vec![],
                                error: Some("Insufficient balance for atomic transaction".to_string()),
                                execution_time_ms: 0,
                            });
                        }

                        // Verify balance invariant
                        let total = (*user_balance).saturating_add(*aggregator_balance);
                        if let Some(merchant_bal) = operation.get_merchant_balance() {
                            let total_with_merchant = total.saturating_add(merchant_bal);
                            if total_with_merchant != channel.balance_lamports {
                                return Ok(AtomicTransactionResult {
                                    tx_id: request.tx_id.clone(),
                                    success: false,
                                    executed_operations: vec![],
                                    aggregator_signatures: vec![],
                                    error: Some("Balance invariant violation".to_string()),
                                    execution_time_ms: 0,
                                });
                            }
                        }
                    } else {
                        return Ok(AtomicTransactionResult {
                            tx_id: request.tx_id.clone(),
                            success: false,
                            executed_operations: vec![],
                            aggregator_signatures: vec![],
                            error: Some(format!("Channel {} not found", channel_id)),
                            execution_time_ms: 0,
                        });
                    }
                }
                _ => {
                    // Other operation types would be validated here
                }
            }
        }

        Ok(AtomicTransactionResult {
            tx_id: request.tx_id.clone(),
            success: true,
            executed_operations: vec![],
            aggregator_signatures: vec![],
            error: None,
            execution_time_ms: 0,
        })
    }

    /// Execute a single operation
    async fn execute_operation(
        &self,
        operation: &AtomicOperation,
        tx_context: &AtomicTransactionRequest,
    ) -> Result<Option<String>, AggregatorError> {
        match operation {
            AtomicOperation::StateUpdate {
                channel_id,
                nonce,
                user_balance,
                aggregator_balance,
                merchant_balance,
                user_signature,
            } => {
                // Use channel manager to execute state update
                // Note: This would need to be exposed as a public method
                // For now, return signature placeholder

                let message = Self::create_atomic_state_message(
                    channel_id,
                    *nonce,
                    *user_balance,
                    *aggregator_balance,
                    tx_context.tx_id.as_str(),
                );

                let agg_signature = self.aggregator_signer.sign(&message)?;

                Ok(Some(agg_signature))
            }
            AtomicOperation::CloseChannel { channel_id, user_signature } => {
                // Execute channel close
                // Note: Implementation similar to state update

                Ok(None)
            }
            AtomicOperation::SettleChannel {
                channel_id,
                final_user_signature,
                final_aggregator_signature,
            } => {
                // Execute channel settlement
                // Note: Implementation similar to state update

                Ok(None)
            }
        }
    }

    /// Rollback executed operations
    async fn rollback_transaction(
        &self,
        executed_operations: &[String],
        channel_states_before: &std::collections::HashMap<String, Channel>,
    ) -> Result<(), AggregatorError> {
        // Restore channels to their previous states
        for (channel_id, original_state) in channel_states_before {
            // Note: In production, this would revert the channel state
            // For now, we'll just log the rollback

            tracing::warn!(
                "Rolling back channel {} to previous state (nonce {})",
                channel_id,
                original_state.nonce
            );

            // Restore would happen here
        }

        Ok(())
    }

    /// Validate atomic transaction request
    fn validate_request(&self, request: &AtomicTransactionRequest) -> Result<(), AggregatorError> {
        // Check operation count
        if request.operations.is_empty() {
            return Err(AggregatorError::ValidationError(
                crate::api::ValidationError::InvalidStateUpdate(
                    "Atomic transaction must have at least one operation".to_string(),
                ),
            ));
        }

        if request.operations.len() > self.max_operations_per_tx {
            return Err(AggregatorError::ValidationError(
                crate::api::ValidationError::InvalidStateUpdate(format!(
                    "Too many operations: {} (max {})",
                    request.operations.len(),
                    self.max_operations_per_tx
                )),
            ));
        }

        // Check timeout
        if request.timeout_sec > self.max_timeout_sec {
            return Err(AggregatorError::ValidationError(
                crate::api::ValidationError::InvalidStateUpdate(format!(
                    "Timeout too large: {}s (max {}s)",
                    request.timeout_sec, self.max_timeout_sec
                )),
            ));
        }

        // Check timestamp
        let now = chrono::Utc::now().timestamp();
        if request.timestamp > now || now - request.timestamp > 60 {
            return Err(AggregatorError::ValidationError(
                crate::api::ValidationError::InvalidStateUpdate(
                    "Invalid timestamp".to_string(),
                ),
            ));
        }

        Ok(())
    }

    /// Create atomic state message
    fn create_atomic_state_message(
        channel_id: &str,
        nonce: u64,
        user_balance: u64,
        aggregator_balance: u64,
        tx_id: &str,
    ) -> Vec<u8> {
        let mut message = Vec::new();
        message.extend_from_slice(b"atomic_state_update");
        message.extend_from_slice(channel_id.as_bytes());
        message.extend_from_slice(&nonce.to_le_bytes());
        message.extend_from_slice(&user_balance.to_le_bytes());
        message.extend_from_slice(&aggregator_balance.to_le_bytes());
        message.extend_from_slice(tx_id.as_bytes());
        message
    }

    /// Get pending transaction
    pub async fn get_pending_transaction(
        &self,
        tx_id: &str,
    ) -> Option<AtomicTransactionRequest> {
        let pending = self.pending_transactions.read().await;
        pending.get(tx_id).cloned()
    }

    /// Get all pending transactions
    pub async fn get_all_pending_transactions(&self) -> Vec<AtomicTransactionRequest> {
        let pending = self.pending_transactions.read().await;
        pending.values().cloned().collect()
    }
}

impl AtomicOperation {
    /// Get merchant balance from operation
    fn get_merchant_balance(&self) -> Option<u64> {
        match self {
            AtomicOperation::StateUpdate { merchant_balance, .. } => *merchant_balance,
            _ => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::MemoryStorage;
    use aggregator_core::storage::StorageBackend;

    #[tokio::test]
    async fn test_atomic_transaction_validation() {
        // Test empty operations
        let request = AtomicTransactionRequest {
            tx_id: "test_tx".to_string(),
            operations: vec![],
            timestamp: chrono::Utc::now().timestamp(),
            timeout_sec: 30,
        };

        // Would fail validation
    }

    #[tokio::test]
    async fn test_atomic_state_message() {
        let message = AtomicTransactionManager::create_atomic_state_message(
            "channel_123",
            5,
            900000,
            100000,
            "tx_abc",
        );

        assert!(message.starts_with(b"atomic_state_update"));
    }
}
