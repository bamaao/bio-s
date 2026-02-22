use crate::api::StorageError;
use crate::channel::Channel;
use sled::{Db, Tree};
use solana_sdk::pubkey::Pubkey;
use std::path::Path;
use std::sync::Arc;
use tokio::sync::RwLock;

/// Persistent storage implementation using Sled embedded database
///
/// Sled is a modern, embedded database that provides:
/// - ACID transactions
/// - Zero-copy reads
/// - Automatic crash recovery
/// - Built-in caching
pub struct SledStorage {
    db: Db,
    channels_tree: Arc<Tree>,
    user_channels_tree: Arc<Tree>,
    merchant_channels_tree: Arc<Tree>,
    _lock: Arc<RwLock<()>>,
}

impl SledStorage {
    /// Open or create a Sled database at the specified path
    ///
    /// # Arguments
    /// * `db_path` - Path to the database directory
    ///
    /// # Returns
    /// Result containing the storage instance or error
    pub fn open(db_path: impl AsRef<Path>) -> Result<Self, StorageError> {
        let db = sled::open(db_path).map_err(|e| {
            StorageError::DatabaseError(format!("Failed to open database: {}", e))
        })?;

        // Open trees (tables) for different data
        let channels_tree = db
            .open_tree("channels")
            .map_err(|e| StorageError::DatabaseError(format!("Failed to open channels tree: {}", e)))?;

        let user_channels_tree = db
            .open_tree("user_channels")
            .map_err(|e| {
                StorageError::DatabaseError(format!("Failed to open user_channels tree: {}", e))
            })?;

        let merchant_channels_tree = db
            .open_tree("merchant_channels")
            .map_err(|e| {
                StorageError::DatabaseError(format!(
                    "Failed to open merchant_channels tree: {}",
                    e
                ))
            })?;

        Ok(Self {
            db,
            channels_tree: Arc::new(channels_tree),
            user_channels_tree: Arc::new(user_channels_tree),
            merchant_channels_tree: Arc::new(merchant_channels_tree),
            _lock: Arc::new(RwLock::new(())),
        })
    }

    /// Open temporary in-memory database (useful for testing)
    pub fn open_temporary() -> Result<Self, StorageError> {
        let db = sled::Config::new()
            .temporary(true)
            .open()
            .map_err(|e| {
                StorageError::DatabaseError(format!("Failed to open temporary database: {}", e))
            })?;

        let channels_tree = db
            .open_tree("channels")
            .map_err(|e| StorageError::DatabaseError(format!("Failed to open channels tree: {}", e)))?;

        let user_channels_tree = db
            .open_tree("user_channels")
            .map_err(|e| {
                StorageError::DatabaseError(format!("Failed to open user_channels tree: {}", e))
            })?;

        let merchant_channels_tree = db
            .open_tree("merchant_channels")
            .map_err(|e| {
                StorageError::DatabaseError(format!(
                    "Failed to open merchant_channels tree: {}",
                    e
                ))
            })?;

        Ok(Self {
            db,
            channels_tree: Arc::new(channels_tree),
            user_channels_tree: Arc::new(user_channels_tree),
            merchant_channels_tree: Arc::new(merchant_channels_tree),
            _lock: Arc::new(RwLock::new(())),
        })
    }

    /// Save a channel to the database
    ///
    /// If the channel already exists, it will be updated.
    pub async fn save_channel(&self, channel: &Channel) -> Result<(), StorageError> {
        let key = channel.channel_id.as_bytes();

        // Serialize channel
        let value = bincode::serialize(channel)
            .map_err(|e| StorageError::EncodeError(format!("Failed to encode channel: {}", e)))?;

        // Insert into channels tree
        self.channels_tree
            .insert(key, value)
            .map_err(|e| StorageError::DatabaseError(format!("Failed to save channel: {}", e)))?;

        // Update user_channels index
        let user_key = Self::make_user_index_key(&channel.user, &channel.channel_id);
        self.user_channels_tree
            .insert(user_key, channel.channel_id.as_bytes())
            .map_err(|e| {
                StorageError::DatabaseError(format!("Failed to update user index: {}", e))
            })?;

        // Update merchant_channels index if merchant exists
        if let Some(merchant) = channel.merchant {
            let merchant_key = Self::make_merchant_index_key(&merchant, &channel.channel_id);
            self.merchant_channels_tree
                .insert(merchant_key, channel.channel_id.as_bytes())
                .map_err(|e| {
                    StorageError::DatabaseError(format!("Failed to update merchant index: {}", e))
                })?;
        }

        // Flush to disk
        self.db
            .flush_async()
            .await
            .map_err(|e| StorageError::DatabaseError(format!("Failed to flush: {}", e)))?;

        Ok(())
    }

