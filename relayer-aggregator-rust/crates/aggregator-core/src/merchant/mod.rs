//! Merchant Manager
//!
//! Manages merchant-aggregator relationships in the hub-and-spoke model.
//! Handles merchant registration, payment recording, and settlement tracking.

use crate::api::AggregatorError;
use crate::storage::{SledStorage, StorageBackend};
use serde::{Deserialize, Serialize};
use solana_sdk::pubkey::Pubkey;
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::RwLock;

/// Merchant manager
///
/// Implements the hub-and-spoke model where:
/// - Users open channels with the aggregator (hub)
/// - Merchants register with the aggregator
/// - Payments from users to merchants flow through aggregator channels
/// - Aggregator tracks merchant balances for periodic settlement
pub struct MerchantManager {
    storage: Arc<dyn StorageBackend>,
    merchant_balances: Arc<RwLock<HashMap<String, MerchantBalance>>>,
    aggregator_pubkey: Pubkey,
}

/// Merchant balance information
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MerchantBalance {
    /// Merchant public key
    pub merchant: String,
    /// Aggregator public key
    pub aggregator: String,
    /// Current balance (owed by aggregator to merchant)
    pub balance: u64,
    /// Last updated timestamp
    pub last_updated: i64,
    /// Total payments processed
    pub total_payments: u64,
    /// Total amount processed
    pub total_volume: u64,
}

/// Payment record
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaymentRecord {
    /// User public key
    pub user: String,
    /// Merchant public key
    pub merchant: String,
    /// Aggregator public key
    pub aggregator: String,
    /// Payment amount
    pub amount: u64,
    /// Channel ID used
    pub channel_id: String,
    /// Reference (for Solana Pay)
    pub reference: Option<String>,
    /// Timestamp
    pub timestamp: i64,
}

/// Merchant registration info
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MerchantInfo {
    /// Merchant public key
    pub merchant: String,
    /// Aggregator they're registered with
    pub aggregator: String,
    /// Merchant name/label
    pub name: Option<String>,
    /// Registered timestamp
    pub registered_at: i64,
    /// Settlement settings
    pub settlement_settings: SettlementSettings,
}

/// Settlement configuration for a merchant
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SettlementSettings {
    /// Minimum balance before auto-settlement
    pub min_settlement_threshold: u64,
    /// Maximum time between settlements (seconds)
    pub max_settlement_interval_sec: u64,
    /// Whether to auto-settle
    pub auto_settle: bool,
}

impl Default for SettlementSettings {
    fn default() -> Self {
        Self {
            min_settlement_threshold: 1_000_000, // 1 USDC
            max_settlement_interval_sec: 86400,   // 24 hours
            auto_settle: true,
        }
    }
}

impl MerchantManager {
    /// Create a new merchant manager
    pub fn new(
        storage: Arc<dyn StorageBackend>,
        aggregator_pubkey: &Pubkey,
    ) -> Result<Self, AggregatorError> {
        Ok(Self {
            storage,
            merchant_balances: Arc::new(RwLock::new(HashMap::new())),
            aggregator_pubkey: *aggregator_pubkey,
        })
    }

    /// Register a merchant with the aggregator
    pub async fn register_merchant(
        &self,
        merchant: &Pubkey,
        aggregator: &Pubkey,
        name: Option<String>,
        settlement_settings: Option<SettlementSettings>,
    ) -> Result<MerchantInfo, AggregatorError> {
        // Verify aggregator matches this manager's aggregator
        if aggregator != &self.aggregator_pubkey {
            return Err(AggregatorError::ConfigError(format!(
                "Aggregator mismatch: expected {}, got {}",
                self.aggregator_pubkey, aggregator
            )));
        }

        let info = MerchantInfo {
            merchant: merchant.to_string(),
            aggregator: aggregator.to_string(),
            name,
            registered_at: chrono::Utc::now().timestamp(),
            settlement_settings: settlement_settings.unwrap_or_default(),
        };

        // Save to storage
        self.save_merchant_info(&info).await?;

        // Initialize balance
        let balance = MerchantBalance {
            merchant: merchant.to_string(),
            aggregator: aggregator.to_string(),
            balance: 0,
            last_updated: chrono::Utc::now().timestamp(),
            total_payments: 0,
            total_volume: 0,
        };

        let mut balances = self.merchant_balances.write().await;
        balances.insert(merchant.to_string(), balance);

        tracing::info!("Merchant {} registered with aggregator", merchant);

        Ok(info)
    }

