pub mod memory;
pub mod sled_db;

use crate::api::AggregatorError;
use crate::channel::Channel;
use async_trait::async_trait;
use solana_sdk::pubkey::Pubkey;

/// Storage backend trait for dependency injection
#[async_trait]
pub trait StorageBackend: Send + Sync {
    async fn save_channel(&self, channel: &Channel) -> Result<(), AggregatorError>;
    async fn get_channel(&self, channel_id: &str) -> Result<Option<Channel>, AggregatorError>;
    async fn delete_channel(&self, channel_id: &str) -> Result<(), AggregatorError>;
    async fn get_user_channels(&self, user: &Pubkey) -> Result<Vec<Channel>, AggregatorError>;
}

// Re-export storage implementations
pub use memory::MemoryStorage;
pub use sled_db::SledStorage;
