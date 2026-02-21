//! Cross-Chain Atomic Transaction Manager
//!
//! Supports atomic swaps across different blockchains.
//! Uses HTLC (Hashed Timelock Contract) for trustless cross-chain exchanges.

use crate::api::AggregatorError;
use crate::channel::Channel;
use solana_sdk::pubkey::Pubkey;
use solana_sdk::signature::Signature;
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::RwLock;
use tokio::time::{sleep, Duration};

use serde::{Deserialize, Serialize};

/// Supported blockchain networks
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub enum BlockchainNetwork {
    Solana,
    Ethereum,
    BSC,
    Polygon,
    Arbitrum,
    Optimism,
    Avalanche,
    Fantom,
}

impl BlockchainNetwork {
    /// Get network identifier
    pub fn id(&self) -> &str {
        match self {
            BlockchainNetwork::Solana => "solana",
            BlockchainNetwork::Ethereum => "ethereum",
            BlockchainNetwork::BSC => "bsc",
            BlockchainNetwork::Polygon => "polygon",
            BlockchainNetwork::Arbitrum => "arbitrum",
            BlockchainNetwork::Optimism => "optimism",
            BlockchainNetwork::Avalanche => "avalanche",
            BlockchainNetwork::Fantom => "fantom",
        }
    }

    /// Get chain ID for EVM-compatible networks
    pub fn chain_id(&self) -> Option<u64> {
        match self {
            BlockchainNetwork::Solana => None, // Solana doesn't use chain IDs
            BlockchainNetwork::Ethereum => Some(1),
            BlockchainNetwork::BSC => Some(56),
            BlockchainNetwork::Polygon => Some(137),
            BlockchainNetwork::Arbitrum => Some(42161),
            BlockchainNetwork::Optimism => Some(10),
            BlockchainNetwork::Avalanche => Some(43114),
            BlockchainNetwork::Fantom => Some(250),
        }
    }

    /// Get native token symbol
    pub fn native_token(&self) -> &str {
        match self {
            BlockchainNetwork::Solana => "SOL",
            BlockchainNetwork::Ethereum => "ETH",
            BlockchainNetwork::BSC => "BNB",
            BlockchainNetwork::Polygon => "MATIC",
            BlockchainNetwork::Arbitrum => "ETH",
            BlockchainNetwork::Optimism => "ETH",
            BlockchainNetwork::Avalanche => "AVAX",
            BlockchainNetwork::Fantom => "FTM",
        }
    }
}

/// Cross-chain asset
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CrossChainAsset {
    pub network: BlockchainNetwork,
    pub token_mint: String, // Token address or mint
    pub amount: u64,
    pub decimals: u8,
}

/// HTLC (Hashed Timelock Contract) parameters
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HTLCParams {
    /// Unique swap ID
    pub swap_id: String,
    /// Hash lock secret (preimage)
    pub secret_hash: [u8; 32],
    /// Timeout in seconds
    pub timeout_sec: u64,
    /// Amount to lock
    pub amount: u64,
    /// Participant addresses
    pub initiator: String,
    pub participant: String,
    /// Token address
    pub token_address: String,
}

/// Cross-chain atomic swap request
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CrossChainSwapRequest {
    /// Unique swap ID
    pub swap_id: String,
    /// User's address on source chain
    pub source_chain: BlockchainNetwork,
    pub source_address: String,
    /// Asset to swap from
    pub from_asset: CrossChainAsset,
    /// Target chain and asset
    pub to_asset: CrossChainAsset,
    /// Hash lock for atomicity
    pub secret_hash: [u8; 32],
    /// Timeout for source chain (seconds)
    pub source_timeout_sec: u64,
    /// Timeout for destination chain (seconds)
    pub dest_timeout_sec: u64,
    /// Timestamp
    pub timestamp: i64,
}

/// Cross-chain atomic swap result
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CrossChainSwapResult {
    /// Swap ID
    pub swap_id: String,
    /// Success status
    pub success: bool,
    /// Source chain transaction signature
    pub source_tx_signature: Option<String>,
    /// Destination chain transaction signature
    pub dest_tx_signature: Option<String>,
    /// Secret (revealed after successful swap)
    pub secret: Option<String>,
    /// Error message (if failed)
    pub error: Option<String>,
    /// Execution time in milliseconds
    pub execution_time_ms: u64,
    /// Current status
    pub status: SwapStatus,
}

