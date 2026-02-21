use crate::types::{AckMessage, NotificationData, NotificationMessage, SubscribeMessage};
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::{broadcast, RwLock};
use tracing::{debug, error, info, warn};
use uuid::Uuid;

/// Connected merchant client
#[derive(Debug, Clone)]
pub struct MerchantClient {
    /// Client ID
    pub id: Uuid,

    /// Merchant public key
    pub merchant: String,

    /// Connected timestamp
    pub connected_at: i64,

    /// Subscribed channels
    pub channels: Vec<String>,

    /// Remote address
    pub remote_addr: Option<String>,
}

impl MerchantClient {
    pub fn new(merchant: String, remote_addr: Option<String>) -> Self {
        Self {
            id: Uuid::new_v4(),
            merchant,
            connected_at: chrono::Utc::now().timestamp(),
            channels: Vec::new(),
            remote_addr,
        }
    }

    pub fn subscribe(&mut self, channel: String) {
        if !self.channels.contains(&channel) {
            self.channels.push(channel);
        }
    }

    pub fn unsubscribe(&mut self, channel: &str) {
        self.channels.retain(|c| c != channel);
    }

    pub fn is_subscribed(&self, channel: &str) -> bool {
        self.channels.iter().any(|c| c == channel)
    }
}

/// Notification broadcaster
pub struct NotificationBroadcaster {
    /// Connected clients (client_id -> MerchantClient)
    clients: Arc<RwLock<HashMap<Uuid, MerchantClient>>>,

    /// Merchant index (merchant_pubkey -> client_id)
    merchant_index: Arc<RwLock<HashMap<String, Uuid>>>,

    /// Broadcast channel for internal messaging
    broadcast_tx: broadcast::Sender<NotificationMessage>,

    /// Message queue for webhooks
    webhook_queue: Arc<broadcast::Sender<NotificationMessage>>,
}

impl NotificationBroadcaster {
    /// Create a new broadcaster
    pub fn new() -> Self {
        let (broadcast_tx, _) = broadcast::channel(1000);
        let (webhook_tx, _) = broadcast::channel(1000);

        Self {
            clients: Arc::new(RwLock::new(HashMap::new())),
            merchant_index: Arc::new(RwLock::new(HashMap::new())),
            broadcast_tx,
            webhook_queue: Arc::new(webhook_tx),
        }
    }

    /// Subscribe to notifications
    pub async fn subscribe(&self, merchant: String, channels: Vec<String>) -> Uuid {
        let client_id = Uuid::new_v4();
        let remote_addr = None; // Could extract from WebSocket upgrade

        let mut client = MerchantClient::new(merchant.clone(), remote_addr);
        for channel in &channels {
            client.subscribe(channel.clone());
        }

        // Store client
        {
            let mut clients = self.clients.write().await;
            clients.insert(client_id, client);
        }

        // Update merchant index
        {
            let mut index = self.merchant_index.write().await;
            index.insert(merchant.clone(), client_id);
        }

        info!("Merchant {} subscribed (ID: {})", merchant, client_id);

        client_id
    }

    /// Unsubscribe from notifications
    pub async fn unsubscribe(&self, client_id: Uuid) -> Result<(), BroadcasterError> {
        let merchant = {
            let clients = self.clients.read().await;
            clients.get(&client_id)
                .map(|c| c.merchant.clone())
                .ok_or(BroadcasterError::ClientNotFound(client_id))?
        };

        // Remove from merchant index
        {
            let mut index = self.merchant_index.write().await;
            index.remove(&merchant);
        }

        // Remove client
        {
            let mut clients = self.clients.write().await;
            clients.remove(&client_id);
        }

        info!("Merchant {} unsubscribed", merchant);
        Ok(())
    }

    /// Broadcast notification to all subscribed merchants
    pub async fn broadcast(&self, notification: NotificationMessage) -> Result<(), BroadcasterError> {
        debug!("Broadcasting notification type: {}", notification.notification_type.as_str());

        // Determine which merchants should receive this notification
        let target_merchants: Vec<String> = if let NotificationData::Payment(payment) = &notification.data {
            vec![payment.merchant.clone()]
        } else {
            // For other notifications, send to all subscribed
            self.get_all_merchants().await
        };

        // Send to WebSocket clients
        for merchant in &target_merchants {
            if let Some(client_id) = self.get_client_id(merchant).await {
                if let Err(e) = self.broadcast_tx.send(notification.clone()) {
                    error!("Failed to queue notification for {}: {}", merchant, e);
                }
            }
        }

        // Also queue for webhooks
        if let Err(e) = self.webhook_queue.send(notification.clone()) {
            error!("Failed to queue webhook: {}", e);
        }

        Ok(())
    }

    /// Get client ID for a merchant
    pub async fn get_client_id(&self, merchant: &str) -> Option<Uuid> {
        let index = self.merchant_index.read().await;
        index.get(merchant).copied()
    }

    /// Get all merchant public keys
    pub async fn get_all_merchants(&self) -> Vec<String> {
        let index = self.merchant_index.read().await;
        index.keys().cloned().collect()
    }

    /// Get number of connected merchants
    pub async fn connected_count(&self) -> usize {
        self.clients.read().await.len()
    }

    /// Get client info
    pub async fn get_client(&self, client_id: &Uuid) -> Option<MerchantClient> {
        let clients = self.clients.read().await;
        clients.get(client_id).cloned()
    }

    /// Remove disconnected client
    pub async fn remove_client(&self, client_id: Uuid) -> Option<MerchantClient> {
        let client = {
            let mut clients = self.clients.write().await;
            clients.remove(&client_id)
        };

        if let Some(ref client) = client {
            let mut index = self.merchant_index.write().await;
            index.remove(&client.merchant);
        }

        client
    }
}

/// Broadcaster errors
#[derive(Debug, thiserror::Error)]
pub enum BroadcasterError {
    #[error("Client not found: {0}")]
    ClientNotFound(Uuid),

    #[error("Send error: {0}")]
    SendError(String),

    #[error("Serialization error: {0}")]
    SerializationError(#[from] serde_json::Error),
}

impl Default for NotificationBroadcaster {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_subscribe_unsubscribe() {
        let broadcaster = NotificationBroadcaster::new();

        let client_id = broadcaster.subscribe(
            "merchant_1".to_string(),
            vec!["payments".to_string()],
        )
        .await;

        assert_eq!(broadcaster.connected_count().await, 1);

        let client = broadcaster.get_client(&client_id).await.unwrap();
        assert_eq!(client.merchant, "merchant_1");
        assert!(client.is_subscribed("payments"));

        broadcaster.unsubscribe(client_id).await.unwrap();
        assert_eq!(broadcaster.connected_count().await, 0);
    }

    #[test]
    fn test_notification_tts_formatting() {
        // Tests are in types.rs
    }
}
