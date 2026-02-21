use serde::{Deserialize, Serialize};
use solana_sdk::signature::Signature;
use std::collections::HashMap;

/// Notification types
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum NotificationType {
    PaymentSuccess,
    ChannelOpened,
    ChannelClosed,
    PaymentFailed,
}

impl NotificationType {
    pub fn as_str(&self) -> &'static str {
        match self {
            NotificationType::PaymentSuccess => "payment_success",
            NotificationType::ChannelOpened => "channel_opened",
            NotificationType::ChannelClosed => "channel_closed",
            NotificationType::PaymentFailed => "payment_failed",
        }
    }
}

/// Payment notification
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaymentNotification {
    /// Transaction signature
    pub transaction_signature: String,

    /// Payment amount in lamports
    pub amount: u64,

    /// Merchant public key
    pub merchant: String,

    /// Reference account (for tracking)
    pub reference: String,

    /// User public key
    pub user: String,

    /// Transaction timestamp
    pub timestamp: i64,

    /// Slot number
    pub slot: u64,

    /// Confirmation status
    pub confirmation_status: String,
}

impl PaymentNotification {
    /// Create a new payment notification
    pub fn new(
        signature: Signature,
        amount: u64,
        merchant: String,
        reference: String,
        user: String,
        slot: u64,
    ) -> Self {
        Self {
            transaction_signature: signature.to_string(),
            amount,
            merchant,
            reference,
            user,
            timestamp: chrono::Utc::now().timestamp(),
            slot,
            confirmation_status: "confirmed".to_string(),
        }
    }

    /// Convert to API message format
    pub fn to_message(&self) -> NotificationMessage {
        NotificationMessage {
            id: uuid::Uuid::new_v4(),
            notification_type: NotificationType::PaymentSuccess,
            data: NotificationData::Payment(self.clone()),
            timestamp: self.timestamp,
        }
    }

    /// Get amount in USDC (assuming 6 decimals)
    pub fn amount_usdc(&self) -> f64 {
        self.amount as f64 / 1_000_000.0
    }

    /// Format for TTS
    pub fn to_tts_message(&self) -> String {
        let amount = self.amount_usdc();
        if amount >= 1.0 {
            format!("收款成功，{:.2} USDC", amount)
        } else {
            format!("收款成功，{:.0} USDC", amount * 100.0)
        }
    }
}

/// Generic notification message
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotificationMessage {
    /// Unique notification ID
    pub id: uuid::Uuid,

    /// Notification type
    #[serde(rename = "type")]
    pub notification_type: NotificationType,

    /// Notification data
    pub data: NotificationData,

    /// Timestamp
    pub timestamp: i64,
}

/// Notification data
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "data_type", content = "data")]
pub enum NotificationData {
    #[serde(rename = "payment")]
    Payment(PaymentNotification),
}

/// WebSocket subscription message
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SubscribeMessage {
    pub action: String,
    pub merchant: String,
    pub channels: Vec<String>,
}

/// WebSocket acknowledgment
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AckMessage {
    pub notification_id: uuid::Uuid,
    pub status: String,
    pub timestamp: i64,
}

/// Webhook configuration
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebhookConfig {
    pub merchant: String,
    pub webhook_url: String,
    pub secret: Option<String>,
    pub retry_policy: RetryPolicy,
}

/// Webhook retry policy
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RetryPolicy {
    pub max_retries: u32,
    pub backoff_ms: u64,
}

impl Default for RetryPolicy {
    fn default() -> Self {
        Self {
            max_retries: 3,
            backoff_ms: 1000,
        }
    }
}

/// Notification delivery status
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum DeliveryStatus {
    Pending,
    Delivered,
    Failed,
}

#[cfg(test)]
mod tests {
    use super::*;
    use solana_sdk::signature::Signature;

    #[test]
    fn test_tts_message_formatting() {
        let notification = PaymentNotification::new(
            Signature::default(),
            1_000_000, // 1 USDC
            "merchant".to_string(),
            "reference".to_string(),
            "user".to_string(),
            123456,
        );

        assert_eq!(notification.to_tts_message(), "收款成功，1.00 USDC");
    }

    #[test]
    fn test_tts_small_amount() {
        let notification = PaymentNotification::new(
            Signature::default(),
            50_000, // 0.05 USDC
            "merchant".to_string(),
            "reference".to_string(),
            "user".to_string(),
            123456,
        );

        assert_eq!(notification.to_tts_message(), "收款成功，5 USDC");
    }

    #[test]
    fn test_message_conversion() {
        let notification = PaymentNotification::new(
            Signature::default(),
            1_000_000,
            "merchant".to_string(),
            "reference".to_string(),
            "user".to_string(),
            123456,
        );

        let message = notification.to_message();
        assert_eq!(message.notification_type, NotificationType::PaymentSuccess);
    }
}