/// Swap status
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum SwapStatus {
    /// Swap initiated
    Initiated,
    /// Source chain locked
    SourceLocked,
    /// Destination chain locked
    DestLocked,
    /// Secret revealed
    SecretRevealed,
    /// Source chain claimed
    SourceClaimed,
    /// Destination chain claimed
    DestClaimed,
    /// Swap completed
    Completed,
    /// Swap failed
    Failed,
    /// Swap refunded (timeout)
    Refunded,
}

/// Cross-chain atomic swap manager
///
/// Manages atomic swaps across different blockchains using HTLC.
pub struct CrossChainManager {
    active_swaps: Arc<RwLock<HashMap<String, CrossChainSwapRequest>>>,
    swap_secrets: Arc<RwLock<HashMap<String, [u8; 32]>>>, // Stores revealed secrets
    rpc_endpoints: HashMap<BlockchainNetwork, String>,
}

impl CrossChainManager {
    /// Create a new cross-chain manager
    pub fn new() -> Result<Self, AggregatorError> {
        let mut rpc_endpoints = HashMap::new();

        // Default RPC endpoints (can be overridden via config)
        rpc_endpoints.insert(
            BlockchainNetwork::Solana,
            "https://api.devnet.solana.com".to_string(),
        );
        rpc_endpoints.insert(
            BlockchainNetwork::Ethereum,
            "https://eth-goerli.g.alchemy.com/v2/YOUR_KEY".to_string(),
        );
        rpc_endpoints.insert(
            BlockchainNetwork::BSC,
            "https://data-seed-prebsc-1-s1.binance.org:8545".to_string(),
        );
        rpc_endpoints.insert(
            BlockchainNetwork::Polygon,
            "https://rpc-mumbai.maticvigil.com".to_string(),
        );

        Ok(Self {
            active_swaps: Arc::new(RwLock::new(HashMap::new())),
            swap_secrets: Arc::new(RwLock::new(HashMap::new())),
            rpc_endpoints,
        })
    }

    /// Initiate cross-chain atomic swap
    ///
    /// Locks funds on source chain using HTLC
    pub async fn initiate_cross_chain_swap(
        &self,
        request: CrossChainSwapRequest,
    ) -> Result<CrossChainSwapResult, AggregatorError> {
        let start_time = std::time::Instant::now();

        // Validate request
        self.validate_swap_request(&request)?;

        // Generate random secret
        let secret = self.generate_secret();
        let secret_hash = self.hash_secret(&secret);

        // Store swap
        {
            let mut swaps = self.active_swaps.write().await;
            swaps.insert(request.swap_id.clone(), request.clone());
        }

        // Store secret hash
        {
            let mut secrets = self.swap_secrets.write().await;
            secrets.insert(request.swap_id.clone(), secret);
        }

        // Step 1: Lock funds on source chain
        let source_tx_sig = self
            .lock_funds_on_source_chain(&request, secret_hash)
            .await?;

        tracing::info!(
            "Cross-chain swap {} initiated on source chain",
            request.swap_id
        );

        // Update status
        {
            let mut swaps = self.active_swaps.write().await;
            if let Some(swap) = swaps.get_mut(&request.swap_id) {
                // Update in-memory swap status
            }
        }

        Ok(CrossChainSwapResult {
            swap_id: request.swap_id.clone(),
            success: true,
            source_tx_signature: Some(source_tx_sig),
            dest_tx_signature: None,
            secret: None, // Secret not revealed yet
            error: None,
            execution_time_ms: start_time.elapsed().as_millis() as u64,
            status: SwapStatus::SourceLocked,
        })
    }

    /// Participate in cross-chain swap (counterparty)
    ///
    /// Lock funds on destination chain after seeing source lock
    pub async fn participate_in_swap(
        &self,
        swap_id: &str,
        participant_address: &str,
    ) -> Result<CrossChainSwapResult, AggregatorError> {
        // Get swap details
        let swap = {
            let swaps = self.active_swaps.read().await;
            swaps
                .get(swap_id)
                .ok_or_else(|| AggregatorError::ChannelNotFound(swap_id.to_string()))?
                .clone()
        };

        // Verify source chain is locked
        // In production, this would query source chain for HTLC contract

        // Lock funds on destination chain
        let dest_tx_sig = self
            .lock_funds_on_dest_chain(&swap, swap.secret_hash)
            .await?;

        tracing::info!(
            "Cross-chain swap {} locked on destination chain",
            swap_id
        );

        Ok(CrossChainSwapResult {
            swap_id: swap_id.to_string(),
            success: true,
            source_tx_signature: None,
            dest_tx_signature: Some(dest_tx_sig),
            secret: None,
            error: None,
            execution_time_ms: 0,
            status: SwapStatus::DestLocked,
        })
    }

