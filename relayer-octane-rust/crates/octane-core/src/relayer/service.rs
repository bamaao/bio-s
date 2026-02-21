use crate::api::{
    errors::OctaneError, types::FeeInfo, RelayRequest, RelayResponse, SimulateRequest,
    SimulateResponse,
};
use solana_client::rpc_client::RpcClient;
use solana_client::rpc_config::{RpcSendTransactionConfig, RpcSimulateTransactionConfig};
use solana_sdk::{
    commitment_config::{CommitmentConfig, CommitmentLevel},
    signature::{Keypair, Signature, Signer},
    transaction::Transaction,
};
use std::sync::Arc;
use std::time::Instant;
use tokio::sync::RwLock;
use tracing::{debug, info};

// Import the base64 Engine trait
use base64::Engine;

/// Transaction relayer metrics
#[derive(Debug, Clone, Default)]
pub struct RelayerMetrics {
    pub total_relayed: u64,
    pub successful: u64,
    pub failed: u64,
    pub total_relay_time_ms: u64,
}

/// Octane gasless relayer
///
/// Relays transactions by:
/// 1. Replacing the feePayer with the relayer's address
/// 2. Signing with the relayer's keypair
/// 3. Sending to the Solana network
pub struct OctaneRelayer {
    /// Relayer's keypair (pays the gas fees)
    keypair: Keypair,

    /// Solana RPC client
    rpc_client: Arc<RpcClient>,

    /// Fee information
    fee_info: FeeInfo,

    /// Metrics
    metrics: Arc<RwLock<RelayerMetrics>>,
}

impl OctaneRelayer {
    /// Create a new Octane relayer
    ///
    /// # Arguments
    /// * `rpc_url` - Solana RPC URL
    /// * `keypair_base64` - Relayer's keypair in base64
    /// * `fee_info` - Fee information
    pub fn new(
        rpc_url: String,
        keypair_base64: &str,
        fee_info: FeeInfo,
    ) -> Result<Self, OctaneError> {
        // Decode keypair
        let keypair_bytes = base64::engine::general_purpose::STANDARD
            .decode(keypair_base64)
            .map_err(|e| OctaneError::KeypairError(format!("Invalid base64: {}", e)))?;

        let keypair = Keypair::from_bytes(&keypair_bytes)
            .map_err(|e| OctaneError::KeypairError(format!("Invalid keypair: {}", e)))?;

        let rpc_client = Arc::new(RpcClient::new(rpc_url));

        info!("Octane Relayer initialized");
        info!("Relayer address: {}", keypair.pubkey());
        info!("Fee: {} lamports", fee_info.total());

        Ok(Self {
            keypair,
            rpc_client,
            fee_info,
            metrics: Arc::new(RwLock::new(RelayerMetrics::default())),
        })
    }

    /// Get relayer's public key
    pub fn pubkey(&self) -> String {
        self.keypair.pubkey().to_string()
    }

    /// Get current fee info
    pub fn fee_info(&self) -> FeeInfo {
        self.fee_info.clone()
    }

    /// Update fee info
    pub async fn update_fee(&mut self, fee_info: FeeInfo) {
        self.fee_info = fee_info;
        info!("Fee updated to: {} lamports", self.fee_info.total());
    }

    /// Get current metrics
    pub async fn get_metrics(&self) -> RelayerMetrics {
        self.metrics.read().await.clone()
    }

