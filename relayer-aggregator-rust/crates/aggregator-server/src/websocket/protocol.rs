use aggregator_core::api::{ChannelState, StateUpdateRequest};
use serde::{Deserialize, Serialize};

/// WebSocket message protocol
///
/// This protocol MUST match the TypeScript implementation exactly
/// for backward compatibility during migration.

/// WebSocket message wrapper
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WSMessage {
    /// Message type (determines how to parse the `data` field)
    #[serde(rename = "msg_type")]
    pub msg_type: WSMessageType,

    /// Optional merchant identifier
    pub merchant: Option<String>,

    /// Optional message data
    pub data: Option<serde_json::Value>,

    /// Optional channel ID
    pub channel_id: Option<String>,

    /// Optional channel state
    pub state: Option<ChannelState>,
}

/// WebSocket message types
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum WSMessageType {
    /// Subscribe to channel updates
    Subscribe,

    /// Unsubscribe from channel updates
    Unsubscribe,

    /// State update from client
    StateUpdate,

    /// Result of state update
    StateUpdateResult,

    /// Channel opened notification
    ChannelOpened,

    /// Channel closed notification
    ChannelClosed,

    /// Error message
    Error,

    /// Heartbeat ping
    Ping,

    /// Heartbeat pong
    Pong,
}

impl WSMessage {
    /// Create a subscribe message
    pub fn subscribe(channel_id: String, merchant: Option<String>) -> Self {
        WSMessage {
            msg_type: WSMessageType::Subscribe,
            merchant,
            data: None,
            channel_id: Some(channel_id),
            state: None,
        }
    }

    /// Create an unsubscribe message
    pub fn unsubscribe(channel_id: String) -> Self {
        WSMessage {
            msg_type: WSMessageType::Unsubscribe,
            merchant: None,
            data: None,
            channel_id: Some(channel_id),
            state: None,
        }
    }

    /// Create a state update message
    pub fn state_update(update: StateUpdateRequest) -> Self {
        WSMessage {
            msg_type: WSMessageType::StateUpdate,
            merchant: None,
            data: Some(serde_json::to_value(update).unwrap()),
            channel_id: None,
            state: None,
        }
    }

    /// Create a state update result message
    pub fn state_update_result(
        success: bool,
        channel: Option<ChannelState>,
        signature: Option<String>,
        error: Option<String>,
    ) -> Self {
        let data = if success {
            serde_json::json!({
                "success": true,
                "channel": channel,
                "signature": signature,
                "error": null
            })
        } else {
            serde_json::json!({
                "success": false,
                "channel": null,
                "signature": null,
                "error": error
            })
        };

        WSMessage {
            msg_type: WSMessageType::StateUpdateResult,
            merchant: None,
            data: Some(data),
            channel_id: None,
            state: None,
        }
    }

    /// Create a channel opened notification
    pub fn channel_opened(channel: ChannelState) -> Self {
        WSMessage {
            msg_type: WSMessageType::ChannelOpened,
            merchant: None,
            data: None,
            channel_id: Some(channel.channel_id.clone()),
            state: Some(channel),
        }
    }

    /// Create a channel closed notification
    pub fn channel_closed(channel_id: String, final_state: ChannelState) -> Self {
        WSMessage {
            msg_type: WSMessageType::ChannelClosed,
            merchant: None,
            data: None,
            channel_id: Some(channel_id),
            state: Some(final_state),
        }
    }

    /// Create an error message
    pub fn error(message: String, code: Option<String>) -> Self {
        WSMessage {
            msg_type: WSMessageType::Error,
            merchant: None,
            data: Some(serde_json::json!({
                "message": message,
                "code": code
            })),
            channel_id: None,
            state: None,
        }
    }

    /// Create a ping message
    pub fn ping() -> Self {
        WSMessage {
            msg_type: WSMessageType::Ping,
            merchant: None,
            data: Some(serde_json::json!({
                "timestamp": chrono::Utc::now().timestamp_millis()
            })),
            channel_id: None,
            state: None,
        }
    }

