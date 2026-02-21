use crate::api::AggregatorError;
use solana_client::rpc_client::RpcClient;
use solana_sdk::{
    commitment_config::{CommitmentConfig, CommitmentLevel},
    pubkey::Pubkey,
    signature::Signature as SolanaSignature,
    transaction::Transaction,
};
use std::time::Duration;

/// Solana RPC client wrapper with retry logic and timeout configuration
#[derive(Clone)]
pub struct SolanaClient {
    client: Arc<RpcClient>,
    commitment: CommitmentConfig,
}

impl std::fmt::Debug for SolanaClient {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("SolanaClient")
            .field("commitment", &self.commitment)
            .field("client", &"<RpcClient>")
            .finish()
    }
}

impl SolanaClient {
    /// Create a new Solana client with the specified RPC URL
    pub fn new(rpc_url: String) -> Self {
        let client = RpcClient::new_with_timeout_and_commitment(
            rpc_url,
            Duration::from_secs(30),
            CommitmentConfig::confirmed(),
        );

        Self {
            client: Arc::new(client),
            commitment: CommitmentConfig::confirmed(),
        }
    }

    /// Create client with custom commitment level
    pub fn with_commitment(rpc_url: String, commitment: CommitmentConfig) -> Self {
        let client = RpcClient::new_with_timeout_and_commitment(
            rpc_url,
            Duration::from_secs(30),
            commitment,
        );

        Self {
            client: Arc::new(client),
            commitment,
        }
    }

    /// Send and confirm a transaction
    ///
    /// # Arguments
    /// * `transaction` - The transaction to send
    ///
    /// # Returns
    /// The transaction signature
    pub async fn send_and_confirm(&self, transaction: &Transaction) -> Result<String, AggregatorError> {
        // Send transaction
        let signature = self
            .client
            .send_and_confirm_transaction_with_spinner_and_commitment(
                transaction,
                self.client.commitment(),
            )
            .map_err(|e| AggregatorError::SolanaError(format!("Send failed: {}", e)))?;

        Ok(signature.to_string())
    }

    /// Send transaction without confirmation (fire and forget)
    pub fn send_transaction(&self, transaction: &Transaction) -> Result<String, AggregatorError> {
        let signature = self
            .client
            .send_transaction(transaction)
            .map_err(|e| AggregatorError::SolanaError(format!("Send failed: {}", e)))?;

        Ok(signature.to_string())
    }

    /// Get account data
    pub fn get_account(&self, pubkey: &Pubkey) -> Result<solana_sdk::account::Account, AggregatorError> {
        self.client
            .get_account_with_commitment(pubkey, self.commitment)
            .map_err(|e| AggregatorError::SolanaError(format!("Get account failed: {}", e)))?
            .value
            .ok_or_else(|| AggregatorError::SolanaError(format!("Account not found: {}", pubkey)))
    }

    /// Get account balance in lamports
    pub fn get_balance(&self, pubkey: &Pubkey) -> Result<u64, AggregatorError> {
        Ok(self.client
            .get_balance_with_commitment(pubkey, self.commitment)
            .map_err(|e| AggregatorError::SolanaError(format!("Get balance failed: {}", e)))?
            .value)
    }

    /// Get latest blockhash
    pub fn get_latest_blockhash(&self) -> Result<solana_sdk::hash::Hash, AggregatorError> {
        self.client
            .get_latest_blockhash()
            .map_err(|e| AggregatorError::SolanaError(format!("Get blockhash failed: {}", e)))
    }

    /// Confirm a transaction
    pub async fn confirm_transaction(&self, signature: &str) -> Result<bool, AggregatorError> {
        let sig = SolanaSignature::from_str(signature)
            .map_err(|_| AggregatorError::SolanaError("Invalid signature".to_string()))?;

        self.client
            .confirm_transaction_with_commitment(&sig, self.commitment)
            .map_err(|e| AggregatorError::SolanaError(format!("Confirm failed: {}", e)))
            .map(|result| result.value)
    }

