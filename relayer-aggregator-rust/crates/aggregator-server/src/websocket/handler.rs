use crate::websocket::protocol::WSMessage;
use aggregator_core::channel::ChannelManager;
use aggregator_core::api::{StateUpdateRequest, OpenChannelRequest, OpenChannelResponse, StateUpdateResponse};
use tracing::{debug, error, info};

/// WebSocket message handler
///
/// Processes incoming WebSocket messages and routes them to appropriate handlers
pub struct WSMessageHandler {
    channel_manager: Arc<ChannelManager>,
}

impl WSMessageHandler {
    pub fn new(channel_manager: Arc<ChannelManager>) -> Self {
        Self { channel_manager }
    }

    /// Handle incoming WebSocket message
    pub async fn handle_message(
        &self,
        msg: WSMessage,
        client_id: &str,
    ) -> Result<Option<WSMessage>, HandlerError> {
        match msg.msg_type {
            crate::websocket::protocol::WSMessageType::Subscribe => {
                self.handle_subscribe(msg, client_id).await
            }
            crate::websocket::protocol::WSMessageType::Unsubscribe => {
                self.handle_unsubscribe(msg, client_id).await
            }
            crate::websocket::protocol::WSMessageType::StateUpdate => {
                self.handle_state_update(msg).await
            }
            crate::websocket::protocol::WSMessageType::Ping => {
                Ok(Some(WSMessage::pong()))
            }
            _ => Err(HandlerError::UnhandledMessageType),
        }
    }

    /// Handle subscribe request
    async fn handle_subscribe(
        &self,
        msg: WSMessage,
        client_id: &str,
    ) -> Result<Option<WSMessage>, HandlerError> {
        let channel_id = msg
            .channel_id
            .ok_or(HandlerError::MissingField("channel_id".to_string()))?;

        info!("Client {} subscribing to channel {}", client_id, channel_id);

        // Return confirmation
        Ok(Some(WSMessage::subscribe(channel_id, msg.merchant)))
    }

    /// Handle unsubscribe request
    async fn handle_unsubscribe(
        &self,
        msg: WSMessage,
        client_id: &str,
    ) -> Result<Option<WSMessage>, HandlerError> {
        let channel_id = msg
            .channel_id
            .ok_or(HandlerError::MissingField("channel_id".to_string()))?;

        info!("Client {} unsubscribing from channel {}", client_id, channel_id);

        Ok(Some(WSMessage::unsubscribe(channel_id)))
    }

    /// Handle state update request
    async fn handle_state_update(
        &self,
        msg: WSMessage,
    ) -> Result<Option<WSMessage>, HandlerError> {
        let update = msg
            .as_state_update()
            .ok_or(HandlerError::InvalidMessageFormat)?;

        debug!("Processing state update for channel {}", update.channel_id);

        match self.channel_manager.process_state_update(update).await {
            Ok(response) => {
                debug!("State update processed successfully");
                Ok(Some(WSMessage::state_update_result(
                    true,
                    Some(response.channel),
                    Some(response.aggregator_signature),
                    None,
                )))
            }
            Err(e) => {
                error!("State update failed: {}", e);
                Ok(Some(WSMessage::state_update_result(
                    false,
                    None,
                    None,
                    Some(e.to_string()),
                )))
            }
        }
    }
}

/// Handler errors
#[derive(Debug, thiserror::Error)]
pub enum HandlerError {
    #[error("Missing required field: {0}")]
    MissingField(String),

    #[error("Invalid message format")]
    InvalidMessageFormat,

    #[error("Unhandled message type")]
    UnhandledMessageType,

    #[error("Channel manager error: {0}")]
    ChannelManagerError(#[from] aggregator_core::api::AggregatorError),
}

use std::sync::Arc;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_error_display() {
        let err = HandlerError::MissingField("test_field".to_string());
        assert!(err.to_string().contains("test_field"));
    }
}