    /// Claim funds on destination chain (reveals secret)
    ///
    /// After destination lock, initiator claims funds by revealing secret
    pub async fn claim_dest_funds(
        &self,
        swap_id: &str,
    ) -> Result<CrossChainSwapResult, AggregatorError> {
        // Get secret
        let secret = {
            let secrets = self.swap_secrets.read().await;
            *secrets
                .get(swap_id)
                .ok_or_else(|| AggregatorError::ChannelNotFound(swap_id.to_string()))?
        };

        // Claim on destination chain (reveals secret)
        let claim_tx_sig = self
            .claim_on_dest_chain(swap_id, &secret)
            .await?;

        tracing::info!(
            "Cross-chain swap {} claimed on destination chain",
            swap_id
        );

        Ok(CrossChainSwapResult {
            swap_id: swap_id.to_string(),
            success: true,
            source_tx_signature: None,
            dest_tx_signature: Some(claim_tx_sig),
            secret: Some(hex::encode(secret)),
            error: None,
            execution_time_ms: 0,
            status: SwapStatus::SecretRevealed,
        })
    }

    /// Claim funds on source chain (using revealed secret)
    ///
    /// Participant claims on source chain after secret is revealed
    pub async fn claim_source_funds(
        &self,
        swap_id: &str,
        secret: &[u8; 32],
    ) -> Result<CrossChainSwapResult, AggregatorError> {
        // Verify secret hash matches
        let swap = {
            let swaps = self.active_swaps.read().await;
            swaps
                .get(swap_id)
                .ok_or_else(|| AggregatorError::ChannelNotFound(swap_id.to_string()))?
                .clone()
        };

        let expected_hash = self.hash_secret(secret);
        if expected_hash != swap.secret_hash {
            return Err(AggregatorError::ValidationError(
                crate::api::ValidationError::InvalidSignature(
                    "Secret hash mismatch".to_string(),
                ),
            ));
        }

        // Claim on source chain using secret
        let claim_tx_sig = self
            .claim_on_source_chain(swap_id, secret)
            .await?;

        tracing::info!(
            "Cross-chain swap {} claimed on source chain",
            swap_id
        );

        Ok(CrossChainSwapResult {
            swap_id: swap_id.to_string(),
            success: true,
            source_tx_signature: Some(claim_tx_sig),
            dest_tx_signature: None,
            secret: Some(hex::encode(secret)),
            error: None,
            execution_time_ms: 0,
            status: SwapStatus::Completed,
        })
    }

    /// Refund after timeout (if swap fails)
    pub async fn refund_swap(
        &self,
        swap_id: &str,
    ) -> Result<CrossChainSwapResult, AggregatorError> {
        // Get swap details
        let swap = {
            let swaps = self.active_swaps.read().await;
            swaps
                .get(swap_id)
                .ok_or_else(|| AggregatorError::ChannelNotFound(swap_id.to_string()))?
                .clone()
        };

        // Check if timeout has expired
        let now = chrono::Utc::now().timestamp();
        let timeout = swap.timestamp + swap.source_timeout_sec as i64;

        if now < timeout {
            return Err(AggregatorError::ChallengePeriodNotExpired {
                expires_at: timeout,
            });
        }

        // Refund on source chain
        let refund_tx_sig = self.refund_on_source_chain(swap_id).await?;

        tracing::info!("Cross-chain swap {} refunded", swap_id);

        // Clean up
        {
            let mut swaps = self.active_swaps.write().await;
            swaps.remove(swap_id);
        }

        Ok(CrossChainSwapResult {
            swap_id: swap_id.to_string(),
            success: true,
            source_tx_signature: Some(refund_tx_sig),
            dest_tx_signature: None,
            secret: None,
            error: None,
            execution_time_ms: 0,
            status: SwapStatus::Refunded,
        })
    }

    /// Validate swap request
    fn validate_swap_request(&self, request: &CrossChainSwapRequest) -> Result<(), AggregatorError> {
        // Check swap ID uniqueness
        // Check amounts are positive
        if request.from_asset.amount == 0 || request.to_asset.amount == 0 {
            return Err(AggregatorError::ValidationError(
                crate::api::ValidationError::InvalidAmount("Amount must be positive".to_string()),
            ));
        }

        // Check timeout is reasonable (min 1 hour, max 24 hours)
        if request.source_timeout_sec < 3600 || request.source_timeout_sec > 86400 {
            return Err(AggregatorError::ValidationError(
                crate::api::ValidationError::InvalidStateUpdate(
                    "Source timeout must be between 1h and 24h".to_string(),
                ),
            ));
        }

        if request.dest_timeout_sec < 3600 || request.dest_timeout_sec > 86400 {
            return Err(AggregatorError::ValidationError(
                crate::api::ValidationError::InvalidStateUpdate(
                    "Dest timeout must be between 1h and 24h".to_string(),
                ),
            ));
        }

        Ok(())
    }