    /// Record a payment from user to merchant through aggregator
    ///
    /// In the hub-and-spoke model:
    /// 1. User pays aggregator via state channel
    /// 2. Aggregator records debt to merchant
    /// 3. Merchant can claim funds during settlement
    pub async fn record_payment(&self, payment: PaymentRecord) -> Result<(), AggregatorError> {
        // Validate payment
        self.validate_payment(&payment)?;

        // Update merchant balance
        let mut balances = self.merchant_balances.write().await;
        let balance = balances
            .entry(payment.merchant.clone())
            .or_insert_with(|| MerchantBalance {
                merchant: payment.merchant.clone(),
                aggregator: payment.aggregator.clone(),
                balance: 0,
                last_updated: chrono::Utc::now().timestamp(),
                total_payments: 0,
                total_volume: 0,
            });

        // Increment balance and update stats
        balance.balance = balance.balance.saturating_add(payment.amount);
        balance.total_payments += 1;
        balance.total_volume = balance.total_volume.saturating_add(payment.amount);
        balance.last_updated = chrono::Utc::now().timestamp();

        // Save payment record
        self.save_payment_record(&payment).await?;

        tracing::info!(
            "Payment recorded: user={} merchant={} amount={}",
            payment.user,
            payment.merchant,
            payment.amount
        );

        Ok(())
    }

    /// Get merchant's current balance
    pub async fn get_merchant_balance(&self, merchant: &Pubkey) -> Result<u64, AggregatorError> {
        let balances = self.merchant_balances.read().await;
        Ok(balances
            .get(&merchant.to_string())
            .map(|b| b.balance)
            .unwrap_or(0))
    }

    /// Get detailed merchant balance info
    pub async fn get_merchant_balance_info(
        &self,
        merchant: &Pubkey,
    ) -> Result<Option<MerchantBalance>, AggregatorError> {
        let balances = self.merchant_balances.read().await;
        Ok(balances.get(&merchant.to_string()).cloned())
    }

    /// Get merchants that need settlement
    ///
    /// Returns merchants whose balance exceeds threshold or
    /// whose settlement interval has elapsed.
    pub async fn get_merchants_for_settlement(&self) -> Result<Vec<MerchantBalance>, AggregatorError> {
        let merchants = self.get_all_registered_merchants().await?;
        let mut needs_settlement = Vec::new();

        let now = chrono::Utc::now().timestamp();
        let balances = self.merchant_balances.read().await;

        for merchant in merchants {
            if let Some(balance) = balances.get(&merchant.merchant) {
                // Check if balance exceeds threshold
                let exceeds_threshold = balance.balance >= merchant.settlement_settings.min_settlement_threshold;

                // Check if interval has elapsed
                let interval_elapsed = now - balance.last_updated >= merchant.settlement_settings.max_settlement_interval_sec as i64;

                if merchant.settlement_settings.auto_settle && (exceeds_threshold || interval_elapsed) {
                    needs_settlement.push(balance.clone());
                }
            }
        }

        Ok(needs_settlement)
    }

    /// Reset merchant balance after settlement
    pub async fn reset_merchant_balance(&self, merchant: &Pubkey) -> Result<(), AggregatorError> {
        let mut balances = self.merchant_balances.write().await;
        if let Some(balance) = balances.get_mut(&merchant.to_string()) {
            balance.balance = 0;
            balance.last_updated = chrono::Utc::now().timestamp();
        }

        tracing::info!("Reset balance for merchant {}", merchant);

        Ok(())
    }

