use crate::api::StorageError;
use crate::channel::Channel;
use solana_sdk::pubkey::Pubkey;
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::RwLock;

/// In-memory storage implementation
///
/// This is used as a fallback when persistent storage is unavailable,
/// or for testing purposes. Data is lost when the process exits.
pub struct MemoryStorage {
    channels: Arc<RwLock<HashMap<String, Channel>>>,
    user_channels: Arc<RwLock<HashMap<String, Vec<String>>>>,
}

impl MemoryStorage {
    /// Create a new in-memory storage
    pub fn new() -> Self {
        Self {
            channels: Arc::new(RwLock::new(HashMap::new())),
            user_channels: Arc::new(RwLock::new(HashMap::new())),
        }
    }

    /// Save a channel to memory
    pub async fn save_channel(&self, channel: &Channel) -> Result<(), StorageError> {
        let channel_id = channel.channel_id.clone();
        let user = channel.user.to_string();
        let merchant = channel.merchant.map(|m| m.to_string());

        // Save main channel data
        self.channels
            .write()
            .await
            .insert(channel_id.clone(), channel.clone());

        // Update user index
        let mut user_channels = self.user_channels.write().await;
        user_channels
            .entry(user)
            .or_insert_with(Vec::new)
            .push(channel_id.clone());

        Ok(())
    }

    /// Get a channel by ID
    pub async fn get_channel(&self, channel_id: &str) -> Result<Option<Channel>, StorageError> {
        Ok(self.channels.read().await.get(channel_id).cloned())
    }

    /// Get all channels for a user
    pub async fn get_user_channels(&self, user: &Pubkey) -> Result<Vec<Channel>, StorageError> {
        let user_key = user.to_string();
        let mut channels = Vec::new();

        if let Some(channel_ids) = self.user_channels.read().await.get(&user_key) {
            let channels_lock = self.channels.read().await;
            for channel_id in channel_ids {
                if let Some(channel) = channels_lock.get(channel_id) {
                    channels.push(channel.clone());
                }
            }
        }

        Ok(channels)
    }

    /// Get all channels for a merchant
    pub async fn get_merchant_channels(&self, merchant: &Pubkey) -> Result<Vec<Channel>, StorageError> {
        // Scan all channels and filter by merchant
        let channels = self.channels.read().await;
        let result: Vec<Channel> = channels
            .values()
            .filter(|c| c.merchant == Some(*merchant))
            .cloned()
            .collect();

        Ok(result)
    }

    /// Get all channels
    pub async fn get_all_channels(&self) -> Result<Vec<Channel>, StorageError> {
        Ok(self.channels.read().await.values().cloned().collect())
    }

    /// Delete a channel
    pub async fn delete_channel(&self, channel_id: &str) -> Result<(), StorageError> {
        let user = {
            let channels = self.channels.read().await;
            channels.get(channel_id).map(|c| c.user)
        };

        if let Some(user) = user {
            let user_key = user.to_string();

            // Remove from user index
            let mut user_channels = self.user_channels.write().await;
            if let Some(channel_ids) = user_channels.get_mut(&user_key) {
                channel_ids.retain(|id| id != channel_id);
                if channel_ids.is_empty() {
                    user_channels.remove(&user_key);
                }
            }

            // Remove main channel record
            self.channels.write().await.remove(channel_id);
        }

        Ok(())
    }

    /// Update channel nonce atomically
    pub async fn update_channel_nonce(
        &self,
        channel_id: &str,
        new_nonce: u64,
    ) -> Result<(), StorageError> {
        let mut channels = self.channels.write().await;

        if let Some(channel) = channels.get_mut(channel_id) {
            channel.nonce = new_nonce;
            channel.last_updated = chrono::Utc::now().timestamp();
            Ok(())
        } else {
            Err(StorageError::KeyNotFound(channel_id.to_string()))
        }
    }

    /// Get channel count
    pub async fn count_channels(&self) -> Result<usize, StorageError> {
        Ok(self.channels.read().await.len())
    }

    /// Clear all data (useful for testing)
    pub async fn clear(&self) -> Result<(), StorageError> {
        self.channels.write().await.clear();
        self.user_channels.write().await.clear();
        Ok(())
    }
}

impl Default for MemoryStorage {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_memory_storage() {
        let storage = MemoryStorage::new();

        let user = Pubkey::new_unique();
        let aggregator = Pubkey::new_unique();
        let channel = Channel::new(user, aggregator, 1_000_000, 86400);

        // Save
        storage.save_channel(&channel).await.unwrap();

        // Get
        let retrieved = storage.get_channel(&channel.channel_id).await.unwrap();
        assert!(retrieved.is_some());
        assert_eq!(retrieved.unwrap().channel_id, channel.channel_id);

        // Count
        assert_eq!(storage.count_channels().await.unwrap(), 1);

        // Delete
        storage.delete_channel(&channel.channel_id).await.unwrap();
        assert_eq!(storage.count_channels().await.unwrap(), 0);
    }

    #[tokio::test]
    async fn test_get_user_channels() {
        let storage = MemoryStorage::new();

        let user = Pubkey::new_unique();
        let aggregator = Pubkey::new_unique();

        storage
            .save_channel(&Channel::new(user, aggregator, 1_000_000, 86400))
            .await
            .unwrap();
        storage
            .save_channel(&Channel::new(user, aggregator, 2_000_000, 86400))
            .await
            .unwrap();

        let channels = storage.get_user_channels(&user).await.unwrap();
        assert_eq!(channels.len(), 2);
    }

    #[tokio::test]
    async fn test_clear() {
        let storage = MemoryStorage::new();

        let user = Pubkey::new_unique();
        let aggregator = Pubkey::new_unique();

        storage
            .save_channel(&Channel::new(user, aggregator, 1_000_000, 86400))
            .await
            .unwrap();

        storage.clear().await.unwrap();
        assert_eq!(storage.count_channels().await.unwrap(), 0);
    }
}