    /// Create a pong message
    pub fn pong() -> Self {
        WSMessage {
            msg_type: WSMessageType::Pong,
            merchant: None,
            data: Some(serde_json::json!({
                "timestamp": chrono::Utc::now().timestamp_millis()
            })),
            channel_id: None,
            state: None,
        }
    }

    /// Parse message from JSON string
    pub fn from_json(json: &str) -> Result<Self, serde_json::Error> {
        serde_json::from_str(json)
    }

    /// Serialize message to JSON string
    pub fn to_json(&self) -> Result<String, serde_json::Error> {
        serde_json::to_string(self)
    }

    /// Extract state update request from message
    pub fn as_state_update(&self) -> Option<StateUpdateRequest> {
        if self.msg_type != WSMessageType::StateUpdate {
            return None;
        }

        self.data
            .as_ref()
            .and_then(|d| serde_json::from_value(d.clone()).ok())
    }
}

/// WebSocket client connection info
#[derive(Debug, Clone)]
pub struct WSClientInfo {
    /// Unique client ID
    pub client_id: String,

    /// Connected timestamp
    pub connected_at: i64,

    /// Remote address (if available)
    pub remote_addr: Option<String>,

    /// User agent (if available)
    pub user_agent: Option<String>,

    /// Channels this client is subscribed to
    pub subscribed_channels: Vec<String>,
}

impl WSClientInfo {
    pub fn new(client_id: String) -> Self {
        Self {
            client_id,
            connected_at: chrono::Utc::now().timestamp(),
            remote_addr: None,
            user_agent: None,
            subscribed_channels: Vec::new(),
        }
    }

    pub fn subscribe(&mut self, channel_id: String) {
        if !self.subscribed_channels.contains(&channel_id) {
            self.subscribed_channels.push(channel_id);
        }
    }

    pub fn unsubscribe(&mut self, channel_id: &str) {
        self.subscribed_channels.retain(|c| c != channel_id);
    }

    pub fn is_subscribed(&self, channel_id: &str) -> bool {
        self.subscribed_channels.iter().any(|c| c == channel_id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_message_serialization() {
        let msg = WSMessage::subscribe("channel-123".to_string(), None);
        let json = msg.to_json().unwrap();

        assert!(json.contains(r#""msg_type":"subscribe""#));
        assert!(json.contains(r#""channel_id":"channel-123""#));
    }

    #[test]
    fn test_message_deserialization() {
        let json = r#"{"msg_type":"subscribe","channel_id":"channel-123"}"#;
        let msg = WSMessage::from_json(json).unwrap();

        assert_eq!(msg.msg_type, WSMessageType::Subscribe);
        assert_eq!(msg.channel_id, Some("channel-123".to_string()));
    }

    #[test]
    fn test_state_update_message() {
        let update = StateUpdateRequest {
            channel_id: "test-channel".to_string(),
            nonce: 1,
            user_balance: 900,
            merchant_balance: None,
            aggregator_balance: 100,
            user_signature: "sig".to_string(),
            merchant_signature: None,
            timestamp: chrono::Utc::now().timestamp(),
            reference: None,
        };

        let msg = WSMessage::state_update(update.clone());
        assert_eq!(msg.msg_type, WSMessageType::StateUpdate);

        let extracted = msg.as_state_update();
        assert!(extracted.is_some());
        assert_eq!(extracted.unwrap().channel_id, "test-channel");
    }

    #[test]
    fn test_error_message() {
        let msg = WSMessage::error("Test error".to_string(), Some("ERR_001".to_string()));

        assert_eq!(msg.msg_type, WSMessageType::Error);
        assert!(msg.data.is_some());
    }

    #[test]
    fn test_ping_pong() {
        let ping = WSMessage::ping();
        let pong = WSMessage::pong();

        assert_eq!(ping.msg_type, WSMessageType::Ping);
        assert_eq!(pong.msg_type, WSMessageType::Pong);
    }

    #[test]
    fn test_client_info() {
        let mut info = WSClientInfo::new("client-1".to_string());

        assert!(!info.is_subscribed("channel-1"));

        info.subscribe("channel-1".to_string());
        assert!(info.is_subscribed("channel-1"));

        info.unsubscribe("channel-1");
        assert!(!info.is_subscribed("channel-1"));
    }
}