    /// Relay a transaction
    ///
    /// # Process
    /// 1. Deserialize the transaction
    /// 2. Set feePayer to relayer's address
    /// 3. Sign with relayer's keypair
    /// 4. Send to Solana network
    pub async fn relay_transaction(&self, request: RelayRequest) -> Result<RelayResponse, OctaneError> {
        let start = Instant::now();

        // Update metrics
        {
            let mut metrics = self.metrics.write().await;
            metrics.total_relayed += 1;
        }

        debug!("Relaying transaction...");

        // Deserialize transaction
        let tx = Self::deserialize_transaction(&request.transaction)?;

        // Get recent blockhash
        let recent_blockhash = self
            .rpc_client
            .get_latest_blockhash()
            .map_err(|e| OctaneError::SolanaError(format!("Failed to get blockhash: {}", e)))?;

        // Clone transaction for modification
        let mut signed_tx = tx.clone();

        // Set fee payer and blockhash
        signed_tx.message.recent_blockhash = recent_blockhash;
        signed_tx.message.account_keys[0] = self.keypair.pubkey();

        // Sign transaction (use slice for Signers trait)
        let keypairs = &[&self.keypair];
        signed_tx.sign(keypairs, recent_blockhash);

        // Send transaction
        let signature = self
            .rpc_client
            .send_transaction_with_config(
                &signed_tx,
                RpcSendTransactionConfig {
                    skip_preflight: false,
                    preflight_commitment: Some(CommitmentLevel::Confirmed),
                    encoding: None,
                    max_retries: Some(3),
                    min_context_slot: None,
                },
            )
            .map_err(|e| OctaneError::relay_failed(format!("Send failed: {}", e)))?;

        let elapsed = start.elapsed().as_millis() as u64;

        // Update metrics
        {
            let mut metrics = self.metrics.write().await;
            metrics.successful += 1;
            metrics.total_relay_time_ms += elapsed;
        }

        info!("Transaction relayed: {} ({}ms)", signature, elapsed);

        Ok(RelayResponse::success(signature))
    }

    /// Simulate a transaction
    ///
    /// Simulates the transaction without actually sending it
    pub async fn simulate_transaction(
        &self,
        request: SimulateRequest,
    ) -> Result<SimulateResponse, OctaneError> {
        debug!("Simulating transaction...");

        // Deserialize transaction
        let tx = Self::deserialize_transaction(&request.transaction)?;

        // Simulate
        let simulation_result = self
            .rpc_client
            .simulate_transaction_with_config(
                &tx,
                RpcSimulateTransactionConfig {
                    sig_verify: true,
                    replace_recent_blockhash: true,
                    commitment: Some(CommitmentConfig {
                        commitment: CommitmentLevel::Confirmed,
                    }),
                    ..Default::default()
                },
            )
            .map_err(|e| OctaneError::simulation_failed(format!("Simulation failed: {}", e)))?;

        let result = simulation_result.value;

        Ok(SimulateResponse::success(crate::api::types::SimulationResult {
            success: result.err.is_none(),
            units_consumed: result.units_consumed.unwrap_or(0),
            logs: result.logs.unwrap_or_default(),
            return_data: result.return_data.map(|d| d.data.0),
            error: result.err.map(|e| e.to_string()),
        }))
    }

    /// Deserialize transaction from base64
    fn deserialize_transaction(base64_tx: &str) -> Result<Transaction, OctaneError> {
        use base64::Engine;

        let tx_bytes = base64::engine::general_purpose::STANDARD
            .decode(base64_tx)
            .map_err(|e| OctaneError::Base64Error(format!("Invalid base64: {}", e)))?;

        // Try legacy transaction first
        if let Ok(tx) = bincode::deserialize::<Transaction>(&tx_bytes) {
            return Ok(tx);
        }

        // Try versioned transaction (convert to legacy for now)
        // In production, should handle VersionedTransaction properly
        Err(OctaneError::InvalidTransactionFormat)
    }

    /// Check if the relayer has sufficient balance
    pub fn check_balance(&self) -> Result<u64, OctaneError> {
        let balance = self
            .rpc_client
            .get_balance(&self.keypair.pubkey())
            .map_err(|e| OctaneError::SolanaError(format!("Get balance failed: {}", e)))?;

        Ok(balance)
    }

    /// Request airdrop (devnet/testnet only)
    pub async fn request_airdrop(&self, amount: u64) -> Result<Signature, OctaneError> {
        let signature = self
            .rpc_client
            .request_airdrop(&self.keypair.pubkey(), amount)
            .map_err(|e| OctaneError::SolanaError(format!("Airdrop failed: {}", e)))?;

        Ok(signature)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_fee_info() {
        let fee = FeeInfo::default();
        assert_eq!(fee.total(), 5000);
    }

    #[test]
    fn test_relayer_metrics() {
        let metrics = RelayerMetrics::default();
        assert_eq!(metrics.total_relayed, 0);
        assert_eq!(metrics.successful, 0);
    }
}
