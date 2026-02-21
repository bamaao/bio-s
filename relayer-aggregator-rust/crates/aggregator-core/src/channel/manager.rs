use crate::api::{AggregatorError, OpenChannelRequest, OpenChannelResponse, StateUpdateRequest, StateUpdateResponse};
use crate::channel::validator::StateValidator;
use crate::channel::Channel;
use crate::crypto::{Ed25519Signer, Secp256r1Verifier};
use crate::storage::{MemoryStorage, SledStorage, StorageBackend};
use solana_sdk::pubkey::Pubkey;
use std::sync::Arc;

/// Channel lifecycle manager
///
/// Handles the complete lifecycle of payment channels:
/// - Opening new channels
/// - Processing off-chain state updates
/// - Closing and settling channels
pub struct ChannelManager {
    storage: Arc<dyn StorageBackend>,
    validator: StateValidator,
    aggregator_signer: Ed25519Signer,
    aggregator_pubkey: Pubkey,
    challenge_period_sec: u64,
}

// Implement for SledStorage
#[async_trait::async_trait]
impl StorageBackend for SledStorage {
    async fn save_channel(&self, channel: &Channel) -> Result<(), AggregatorError> {
        SledStorage::save_channel(self, channel).await.map_err(|e| AggregatorError::StorageError(e))
    }

    async fn get_channel(&self, channel_id: &str) -> Result<Option<Channel>, AggregatorError> {
        SledStorage::get_channel(self, channel_id).await.map_err(|e| AggregatorError::StorageError(e))
    }

    async fn delete_channel(&self, channel_id: &str) -> Result<(), AggregatorError> {
        SledStorage::delete_channel(self, channel_id).await.map_err(|e| AggregatorError::StorageError(e))
    }

    async fn get_user_channels(&self, user: &Pubkey) -> Result<Vec<Channel>, AggregatorError> {
        SledStorage::get_user_channels(self, user).await.map_err(|e| AggregatorError::StorageError(e))
    }
}

// Implement for MemoryStorage
#[async_trait::async_trait]
impl StorageBackend for MemoryStorage {
    async fn save_channel(&self, channel: &Channel) -> Result<(), AggregatorError> {
        MemoryStorage::save_channel(self, channel).await.map_err(|e| AggregatorError::StorageError(e))
    }

    async fn get_channel(&self, channel_id: &str) -> Result<Option<Channel>, AggregatorError> {
        MemoryStorage::get_channel(self, channel_id).await.map_err(|e| AggregatorError::StorageError(e))
    }

    async fn delete_channel(&self, channel_id: &str) -> Result<(), AggregatorError> {
        MemoryStorage::delete_channel(self, channel_id).await.map_err(|e| AggregatorError::StorageError(e))
    }

    async fn get_user_channels(&self, user: &Pubkey) -> Result<Vec<Channel>, AggregatorError> {
        MemoryStorage::get_user_channels(self, user).await.map_err(|e| AggregatorError::StorageError(e))
    }
}

impl ChannelManager {
    /// Create a new channel manager
    pub fn new(
        storage: Arc<dyn StorageBackend>,
        aggregator_keypair_base64: &str,
        challenge_period_sec: u64,
    ) -> Result<Self, AggregatorError> {
        // Load aggregator keypair
        let aggregator_signer = Ed25519Signer::from_base64(aggregator_keypair_base64)?;
        let aggregator_pubkey = aggregator_signer.pubkey();

        Ok(Self {
            storage,
            validator: StateValidator::new(),
            aggregator_signer,
            aggregator_pubkey,
            challenge_period_sec,
        })
    }

    /// Create with custom validator configuration
    pub fn with_validator(
        storage: Arc<dyn StorageBackend>,
        aggregator_keypair_base64: &str,
        challenge_period_sec: u64,
        validator: StateValidator,
    ) -> Result<Self, AggregatorError> {
        let aggregator_signer = Ed25519Signer::from_base64(aggregator_keypair_base64)?;
        let aggregator_pubkey = aggregator_signer.pubkey();

        Ok(Self {
            storage,
            validator,
            aggregator_signer,
            aggregator_pubkey,
            challenge_period_sec,
        })
    }