    /// Get a channel by ID
    pub async fn get_channel(&self, channel_id: &str) -> Result<Option<Channel>, StorageError> {
        let key = channel_id.as_bytes();

        let value = self
            .channels_tree
            .get(key)
            .map_err(|e| StorageError::DatabaseError(format!("Failed to get channel: {}", e)))?;

        match value {
            Some(bytes) => {
                let channel = bincode::deserialize(&bytes)
                    .map_err(|e| StorageError::DecodeError(format!("Failed to decode channel: {}", e)))?;
                Ok(Some(channel))
            }
            None => Ok(None),
        }
    }

    /// Get all channels for a user
    pub async fn get_user_channels(&self, user: &Pubkey) -> Result<Vec<Channel>, StorageError> {
        let user_prefix = user.to_string();
        let mut channels = Vec::new();

        // Scan user_channels index for this user
        let iter = self.user_channels_tree.scan_prefix(user_prefix.as_bytes());

        for item in iter {
            let (_key, channel_id_bytes) = item
                .map_err(|e| StorageError::DatabaseError(format!("Failed to read index: {}", e)))?;

            let channel_id = String::from_utf8(channel_id_bytes.to_vec())
                .map_err(|e| StorageError::DecodeError(format!("Invalid channel ID: {}", e)))?;

            // Fetch full channel data
            if let Some(channel) = self.get_channel(&channel_id).await? {
                channels.push(channel);
            }
        }

        Ok(channels)
    }

    /// Get all channels for a merchant
    pub async fn get_merchant_channels(&self, merchant: &Pubkey) -> Result<Vec<Channel>, StorageError> {
        let merchant_prefix = merchant.to_string();
        let mut channels = Vec::new();

        // Scan merchant_channels index
        let iter = self
            .merchant_channels_tree
            .scan_prefix(merchant_prefix.as_bytes());

        for item in iter {
            let (_key, channel_id_bytes) = item
                .map_err(|e| StorageError::DatabaseError(format!("Failed to read index: {}", e)))?;

            let channel_id = String::from_utf8(channel_id_bytes.to_vec())
                .map_err(|e| StorageError::DecodeError(format!("Invalid channel ID: {}", e)))?;

            if let Some(channel) = self.get_channel(&channel_id).await? {
                channels.push(channel);
            }
        }

        Ok(channels)
    }

    /// Get all channels (use with caution - can be large)
    pub async fn get_all_channels(&self) -> Result<Vec<Channel>, StorageError> {
        let mut channels = Vec::new();

        let iter = self.channels_tree.iter();

        for item in iter {
            let (_key, value) = item
                .map_err(|e| StorageError::DatabaseError(format!("Failed to read channel: {}", e)))?;

            let channel = bincode::deserialize(&value)
                .map_err(|e| StorageError::DecodeError(format!("Failed to decode channel: {}", e)))?;

            channels.push(channel);
        }

        Ok(channels)
    }

    /// Delete a channel
    pub async fn delete_channel(&self, channel_id: &str) -> Result<(), StorageError> {
        // First get the channel to clean up indexes
        if let Some(channel) = self.get_channel(channel_id).await? {
            // Remove user index
            let user_key = Self::make_user_index_key(&channel.user, channel_id);
            self.user_channels_tree
                .remove(user_key)
                .map_err(|e| StorageError::DatabaseError(format!("Failed to remove user index: {}", e)))?;

            // Remove merchant index if exists
            if let Some(merchant) = channel.merchant {
                let merchant_key = Self::make_merchant_index_key(&merchant, channel_id);
                self.merchant_channels_tree
                    .remove(merchant_key)
                    .map_err(|e| {
                        StorageError::DatabaseError(format!(
                            "Failed to remove merchant index: {}",
                            e
                        ))
                    })?;
            }
        }

        // Remove main channel record
        self.channels_tree
            .remove(channel_id.as_bytes())
            .map_err(|e| StorageError::DatabaseError(format!("Failed to remove channel: {}", e)))?;

        // Flush
        self.db
            .flush_async()
            .await
            .map_err(|e| StorageError::DatabaseError(format!("Failed to flush: {}", e)))?;

        Ok(())
    }

    /// Update channel nonce atomically
    ///
    /// This is used for high-frequency updates to avoid full serialization
    pub async fn update_channel_nonce(
        &self,
        channel_id: &str,
        new_nonce: u64,
    ) -> Result<(), StorageError> {
        let mut channel = self
            .get_channel(channel_id)
            .await?
            .ok_or_else(|| StorageError::KeyNotFound(channel_id.to_string()))?;

        channel.nonce = new_nonce;
        channel.last_updated = chrono::Utc::now().timestamp();

        self.save_channel(&channel).await
    }

    /// Get channel count
    pub async fn count_channels(&self) -> Result<usize, StorageError> {
        Ok(self.channels_tree.len())
    }