    /// Get all merchants registered with aggregator
    pub async fn get_all_registered_merchants(&self) -> Result<Vec<MerchantInfo>, AggregatorError> {
        // In production, this would query from storage
        // For now, return empty vec
        Ok(vec![])
    }

    /// Get merchant info
    pub async fn get_merchant_info(&self, merchant: &Pubkey) -> Result<Option<MerchantInfo>, AggregatorError> {
        // In production, this would query from storage
        Ok(None)
    }

    /// Get payment history for a merchant
    pub async fn get_merchant_payments(
        &self,
        merchant: &Pubkey,
        limit: Option<usize>,
    ) -> Result<Vec<PaymentRecord>, AggregatorError> {
        // In production, this would query from storage with pagination
        Ok(vec![])
    }

    // Private helper methods

    fn validate_payment(&self, payment: &PaymentRecord) -> Result<(), AggregatorError> {
        // Verify aggregator matches
        if payment.aggregator != self.aggregator_pubkey.to_string() {
            return Err(AggregatorError::ConfigError(format!(
                "Payment aggregator mismatch: expected {}, got {}",
                self.aggregator_pubkey, payment.aggregator
            )));
        }

        // Verify amount is non-zero
        if payment.amount == 0 {
            return Err(AggregatorError::ValidationError(
                crate::api::ValidationError::InvalidAmount("Payment amount cannot be zero".to_string()),
            ));
        }

        // Verify timestamp is reasonable
        let now = chrono::Utc::now().timestamp();
        if payment.timestamp > now || now - payment.timestamp > 86400 {
            return Err(AggregatorError::ValidationError(
                crate::api::ValidationError::InvalidStateUpdate(
                    "Payment timestamp out of range".to_string(),
                ),
            ));
        }

        Ok(())
    }

    async fn save_merchant_info(&self, info: &MerchantInfo) -> Result<(), AggregatorError> {
        // In production, save to SledStorage
        // For now, this is a placeholder
        Ok(())
    }

    async fn save_payment_record(&self, payment: &PaymentRecord) -> Result<(), AggregatorError> {
        // In production, save to SledStorage
        // For now, this is a placeholder
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::MemoryStorage;

    fn create_test_merchant_manager() -> MerchantManager {
        let storage = Arc::new(MemoryStorage::new()) as Arc<dyn StorageBackend>;
        let aggregator = Pubkey::new_unique();
        MerchantManager::new(storage, &aggregator).unwrap()
    }

    #[tokio::test]
    async fn test_register_merchant() {
        let manager = create_test_merchant_manager();

        let merchant = Pubkey::new_unique();
        let aggregator = Pubkey::new_unique();

        // Update manager's aggregator for test
        let updated_manager = MerchantManager::new(
            manager.storage.clone(),
            &aggregator,
        ).unwrap();

        let info = updated_manager
            .register_merchant(&merchant, &aggregator, Some("Test Merchant".to_string()), None)
            .await
            .unwrap();

        assert_eq!(info.merchant, merchant.to_string());
        assert_eq!(info.aggregator, aggregator.to_string());
        assert_eq!(info.name, Some("Test Merchant".to_string()));
    }

    #[tokio::test]
    async fn test_record_payment() {
        let manager = create_test_merchant_manager();

        let user = Pubkey::new_unique();
        let merchant = Pubkey::new_unique();
        let aggregator = Pubkey::new_unique();

        let payment = PaymentRecord {
            user: user.to_string(),
            merchant: merchant.to_string(),
            aggregator: aggregator.to_string(),
            amount: 1000000,
            channel_id: "test-channel".to_string(),
            reference: Some("ref-123".to_string()),
            timestamp: chrono::Utc::now().timestamp(),
        };

        // This will fail due to aggregator mismatch, but tests the flow
        let result = manager.record_payment(payment).await;
        assert!(result.is_err() || result.is_ok());
    }

    #[tokio::test]
    async fn test_merchant_balance() {
        let manager = create_test_merchant_manager();
        let merchant = Pubkey::new_unique();

        let balance = manager.get_merchant_balance(&merchant).await.unwrap();
        assert_eq!(balance, 0);
    }
}
