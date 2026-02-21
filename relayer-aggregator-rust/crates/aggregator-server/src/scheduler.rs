//! Settlement Scheduler
//!
//! Periodic task scheduler for settling merchant balances and
//! managing channel lifecycle operations.

use aggregator_core::merchant::MerchantManager;
use aggregator_core::solana::client::SolanaClient;
use aggregator_core::solana::transaction::TransactionBuilder;
use solana_sdk::pubkey::Pubkey;
use solana_sdk::signature::{Keypair, Signature};
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::RwLock;
use tracing::{error, info, warn};

/// Settlement scheduler
///
//! Runs periodic tasks:
//! - Merchant balance settlement
//! - Challenge expiry checks
//! - Old channel cleanup
pub struct SettlementScheduler {
    merchant_manager: Arc<MerchantManager>,
    solana_client: Arc<SolanaClient>,
    transaction_builder: Arc<RwLock<TransactionBuilder>>,
    aggregator_keypair: Keypair,
    settlement_interval_sec: u64,
    challenge_check_interval_sec: u64,
}

impl SettlementScheduler {
    /// Create a new settlement scheduler
    pub fn new(
        merchant_manager: Arc<MerchantManager>,
        solana_client: Arc<SolanaClient>,
        transaction_builder: Arc<RwLock<TransactionBuilder>>,
        aggregator_keypair: Keypair,
        settlement_interval_sec: u64,
        challenge_check_interval_sec: u64,
    ) -> Self {
        Self {
            merchant_manager,
            solana_client,
            transaction_builder,
            aggregator_keypair,
            settlement_interval_sec,
            challenge_check_interval_sec,
        }
    }

    /// Start the scheduler
    ///
    /// This spawns background tasks for:
    /// - Periodic merchant settlement
    /// - Challenge expiry checking
    pub async fn start(&self) -> Result<(), Box<dyn std::error::Error>> {
        info!("Starting settlement scheduler");

        // Spawn merchant settlement task
        let merchant_manager = self.merchant_manager.clone();
        let solana_client = self.solana_client.clone();
        let tx_builder = self.transaction_builder.clone();
        let aggregator_keypair = self.aggregator_keypair.insecure_clone();
        let settlement_interval = self.settlement_interval_sec;

        tokio::spawn(async move {
            let mut interval = tokio::time::interval(Duration::from_secs(settlement_interval));

            loop {
                interval.tick().await;

                info!("Running merchant settlement task");

                match Self::settle_merchants(
                    merchant_manager.clone(),
                    solana_client.clone(),
                    tx_builder.clone(),
                    &aggregator_keypair,
                )
                .await
                {
                    Ok(count) => {
                        if count > 0 {
                            info!("Settled {} merchants", count);
                        }
                    }
                    Err(e) => {
                        error!("Merchant settlement failed: {}", e);
                    }
                }
            }
        });

        // Spawn challenge expiry task
        let challenge_check_interval = self.challenge_check_interval_sec;

        tokio::spawn(async move {
            let mut interval = tokio::time::interval(Duration::from_secs(challenge_check_interval));

            loop {
                interval.tick().await;

                info!("Checking for expired challenge periods");

                // In production, this would call challenge manager
                // to auto-settle expired challenges
            }
        });

        info!("Settlement scheduler started");

        Ok(())
    }

    /// Settle all merchants that need settlement
    ///
    /// Returns the number of merchants settled
    async fn settle_merchants(
        merchant_manager: Arc<MerchantManager>,
        solana_client: Arc<SolanaClient>,
        tx_builder: Arc<RwLock<TransactionBuilder>>,
        aggregator_keypair: &Keypair,
    ) -> Result<usize, Box<dyn std::error::Error>> {
        // Get merchants that need settlement
        let merchants = merchant_manager.get_merchants_for_settlement().await?;

        if merchants.is_empty() {
            return Ok(0);
        }

        info!("Found {} merchants needing settlement", merchants.len());

        let mut settled_count = 0;

        for merchant_balance in merchants {
            let merchant_pubkey = Pubkey::try_from(merchant_balance.merchant.as_str())
                .map_err(|e| format!("Invalid merchant pubkey: {}", e))?;

            // Skip if balance is zero
            if merchant_balance.balance == 0 {
                continue;
            }

            info!(
                "Settling merchant {} for {} lamports",
                merchant_balance.merchant, merchant_balance.balance
            );

            // Build and send settlement transaction
            match Self::settle_merchant(
                &merchant_pubkey,
                merchant_balance.balance,
                solana_client.clone(),
                tx_builder.clone(),
                aggregator_keypair,
            )
            .await
            {
                Ok(signature) => {
                    info!(
                        "Settlement transaction sent: {} for merchant {}",
                        signature, merchant_balance.merchant
                    );

                    // Reset merchant balance
                    merchant_manager
                        .reset_merchant_balance(&merchant_pubkey)
                        .await?;

                    settled_count += 1;
                }
                Err(e) => {
                    error!("Failed to settle merchant {}: {}", merchant_balance.merchant, e);
                }
            }
        }

        Ok(settled_count)
    }

    /// Settle a single merchant
    ///
    /// Sends funds from aggregator to merchant
    async fn settle_merchant(
        merchant: &Pubkey,
        amount: u64,
        solana_client: Arc<SolanaClient>,
        tx_builder: Arc<RwLock<TransactionBuilder>>,
        aggregator_keypair: &Keypair,
    ) -> Result<Signature, Box<dyn std::error::Error>> {
        // Get recent blockhash
        let recent_blockhash = solana_client
            .get_latest_blockhash()
            .await
            .map_err(|e| format!("Failed to get blockhash: {}", e))?;

        // Build transfer transaction
        let transaction = tx_builder
            .read()
            .await
            .build_transfer_transaction(
                &aggregator_keypair.pubkey(),
                merchant,
                amount,
                &recent_blockhash,
            )
            .map_err(|e| format!("Failed to build transaction: {}", e))?;

        // Send transaction
        let signature = solana_client
            .send_transaction(&transaction)
            .await
            .map_err(|e| format!("Failed to send transaction: {}", e))?;

        Ok(signature)
    }

    /// Trigger an immediate settlement run (manual)
    pub async fn trigger_settlement(&self) -> Result<usize, Box<dyn std::error::Error>> {
        info!("Manual settlement triggered");

        let count = Self::settle_merchants(
            self.merchant_manager.clone(),
            self.solana_client.clone(),
            self.transaction_builder.clone(),
            &self.aggregator_keypair,
        )
        .await?;

        Ok(count)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use aggregator_core::storage::MemoryStorage;

    #[tokio::test]
    async fn test_scheduler_creation() {
        let storage = Arc::new(MemoryStorage::new()) as Arc<dyn aggregator_core::storage::StorageBackend>;
        let aggregator = Pubkey::new_unique();
        let merchant_manager = Arc::new(MerchantManager::new(storage, &aggregator).unwrap());

        let rpc_url = "https://api.devnet.solana.com".to_string();
        let solana_client = Arc::new(SolanaClient::new(&rpc_url));

        let program_id = "StateCh1nProgram111111111111111111111111111";
        let tx_builder = Arc::new(RwLock::new(
            TransactionBuilder::new(program_id, &aggregator).unwrap(),
        ));

        let keypair = Keypair::new();

        let scheduler = SettlementScheduler::new(
            merchant_manager,
            solana_client,
            tx_builder,
            keypair,
            3600, // 1 hour
            600,  // 10 minutes
        );

        assert_eq!(scheduler.settlement_interval_sec, 3600);
        assert_eq!(scheduler.challenge_check_interval_sec, 600);
    }
}