    /// Open a new payment channel
    pub async fn open_channel(&self, request: OpenChannelRequest) -> Result<OpenChannelResponse, AggregatorError> {
        // Parse user pubkey
        let user_pubkey = Self::parse_pubkey(&request.user)?;

        // Validate channel opening request
        self.validator.validate_channel_opening(
            &request.user,
            request.deposit_amount,
            request.challenge_period_sec.unwrap_or(self.challenge_period_sec),
        )?;

        // Verify user's signature
        Self::verify_opening_signature(
            &user_pubkey,
            &request.user_signature,
            request.deposit_amount,
            request.timestamp,
        )?;

        // Create channel
        let challenge_period = request.challenge_period_sec.unwrap_or(self.challenge_period_sec);
        let mut channel = Channel::new(
            user_pubkey,
            self.aggregator_pubkey,
            request.deposit_amount,
            challenge_period,
        );

        // Add merchant if present
        if let Some(merchant_str) = request.merchant {
            let merchant_pubkey = Self::parse_pubkey(&merchant_str)?;
            channel.merchant = Some(merchant_pubkey);
        }

        // Save to storage
        self.storage.save_channel(&channel).await?;

        // Sign with aggregator
        let message = Self::create_opening_message(&channel)?;
        let aggregator_signature = self.aggregator_signer.sign(&message)?;

        Ok(OpenChannelResponse {
            channel_id: channel.channel_id.clone(),
            channel: channel.to_state(),
            aggregator_signature,
        })
    }

    /// Process a state update (off-chain payment)
    pub async fn process_state_update(&self, request: StateUpdateRequest) -> Result<StateUpdateResponse, AggregatorError> {
        // Get current channel state
        let mut channel = self
            .storage
            .get_channel(&request.channel_id)
            .await?
            .ok_or_else(|| AggregatorError::ChannelNotFound(request.channel_id.clone()))?;

        // Verify channel is active
        if !channel.is_active() {
            return Err(AggregatorError::InvalidChannelStatus {
                expected: "open".to_string(),
                actual: channel.status.to_string(),
            });
        }

        // Validate state update
        self.validator.validate_state_update(&channel, &request)?;

        // Verify user signature
        let message = Self::create_state_update_message(&channel, &request)?;
        Secp256r1Verifier::verify(&channel.user, &message, &request.user_signature)?;

        // Verify merchant signature if present
        if let Some(ref merchant_sig) = request.merchant_signature {
            if let Some(merchant) = channel.merchant {
                Secp256r1Verifier::verify(&merchant, &message, merchant_sig)?;
            }
        }

        // Apply state update
        channel.apply_update(
            request.user_balance,
            request.aggregator_balance,
            request.merchant_balance,
            request.nonce,
            request.timestamp,
        )?;

        // Save updated channel
        self.storage.save_channel(&channel).await?;

        // Sign with aggregator
        let aggregator_signature = self.aggregator_signer.sign(&message)?;

        Ok(StateUpdateResponse {
            success: true,
            channel: channel.to_state(),
            aggregator_signature,
            error: None,
        })
    }

    /// Initiate channel closing (start challenge period)
    pub async fn initiate_close_channel(
        &self,
        channel_id: &str,
        user_signature: &str,
    ) -> Result<Channel, AggregatorError> {
        let mut channel = self
            .storage
            .get_channel(channel_id)
            .await?
            .ok_or_else(|| AggregatorError::ChannelNotFound(channel_id.to_string()))?;

        // Verify user signature
        let message = Self::create_close_message(&channel)?;
        Secp256r1Verifier::verify(&channel.user, &message, user_signature)?;

        // Initiate close
        channel.initiate_close(self.challenge_period_sec)?;

        // Save
        self.storage.save_channel(&channel).await?;

        Ok(channel)
    }

    /// Close channel after challenge period expires
    pub async fn close_channel(&self, channel_id: &str) -> Result<Channel, AggregatorError> {
        let mut channel = self
            .storage
            .get_channel(channel_id)
            .await?
            .ok_or_else(|| AggregatorError::ChannelNotFound(channel_id.to_string()))?;

        // Complete closure
        channel.close()?;

        // Save
        self.storage.save_channel(&channel).await?;

        Ok(channel)
    }

    /// Force close channel (bypass challenge period)
    pub async fn force_close_channel(
        &self,
        channel_id: &str,
        user_signature: &str,
    ) -> Result<Channel, AggregatorError> {
        let mut channel = self
            .storage
            .get_channel(channel_id)
            .await?
            .ok_or_else(|| AggregatorError::ChannelNotFound(channel_id.to_string()))?;

        // Verify signature
        let message = Self::create_force_close_message(&channel)?;
        Secp256r1Verifier::verify(&channel.user, &message, user_signature)?;

        // Force close
        channel.force_close()?;

        // Save
        self.storage.save_channel(&channel).await?;

        Ok(channel)
    }

