//! # Notification Service
//!
//! Real-time payment notification service for Biø merchants.
//!
//! Provides WebSocket connections and webhook notifications
//! when payments are successfully processed.

pub mod broadcaster;
pub mod config;
pub mod notification_service;
pub mod types;
pub mod webhook;

pub use broadcaster::{BroadcasterError, MerchantClient, NotificationBroadcaster};
pub use config::{ConfigError, NotificationConfig};
pub use notification_service::{NotificationService, NotificationServiceError};
pub use types::{
    AckMessage, NotificationData, NotificationMessage, NotificationType, PaymentNotification,
    SubscribeMessage, WebhookConfig,
};
pub use webhook::{WebhookError, WebhookSender};
