use serde::{Deserialize, Serialize};
use solana_sdk::pubkey::Pubkey;
use std::collections::HashMap;

/// Request to open a new payment channel
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OpenChannelRequest {
    /// User's public key
    pub user: String,
    /// Merchant's public key (if applicable)
    pub merchant: Option<String>,
    /// Initial deposit amount in lamports
    pub deposit_amount: u64,
    /// Challenge period in seconds (optional, uses default if not specified)
    pub challenge_period_sec: Option<u64>,
    /// User's signature of the channel opening
    pub user_signature: String,
    /// Timestamp of the request
    pub timestamp: i64,
}

/// Response when opening a channel
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OpenChannelResponse {
    /// Unique channel identifier
    pub channel_id: String,
    /// Channel state
    pub channel: ChannelState,
    /// Aggregator's signature
    pub aggregator_signature: String,
}

/// Request to update channel state (off-chain payment)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StateUpdateRequest {
    /// Channel identifier
    pub channel_id: String,
    /// New nonce (must be greater than current)
    pub nonce: u64,
    /// User's new balance
    pub user_balance: u64,
    /// Merchant's new balance (if applicable)
    pub merchant_balance: Option<u64>,
    /// Aggregator's new balance
    pub aggregator_balance: u64,
    /// User's signature of the state update
    pub user_signature: String,
    /// Merchant's signature (if applicable)
    pub merchant_signature: Option<String>,
    /// Timestamp of the update
    pub timestamp: i64,
    /// Optional payment reference
    pub reference: Option<String>,
}

/// Response to state update
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StateUpdateResponse {
    /// Whether the update was successful
    pub success: bool,
    /// New channel state
    pub channel: ChannelState,
    /// Aggregator's signature
    pub aggregator_signature: String,
    /// Error message if unsuccessful
    pub error: Option<String>,
}

/// Request to close a channel
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloseChannelRequest {
    /// Channel identifier
    pub channel_id: String,
    /// Final nonce
    pub nonce: u64,
    /// User's signature
    pub user_signature: String,
    /// Whether to force close (bypass challenge period)
    pub force: bool,
}

/// Request to settle a channel on-chain
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SettleChannelRequest {
    /// Channel identifier
    pub channel_id: String,
    /// Final state for settlement
    pub final_state: ChannelState,
}

/// Response to settlement
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SettleChannelResponse {
    /// Solana transaction signature
    pub signature: String,
    /// Slot the transaction was confirmed in
    pub slot: u64,
}

/// Channel state (matches smart contract structure)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ChannelState {
    /// Unique channel identifier
    pub channel_id: String,
    /// User's public key
    pub user: String,
    /// Aggregator's public key
    pub aggregator: String,
    /// Merchant's public key (if applicable)
    pub merchant: Option<String>,
    /// Total locked amount in lamports
    pub balance_lamports: u64,
    /// User's balance
    pub user_balance: u64,
    /// Aggregator's balance
    pub aggregator_balance: u64,
    /// Merchant's balance (if applicable)
    pub merchant_balance: Option<u64>,
    /// Current nonce
    pub nonce: u64,
    /// Channel status
    pub status: ChannelStatus,
    /// Challenge deadline (Unix timestamp)
    pub challenge_deadline: Option<i64>,
    /// Creation timestamp
    pub created_at: i64,
    /// Last update timestamp
    pub last_updated: i64,
    /// PDA address on-chain
    pub pda_address: Option<String>,
    /// Sequence number for on-chain sync
    pub sequence_number: Option<u64>,
}

impl ChannelState {
    /// Verify the balance invariant: user_balance + aggregator_balance = total
    pub fn verify_invariant(&self) -> bool {
        let total = self.user_balance.saturating_add(self.aggregator_balance);
        // Handle merchant balance if present
        let total = if let Some(merchant_bal) = self.merchant_balance {
            total.saturating_add(merchant_bal)
        } else {
            total
        };

        total == self.balance_lamports
    }

    /// Check if channel is in active state
    pub fn is_active(&self) -> bool {
        self.status == ChannelStatus::Open
    }

    /// Check if channel is in closing state
    pub fn is_closing(&self) -> bool {
        self.status == ChannelStatus::Closing
    }

    /// Check if channel is closed
    pub fn is_closed(&self) -> bool {
        self.status == ChannelStatus::Closed
    }

    /// Get remaining time in challenge period (seconds)
    pub fn remaining_challenge_period(&self) -> Option<u64> {
        self.challenge_deadline.map(|deadline| {
            let now = chrono::Utc::now().timestamp();
            if deadline > now {
                (deadline - now) as u64
            } else {
                0
            }
        })
    }
}

/// Channel status enum
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ChannelStatus {
    /// Channel is open and active
    Open,
    /// Channel is in closing period (challenge period)
    Closing,
    /// Channel is closed and settled
    Closed,
    /// Channel was challenged due to dispute
    Challenged,
}

impl std::fmt::Display for ChannelStatus {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ChannelStatus::Open => write!(f, "open"),
            ChannelStatus::Closing => write!(f, "closing"),
            ChannelStatus::Closed => write!(f, "closed"),
            ChannelStatus::Challenged => write!(f, "challenged"),
        }
    }
}

