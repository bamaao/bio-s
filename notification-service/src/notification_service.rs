use crate::broadcaster::{BroadcasterError, NotificationBroadcaster};
use crate::config::{ConfigError, NotificationConfig};
use crate::types::{NotificationData, NotificationMessage, PaymentNotification};
use axum::{
    extract::{
        State,
        ws::{Message, WebSocket},
        WebSocketUpgrade,
    },
    Json,
};
use solana_client::rpc_client::RpcClient;
use solana_sdk::{
    commitment_config::{CommitmentConfig, CommitmentLevel},
    signature::Signature,
};
use std::str::FromStr;
use std::sync::Arc;
use tokio::sync::RwLock;
use tracing::{error, info};

/// Notification service
///
/// Coordinates payment notifications from Solana via:
/// 1. Helius Webhooks (primary)
/// 2. WebSocket broadcasting to merchants
/// 3. Webhook retries for reliability
pub struct NotificationService {
    config: NotificationConfig,
    broadcaster: Arc<NotificationBroadcaster>,
    rpc_client: Arc<RpcClient>,
    webhook_sender: crate::webhook::WebhookSender,
}

impl NotificationService {
    /// Create a new notification service
    pub fn new(config: NotificationConfig) -> Result<Self, ConfigError> {
        let broadcaster = Arc::new(NotificationBroadcaster::new());
        let rpc_client = Arc::new(RpcClient::new(config.solana_rpc_url.clone()));

        let webhook_sender = crate::webhook::WebhookSender::new(
            config.webhook_timeout(),
            config.webhook_max_retries,
        );

        Ok(Self {
            config,
            broadcaster,
            rpc_client,
            webhook_sender,
        })
    }

    /// Process a payment notification
    pub async fn process_payment_notification(
        &self,
        signature: &str,
        merchant: &str,
        amount: u64,
        reference: &str,
        user: &str,
        slot: u64,
    ) -> Result<(), NotificationServiceError> {
        // Verify transaction first
        let signature = Signature::from_str(signature)
            .map_err(|e| NotificationServiceError::InvalidSignature(e.to_string()))?;

        // Confirm transaction
        self.confirm_transaction(&signature).await?;

        // Create notification
        let notification = PaymentNotification::new(
            signature,
            amount,
            merchant.to_string(),
            reference.to_string(),
            user.to_string(),
            slot,
        );

        let message = notification.to_message();

        // Broadcast to all subscribed merchants
        self.broadcaster.broadcast(message).await?;

        info!("Payment notification sent to merchant {}", merchant);

        Ok(())
    }

    /// Confirm transaction on Solana
    async fn confirm_transaction(
        &self,
        signature: &Signature,
    ) -> Result<(), NotificationServiceError> {
        let result = self
            .rpc_client
            .get_signature_status_with_commitment(
                signature,
                CommitmentConfig {
                    commitment: CommitmentLevel::Confirmed,
                },
            )
            .map_err(|e| NotificationServiceError::RpcError(e.to_string()))?;

        // Check if transaction had an error
        // Result is Option<Result<(), TransactionError>>
        match result {
            Some(Ok(())) => Ok(()),
            Some(Err(err)) => Err(NotificationServiceError::TransactionError(err.to_string())),
            None => Ok(()), // Pending
        }
    }

    /// Start WebSocket server
    pub async fn start_server(&self) -> Result<(), NotificationServiceError> {
        use axum::{
            extract::{State, WebSocketUpgrade, ws::WebSocket},
            routing::{get, post},
            Router,
        };
        use tower_http::cors::CorsLayer;

        let app = Router::new()
            .route("/health", get(health_check))
            .route("/ws", get(handle_socket))
            .route("/api/v1/webhook", post(register_webhook))
            .layer(CorsLayer::permissive())
            .with_state(Arc::clone(&self.broadcaster));

        let addr = format!("{}:{}", self.config.host, self.config.ws_port);
        let listener = tokio::net::TcpListener::bind(&addr)
            .await
            .map_err(|e| NotificationServiceError::BindError(e.to_string()))?;

        info!("Notification service listening on {}", addr);

        axum::serve(listener, app).await
            .map_err(|e| NotificationServiceError::ServeError(e.to_string()))?;

        Ok(())
    }

    /// Get broadcaster for direct access
    pub fn broadcaster(&self) -> Arc<NotificationBroadcaster> {
        Arc::clone(&self.broadcaster)
    }
}

/// Health check handler
async fn health_check() -> &'static str {
    "OK"
}