    /// Get transaction status
    pub fn get_transaction_status(
        &self,
        signature: &str,
    ) -> Result<Option<solana_sdk::transaction::Result<()>>, AggregatorError> {
        let sig = SolanaSignature::from_str(signature)
            .map_err(|_| AggregatorError::SolanaError("Invalid signature".to_string()))?;

        // Get transaction with confirmed commitment
        let tx = self.client.get_transaction_with_config(
            &sig,
            solana_client::rpc_config::RpcTransactionConfig {
                encoding: Some(solana_transaction_status::UiTransactionEncoding::Json),
                commitment: Some(self.commitment),
                max_supported_transaction_version: Some(0),
            },
        )
            .map_err(|e| AggregatorError::SolanaError(format!("Get status failed: {}", e)))?;

        // Extract status from transaction metadata
        let status = match &tx.transaction.meta {
            Some(meta) => Some(meta.status.clone()),
            None => None,
        };

        Ok(status)
    }

    /// Check if account exists
    pub fn account_exists(&self, pubkey: &Pubkey) -> Result<bool, AggregatorError> {
        match self.client.get_account(pubkey) {
            Ok(_) => Ok(true),
            Err(e) if e.to_string().contains("account not found") => Ok(false),
            Err(e) => Err(AggregatorError::SolanaError(e.to_string())),
        }
    }

    /// Get minimum balance for rent exemption
    pub fn get_minimum_balance_for_rent_exemption(
        &self,
        data_len: usize,
    ) -> Result<u64, AggregatorError> {
        self.client
            .get_minimum_balance_for_rent_exemption(data_len)
            .map_err(|e| AggregatorError::SolanaError(format!("Get rent failed: {}", e)))
    }

    /// Get current slot height
    pub fn get_slot(&self) -> Result<u64, AggregatorError> {
        self.client
            .get_slot_with_commitment(self.commitment)
            .map_err(|e| AggregatorError::SolanaError(format!("Get slot failed: {}", e)))
    }

    /// Airdrop SOL (devnet/testnet only)
    pub async fn request_airdrop(&self, pubkey: &Pubkey, lamports: u64) -> Result<String, AggregatorError> {
        // Simplified airdrop request - use default config
        let signature = self
            .client
            .request_airdrop(pubkey, lamports)
            .map_err(|e| AggregatorError::SolanaError(format!("Airdrop failed: {}", e)))?;

        Ok(signature.to_string())
    }

    /// Get cluster version
    pub fn get_version(&self) -> Result<String, AggregatorError> {
        self.client
            .get_version()
            .map(|v| format!("solana-core-{}", v.solana_core))
            .map_err(|e| AggregatorError::SolanaError(format!("Get version failed: {}", e)))
    }

    /// Get multiple accounts in a single RPC call
    pub fn get_multiple_accounts(
        &self,
        pubkeys: &[Pubkey],
    ) -> Result<Vec<Option<solana_sdk::account::Account>>, AggregatorError> {
        Ok(self
            .client
            .get_multiple_accounts_with_commitment(pubkeys, self.commitment)
            .map_err(|e| AggregatorError::SolanaError(format!("Get multiple failed: {}", e)))?
            .value)
    }

    /// Simulate a transaction without sending it
    pub fn simulate_transaction(
        &self,
        transaction: &Transaction,
    ) -> Result<solana_client::rpc_response::RpcSimulateTransactionResult, AggregatorError> {
        Ok(self
            .client
            .simulate_transaction(transaction)
            .map_err(|e| AggregatorError::SolanaError(format!("Simulation failed: {}", e)))?
            .value)
    }
}

use std::sync::Arc;
use std::str::FromStr;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_client_creation() {
        let client = SolanaClient::new("https://api.devnet.solana.com".to_string());
        assert_eq!(client.commitment.commitment, CommitmentLevel::Confirmed);
    }

    #[test]
    fn test_client_with_commitment() {
        let client =
            SolanaClient::with_commitment("https://api.devnet.solana.com".to_string(), CommitmentConfig::finalized());
        assert_eq!(client.commitment.commitment, CommitmentLevel::Finalized);
    }
}