    /// Generate random secret
    fn generate_secret(&self) -> [u8; 32] {
        use rand::Rng;
        let mut secret = [0u8; 32];
        let mut rng = rand::thread_rng();
        rng.fill(&mut secret);
        secret
    }

    /// Hash secret using SHA-256
    fn hash_secret(&self, secret: &[u8; 32]) -> [u8; 32] {
        use sha2::{Digest, Sha256};
        let mut hasher = Sha256::new();
        hasher.update(secret);
        let result = hasher.finalize();
        result.into()
    }

    /// Lock funds on source chain (HTLC)
    async fn lock_funds_on_source_chain(
        &self,
        request: &CrossChainSwapRequest,
        secret_hash: [u8; 32],
    ) -> Result<String, AggregatorError> {
        // In production, this would:
        // 1. Build HTLC transaction for source chain
        // 2. Lock user's funds with hash + timeout
        // 3. Submit transaction
        // 4. Return signature

        // For now, return mock signature
        let hash_str = hex::encode(secret_hash);
        Ok(format!("source_lock_tx_{}", &hash_str[..8]))
    }

    /// Lock funds on destination chain
    async fn lock_funds_on_dest_chain(
        &self,
        request: &CrossChainSwapRequest,
        secret_hash: [u8; 32],
    ) -> Result<String, AggregatorError> {
        // Similar to source lock, but on destination chain
        let hash_str = hex::encode(secret_hash);
        Ok(format!("dest_lock_tx_{}", &hash_str[..8]))
    }

    /// Claim on destination chain (reveals secret)
    async fn claim_on_dest_chain(
        &self,
        swap_id: &str,
        secret: &[u8; 32],
    ) -> Result<String, AggregatorError> {
        Ok(format!("dest_claim_tx_{}", swap_id))
    }

    /// Claim on source chain (using revealed secret)
    async fn claim_on_source_chain(
        &self,
        swap_id: &str,
        secret: &[u8; 32],
    ) -> Result<String, AggregatorError> {
        Ok(format!("source_claim_tx_{}", swap_id))
    }

    /// Refund on source chain after timeout
    async fn refund_on_source_chain(&self, swap_id: &str) -> Result<String, AggregatorError> {
        Ok(format!("source_refund_tx_{}", swap_id))
    }

    /// Get active swap
    pub async fn get_active_swap(&self, swap_id: &str) -> Option<CrossChainSwapRequest> {
        let swaps = self.active_swaps.read().await;
        swaps.get(swap_id).cloned()
    }

    /// Get all active swaps
    pub async fn get_all_active_swaps(&self) -> Vec<CrossChainSwapRequest> {
        let swaps = self.active_swaps.read().await;
        swaps.values().cloned().collect()
    }

    /// Get swap status
    pub async fn get_swap_status(&self, swap_id: &str) -> SwapStatus {
        // In production, query chain for HTLC status
        // For now, return placeholder
        SwapStatus::Initiated
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_secret_generation_and_hashing() {
        let manager = CrossChainManager::new().unwrap();

        let secret = manager.generate_secret();
        let hash = manager.hash_secret(&secret);

        assert_eq!(hash.len(), 32);

        // Verify hash is deterministic
        let hash2 = manager.hash_secret(&secret);
        assert_eq!(hash, hash2);
    }

    #[test]
    fn test_blockchain_network_properties() {
        assert_eq!(BlockchainNetwork::Solana.id(), "solana");
        assert_eq!(BlockchainNetwork::Solana.chain_id(), None);
        assert_eq!(BlockchainNetwork::Solana.native_token(), "SOL");

        assert_eq!(BlockchainNetwork::Ethereum.id(), "ethereum");
        assert_eq!(BlockchainNetwork::Ethereum.chain_id(), Some(1));
        assert_eq!(BlockchainNetwork::Ethereum.native_token(), "ETH");

        assert_eq!(BlockchainNetwork::BSC.chain_id(), Some(56));
        assert_eq!(BlockchainNetwork::BSC.native_token(), "BNB");
    }
}