/// Register webhook for a merchant
async fn register_webhook(
    State(_broadcaster): State<Arc<NotificationBroadcaster>>,
    Json(_payload): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, NotificationServiceError> {
    // TODO: Store webhook in database
    Ok(Json(serde_json::json!({
        "status": "registered"
    })))
}

/// WebSocket upgrade handler
async fn handle_socket(
    ws: WebSocketUpgrade,
    State(broadcaster): State<Arc<NotificationBroadcaster>>,
) -> impl axum::response::IntoResponse {
    ws.on_upgrade(|socket| async move {
        handle_socket_connection(socket, broadcaster).await
    })
}

/// Handle individual WebSocket connection
async fn handle_socket_connection(
    mut socket: WebSocket,
    broadcaster: Arc<NotificationBroadcaster>,
) {
    // Handle incoming messages
    while let Some(msg_result) = socket.recv().await {
        match msg_result {
            Ok(msg) => {
                if let Ok(message) = parse_websocket_message(msg) {
                    if let Err(e) = handle_websocket_message(message, &broadcaster, &mut socket).await {
                        error!("WebSocket error: {}", e);
                    }
                }
            }
            Err(e) => {
                error!("WebSocket error: {}", e);
                break;
            }
        }
    }
}

/// Parse WebSocket message
fn parse_websocket_message(msg: Message) -> Result<serde_json::Value, NotificationServiceError> {
    match msg {
        Message::Text(text) => {
            serde_json::from_str(&text)
                .map_err(|e| NotificationServiceError::InvalidMessage(e.to_string()))
        }
        _ => Err(NotificationServiceError::InvalidMessage("Binary messages not supported".to_string())),
    }
}

/// Handle WebSocket message from merchant
async fn handle_websocket_message(
    message: serde_json::Value,
    broadcaster: &Arc<NotificationBroadcaster>,
    socket: &mut WebSocket,
) -> Result<(), NotificationServiceError> {
    let action = message
        .get("action")
        .and_then(|v| v.as_str())
        .ok_or_else(|| NotificationServiceError::InvalidMessage("Missing 'action' field".to_string()))?;

    match action {
        "subscribe" => {
            let merchant = message
                .get("merchant")
                .and_then(|v| v.as_str())
                .ok_or_else(|| NotificationServiceError::InvalidMessage("Missing 'merchant' field".to_string()))?;

            let channels = message
                .get("channels")
                .and_then(|v| v.as_array())
                .ok_or_else(|| NotificationServiceError::InvalidMessage("Missing 'channels' field".to_string()))?;

            let channels_vec = channels
                .iter()
                .filter_map(|v| v.as_str())
                .map(|s| s.to_string())
                .collect();

            let client_id = broadcaster.subscribe(merchant.to_string(), channels_vec).await;

            // Send acknowledgment
            let ack = serde_json::json!({
                "action": "subscribed",
                "client_id": client_id.to_string(),
                "merchant": merchant,
            });

            if let Err(e) = socket
                .send(Message::Text(ack.to_string()))
                .await
            {
                error!("Failed to send acknowledgment: {}", e);
            }

            Ok(())
        }
        _ => Err(NotificationServiceError::InvalidMessage(format!("Unknown action: {}", action))),
    }
}

/// Notification service errors
#[derive(Debug, thiserror::Error)]
pub enum NotificationServiceError {
    #[error("Invalid signature: {0}")]
    InvalidSignature(String),

    #[error("Transaction error: {0}")]
    TransactionError(String),

    #[error("RPC error: {0}")]
    RpcError(String),

    #[error("Bind error: {0}")]
    BindError(String),

    #[error("Serve error: {0}")]
    ServeError(String),

    #[error("Invalid message: {0}")]
    InvalidMessage(String),
}

impl From<solana_client::client_error::ClientError> for NotificationServiceError {
    fn from(err: solana_client::client_error::ClientError) -> Self {
        NotificationServiceError::RpcError(err.to_string())
    }
}

impl From<BroadcasterError> for NotificationServiceError {
    fn from(err: BroadcasterError) -> Self {
        NotificationServiceError::InvalidMessage(err.to_string())
    }
}

// Axum response implementation
impl axum::response::IntoResponse for NotificationServiceError {
    fn into_response(self) -> axum::response::Response {
        let status = match self {
            NotificationServiceError::InvalidSignature(_) => axum::http::StatusCode::BAD_REQUEST,
            NotificationServiceError::TransactionError(_) => axum::http::StatusCode::FAILED_DEPENDENCY,
            NotificationServiceError::RpcError(_) => axum::http::StatusCode::SERVICE_UNAVAILABLE,
            _ => axum::http::StatusCode::INTERNAL_SERVER_ERROR,
        };

        let body = serde_json::json!({
            "error": self.to_string(),
        });

        (status, Json(body)).into_response()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_error_conversion() {
        let err = NotificationServiceError::InvalidSignature("test".to_string());
        assert_eq!(err.to_string(), "Invalid signature: test");
    }
}