impl From<String> for ChannelStatus {
    fn from(s: String) -> Self {
        match s.to_lowercase().as_str() {
            "open" => ChannelStatus::Open,
            "closing" => ChannelStatus::Closing,
            "closed" => ChannelStatus::Closed,
            "challenged" => ChannelStatus::Challenged,
            _ => ChannelStatus::Open, // Default to open
        }
    }
}

/// WebSocket message types
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "msg_type", content = "data")]
pub enum WSMessage {
    /// Subscribe to channel updates
    #[serde(rename = "subscribe")]
    Subscribe { channel_id: String, merchant: Option<String> },

    /// Unsubscribe from channel updates
    #[serde(rename = "unsubscribe")]
    Unsubscribe { channel_id: String },

    /// State update notification
    #[serde(rename = "state_update")]
    StateUpdate(StateUpdateRequest),

    /// State update result
    #[serde(rename = "state_update_result")]
    StateUpdateResult {
        success: bool,
        channel: Option<ChannelState>,
        signature: Option<String>,
        error: Option<String>,
    },

    /// Channel opened notification
    #[serde(rename = "channel_opened")]
    ChannelOpened { channel: ChannelState },

    /// Channel closed notification
    #[serde(rename = "channel_closed")]
    ChannelClosed { channel_id: String, final_state: ChannelState },

    /// Error message
    #[serde(rename = "error")]
    Error { message: String, code: Option<String> },

    /// Heartbeat ping
    #[serde(rename = "ping")]
    Ping { timestamp: i64 },

    /// Heartbeat pong
    #[serde(rename = "pong")]
    Pong { timestamp: i64 },
}

/// Channel query parameters
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChannelQuery {
    /// Filter by user public key
    pub user: Option<String>,
    /// Filter by merchant public key
    pub merchant: Option<String>,
    /// Filter by status
    pub status: Option<ChannelStatus>,
    /// Limit results
    pub limit: Option<usize>,
    /// Offset for pagination
    pub offset: Option<usize>,
}

/// Channel statistics
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChannelStats {
    /// Total number of channels
    pub total_channels: usize,
    /// Number of active channels
    pub active_channels: usize,
    /// Number of channels in closing period
    pub closing_channels: usize,
    /// Number of closed channels
    pub closed_channels: usize,
    /// Total value locked (lamports)
    pub total_value_locked: u64,
    /// Average channel lifetime (seconds)
    pub avg_lifetime_seconds: f64,
    /// Total number of state updates processed
    pub total_state_updates: u64,
}

/// Batch state update request
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchStateUpdateRequest {
    /// List of state updates to process
    pub updates: Vec<StateUpdateRequest>,
    /// Whether to fail fast on first error
    pub fail_fast: bool,
}

/// Batch state update response
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchStateUpdateResponse {
    /// Results for each update
    pub results: Vec<StateUpdateResponse>,
    /// Number of successful updates
    pub successful: usize,
    /// Number of failed updates
    pub failed: usize,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_channel_invariant() {
        let state = ChannelState {
            channel_id: "test".to_string(),
            user: "user1".to_string(),
            aggregator: "agg1".to_string(),
            merchant: None,
            balance_lamports: 1000,
            user_balance: 600,
            aggregator_balance: 400,
            merchant_balance: None,
            nonce: 0,
            status: ChannelStatus::Open,
            challenge_deadline: None,
            created_at: 0,
            last_updated: 0,
            pda_address: None,
            sequence_number: None,
        };

        assert!(state.verify_invariant());
        assert!(state.is_active());
        assert!(!state.is_closing());
    }

    #[test]
    fn test_channel_with_merchant() {
        let state = ChannelState {
            channel_id: "test".to_string(),
            user: "user1".to_string(),
            aggregator: "agg1".to_string(),
            merchant: Some("merchant1".to_string()),
            balance_lamports: 1000,
            user_balance: 500,
            aggregator_balance: 300,
            merchant_balance: Some(200),
            nonce: 0,
            status: ChannelStatus::Open,
            challenge_deadline: None,
            created_at: 0,
            last_updated: 0,
            pda_address: None,
            sequence_number: None,
        };

        assert!(state.verify_invariant());
    }

    #[test]
    fn test_channel_status_from_string() {
        let status: ChannelStatus = "Open".to_string().into();
        assert_eq!(status, ChannelStatus::Open);

        let status: ChannelStatus = "CLOSING".to_string().into();
        assert_eq!(status, ChannelStatus::Closing);
    }

    #[test]
    fn test_remaining_challenge_period() {
        let mut state = ChannelState {
            channel_id: "test".to_string(),
            user: "user1".to_string(),
            aggregator: "agg1".to_string(),
            merchant: None,
            balance_lamports: 1000,
            user_balance: 600,
            aggregator_balance: 400,
            merchant_balance: None,
            nonce: 0,
            status: ChannelStatus::Closing,
            challenge_deadline: Some(chrono::Utc::now().timestamp() + 3600),
            created_at: 0,
            last_updated: 0,
            pda_address: None,
            sequence_number: None,
        };

        let remaining = state.remaining_challenge_period();
        assert!(remaining.is_some());
        assert!(remaining.unwrap() > 0 && remaining.unwrap() <= 3600);
    }
}
