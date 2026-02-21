use crate::types::{NotificationData, NotificationMessage};
use reqwest::Client;
use std::time::Duration;
use tracing::{debug, error, info, warn};

/// Webhook sender
pub struct WebhookSender {
    client: Client,
    timeout: Duration,
    max_retries: u32,
}

impl WebhookSender {
    /// Create a new webhook sender
    pub fn new(timeout: Duration, max_retries: u32) -> Self {
        let client = Client::builder()
            .timeout(timeout)
            .build()
            .expect("Failed to create HTTP client");

        Self {
            client,
            timeout,
            max_retries,
        }
    }

    /// Send notification to merchant's webhook URL
    pub async fn send_webhook(
        &self,
        webhook_url: &str,
        notification: &NotificationMessage,
    ) -> Result<(), WebhookError> {
        let notification_type = notification.notification_type.as_str();
        let merchant = if let NotificationData::Payment(payment) = &notification.data {
            &payment.merchant
        } else {
            return Err(WebhookError::UnsupportedType(notification_type.to_string()));
        };

        info!(
            "Sending webhook to merchant {} (type: {})",
            merchant, notification_type
        );

        let mut retries = 0;
        let max_retries = self.max_retries;

        loop {
            match self
                .send_webhook_once(webhook_url, notification)
                .await
            {
                Ok(_) => {
                    info!("Webhook sent successfully to {}", merchant);
                    return Ok(());
                }
                Err(e) if retries < max_retries => {
                    retries += 1;
                    let delay = tokio::time::Duration::from_millis(1000 * retries as u64);
                    warn!(
                        "Webhook attempt {} failed for {}, retrying in {:?}: {}",
                        retries, merchant, delay, e
                    );
                    tokio::time::sleep(delay).await;
                }
                Err(e) => {
                    error!("Webhook failed for merchant {}: {}", merchant, e);
                    return Err(e);
                }
            }
        }
    }

    /// Send webhook once (without retry)
    async fn send_webhook_once(
        &self,
        webhook_url: &str,
        notification: &NotificationMessage,
    ) -> Result<(), WebhookError> {
        let response = self
            .client
            .post(webhook_url)
            .header("Content-Type", "application/json")
            .timeout(self.timeout)
            .json(notification)
            .send()
            .await
            .map_err(|e| WebhookError::SendError(e.to_string()))?;

        if response.status().is_success() {
            Ok(())
        } else {
            let status = response.status();
            let text = response
                .text()
                .await
                .unwrap_or_else(|_| "<empty>".to_string());

            Err(WebhookError::BadStatus {
                status: status.as_u16(),
                body: text,
            })
        }
    }
}

/// Webhook errors
#[derive(Debug, thiserror::Error)]
pub enum WebhookError {
    #[error("Send error: {0}")]
    SendError(String),

    #[error("Bad status: {status} - {body}")]
    BadStatus { status: u16, body: String },

    #[error("Serialization error: {0}")]
    SerializationError(String),

    #[error("Unsupported notification type: {0}")]
    UnsupportedType(String),

    #[error("Request error: {0}")]
    RequestError(String),
}

impl From<reqwest::Error> for WebhookError {
    fn from(err: reqwest::Error) -> Self {
        WebhookError::SendError(err.to_string())
    }
}

impl From<serde_json::Error> for WebhookError {
    fn from(err: serde_json::Error) -> Self {
        WebhookError::SerializationError(err.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_webhook_sender_creation() {
        let sender = WebhookSender::new(Duration::from_secs(10), 3);
        assert_eq!(sender.max_retries, 3);
    }
}