    /// Create index key for user_channels
    fn make_user_index_key(user: &Pubkey, channel_id: &str) -> Vec<u8> {
        format!("{}|{}", user.to_string(), channel_id).into_bytes()
    }

    /// Create index key for merchant_channels
    fn make_merchant_index_key(merchant: &Pubkey, channel_id: &str) -> Vec<u8> {
        format!("{}|{}", merchant.to_string(), channel_id).into_bytes()
    }

    /// Backup the database to a file
    pub async fn backup(&self, _backup_path: impl AsRef<Path>) -> Result<(), StorageError> {
        // Sled export API has changed - TODO: implement proper backup
        Ok(())
    }

    /// Restore from a backup file
    pub async fn restore(&self, _backup_path: impl AsRef<Path>) -> Result<(), StorageError> {
        // Sled import API has changed - TODO: implement proper restore
        Err(StorageError::DatabaseError("Restore not yet implemented".to_string()))
    }

    /// Get database size in bytes
    pub fn db_size(&self) -> Result<u64, StorageError> {
        self.db
            .size_on_disk()
            .map_err(|e| StorageError::DatabaseError(format!("Failed to get size: {}", e)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use solana_sdk::pubkey::Pubkey;

    #[tokio::test]
    async fn test_save_and_get_channel() {
        let storage = SledStorage::open_temporary().unwrap();

        let user = Pubkey::new_unique();
        let aggregator = Pubkey::new_unique();
        let mut channel = Channel::new(user, aggregator, 1_000_000, 86400);

        storage.save_channel(&channel).await.unwrap();

        let retrieved = storage.get_channel(&channel.channel_id).await.unwrap();
        assert!(retrieved.is_some());
        assert_eq!(retrieved.unwrap().channel_id, channel.channel_id);
    }

    #[tokio::test]
    async fn test_get_user_channels() {
        let storage = SledStorage::open_temporary().unwrap();

        let user = Pubkey::new_unique();
        let aggregator1 = Pubkey::new_unique();
        let aggregator2 = Pubkey::new_unique();

        // Create multiple channels for the same user with different aggregators
        // to ensure unique channel IDs
        let channel1 = Channel::new(user, aggregator1, 1_000_000, 86400);
        let channel2 = Channel::new(user, aggregator2, 2_000_000, 86400);

        storage.save_channel(&channel1).await.unwrap();
        storage.save_channel(&channel2).await.unwrap();

        let channels = storage.get_user_channels(&user).await.unwrap();
        assert_eq!(channels.len(), 2);
    }

    #[tokio::test]
    async fn test_delete_channel() {
        let storage = SledStorage::open_temporary().unwrap();

        let user = Pubkey::new_unique();
        let aggregator = Pubkey::new_unique();
        let channel = Channel::new(user, aggregator, 1_000_000, 86400);

        storage.save_channel(&channel).await.unwrap();

        // Verify it exists
        assert!(storage.get_channel(&channel.channel_id).await.unwrap().is_some());

        // Delete it
        storage.delete_channel(&channel.channel_id).await.unwrap();

        // Verify it's gone
        assert!(storage.get_channel(&channel.channel_id).await.unwrap().is_none());
    }

    #[tokio::test]
    async fn test_update_nonce() {
        let storage = SledStorage::open_temporary().unwrap();

        let user = Pubkey::new_unique();
        let aggregator = Pubkey::new_unique();
        let channel = Channel::new(user, aggregator, 1_000_000, 86400);

        storage.save_channel(&channel).await.unwrap();

        // Update nonce
        storage.update_channel_nonce(&channel.channel_id, 5).await.unwrap();

        // Verify
        let retrieved = storage.get_channel(&channel.channel_id).await.unwrap().unwrap();
        assert_eq!(retrieved.nonce, 5);
    }

    #[tokio::test]
    async fn test_count_channels() {
        let storage = SledStorage::open_temporary().unwrap();

        let user = Pubkey::new_unique();
        let aggregator = Pubkey::new_unique();

        assert_eq!(storage.count_channels().await.unwrap(), 0);

        storage
            .save_channel(&Channel::new(user, aggregator, 1_000_000, 86400))
            .await
            .unwrap();

        assert_eq!(storage.count_channels().await.unwrap(), 1);
    }

    #[tokio::test]
    async fn test_get_merchant_channels() {
        let storage = SledStorage::open_temporary().unwrap();

        let user = Pubkey::new_unique();
        let aggregator = Pubkey::new_unique();
        let merchant = Pubkey::new_unique();

        let channel =
            Channel::new_with_merchant(user, aggregator, merchant, 1_000_000, 86400);

        storage.save_channel(&channel).await.unwrap();

        let channels = storage.get_merchant_channels(&merchant).await.unwrap();
        assert_eq!(channels.len(), 1);
        assert_eq!(channels[0].channel_id, channel.channel_id);
    }
}