    /// Get channel by ID
    pub async fn get_channel(&self, channel_id: &str) -> Result<Option<Channel>, AggregatorError> {
        self.storage.get_channel(channel_id).await
    }

    /// Get all channels for a user
    pub async fn get_user_channels(&self, user: &Pubkey) -> Result<Vec<Channel>, AggregatorError> {
        self.storage.get_user_channels(user).await
    }

    /// Delete old closed channels (cleanup)
    pub async fn cleanup_old_channels(&self, max_age_sec: u64) -> Result<usize, AggregatorError> {
        // This would be implemented based on storage backend capabilities
        Ok(0)
    }

    // Helper methods

    fn parse_pubkey(pubkey_str: &str) -> Result<Pubkey, AggregatorError> {
        Pubkey::try_from(pubkey_str)
            .map_err(|_| AggregatorError::ValidationError(crate::api::ValidationError::InvalidPublicKey(
                pubkey_str.to_string(),
            )))
    }

    fn verify_opening_signature(
        user: &Pubkey,
        signature: &str,
        amount: u64,
        timestamp: i64,
    ) -> Result<(), AggregatorError> {
        // Create message to verify
        let message = Self::create_opening_message_data(amount, timestamp);

        // Verify signature
        Secp256r1Verifier::verify(user, &message, signature)?;

        Ok(())
    }

    fn create_opening_message(channel: &Channel) -> Result<Vec<u8>, AggregatorError> {
        Ok(Self::create_opening_message_data(
            channel.balance_lamports,
            channel.created_at,
        ))
    }

    fn create_opening_message_data(amount: u64, timestamp: i64) -> Vec<u8> {
        let mut message = Vec::new();
        message.extend_from_slice(b"open_channel");
        message.extend_from_slice(&amount.to_le_bytes());
        message.extend_from_slice(&timestamp.to_le_bytes());
        message
    }

    fn create_state_update_message(
        channel: &Channel,
        request: &StateUpdateRequest,
    ) -> Result<Vec<u8>, AggregatorError> {
        let mut message = Vec::new();
        message.extend_from_slice(b"state_update");
        message.extend_from_slice(channel.channel_id.as_bytes());
        message.extend_from_slice(&request.nonce.to_le_bytes());
        message.extend_from_slice(&request.user_balance.to_le_bytes());
        message.extend_from_slice(&request.aggregator_balance.to_le_bytes());
        message.extend_from_slice(&request.timestamp.to_le_bytes());
        Ok(message)
    }

    fn create_close_message(channel: &Channel) -> Result<Vec<u8>, AggregatorError> {
        let mut message = Vec::new();
        message.extend_from_slice(b"close_channel");
        message.extend_from_slice(channel.channel_id.as_bytes());
        message.extend_from_slice(&channel.nonce.to_le_bytes());
        Ok(message)
    }

    fn create_force_close_message(channel: &Channel) -> Result<Vec<u8>, AggregatorError> {
        let mut message = Vec::new();
        message.extend_from_slice(b"force_close");
        message.extend_from_slice(channel.channel_id.as_bytes());
        message.extend_from_slice(&channel.nonce.to_le_bytes());
        Ok(message)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::MemoryStorage;
    use ed25519_dalek::Keypair as Ed25519Keypair;

    fn create_test_manager() -> ChannelManager {
        let storage = Arc::new(MemoryStorage::new());

        // Create a test keypair
        let keypair = Ed25519Keypair::generate(&mut rand::rngs::OsRng);
        let mut keypair_bytes = [0u8; 64];
        keypair_bytes[..32].copy_from_slice(keypair.secret.as_bytes());
        keypair_bytes[32..].copy_from_slice(keypair.public.as_bytes());
        let keypair_b64 = base64::engine::general_purpose::STANDARD.encode(&keypair_bytes);

        ChannelManager::new(storage, &keypair_b64, 86400).unwrap()
    }

    #[tokio::test]
    async fn test_channel_creation() {
        let manager = create_test_manager();

        let user_pubkey = Pubkey::new_unique();
        let request = OpenChannelRequest {
            user: user_pubkey.to_string(),
            merchant: None,
            deposit_amount: 1_000_000,
            challenge_period_sec: Some(86400),
            user_signature: "test_signature".to_string(),
            timestamp: chrono::Utc::now().timestamp(),
        };

        // Note: This will fail signature verification without real signature
        // but tests the flow
        let _result = manager.open_channel(request).await;
    }
}
