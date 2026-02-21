use crate::api::{ChannelState, ChannelStatus};
use serde::{Deserialize, Serialize};
use solana_sdk::pubkey::Pubkey;
use std::fmt;

/// Core channel data structure (matches smart contract state)
///
/// CRITICAL: This structure MUST match the on-chain channel account data structure
/// to ensure consistency between off-chain and on-chain state.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Channel {
    /// Unique channel identifier (derived from user + aggregator + nonce)
    pub channel_id: String,
    /// User's Solana public key
    pub user: Pubkey,
    /// Aggregator's Solana public key
    pub aggregator: Pubkey,
    /// Optional merchant's public key (for indirect payments)
    pub merchant: Option<Pubkey>,
    /// Total amount locked in the channel (lamports)
    pub balance_lamports: u64,
    /// User's current balance in the channel
    pub user_balance: u64,
    /// Aggregator's current balance in the channel
    pub aggregator_balance: u64,
    /// Optional merchant's balance
    pub merchant_balance: Option<u64>,
    /// Current nonce (increments with each state update)
    pub nonce: u64,
    /// Current status of the channel
    pub status: ChannelStatus,
    /// Unix timestamp when challenge period ends (if closing)
    pub challenge_deadline: Option<i64>,
    /// Unix timestamp when channel was created
    pub created_at: i64,
    /// Unix timestamp of last state update
    pub last_updated: i64,
    /// Optional PDA address on Solana
    pub pda_address: Option<Pubkey>,
    /// Sequence number for on-chain synchronization
    pub sequence_number: Option<u64>,
}

impl Channel {
    /// Create a new channel
    ///
    /// # Arguments
    /// * `user` - User's public key
    /// * `aggregator` - Aggregator's public key
    /// * `balance_lamports` - Total amount to lock
    /// * `challenge_period_sec` - Challenge period duration in seconds
    ///
    /// # Returns
    /// A new Channel instance with Open status
    pub fn new(
        user: Pubkey,
        aggregator: Pubkey,
        balance_lamports: u64,
        challenge_period_sec: u64,
    ) -> Self {
        let now = chrono::Utc::now().timestamp();
        let channel_id = Self::derive_channel_id(&user, &aggregator, now);

        Channel {
            channel_id,
            user,
            aggregator,
            merchant: None,
            balance_lamports,
            user_balance: balance_lamports, // Initially, all funds belong to user
            aggregator_balance: 0,
            merchant_balance: None,
            nonce: 0,
            status: ChannelStatus::Open,
            challenge_deadline: None,
            created_at: now,
            last_updated: now,
            pda_address: None,
            sequence_number: None,
        }
    }

    /// Create a new channel with a merchant
    pub fn new_with_merchant(
        user: Pubkey,
        aggregator: Pubkey,
        merchant: Pubkey,
        balance_lamports: u64,
        challenge_period_sec: u64,
    ) -> Self {
        let mut channel = Self::new(user, aggregator, balance_lamports, challenge_period_sec);
        channel.merchant = Some(merchant);
        channel
    }

    /// Derive a unique channel ID from participants and timestamp
    pub fn derive_channel_id(user: &Pubkey, aggregator: &Pubkey, timestamp: i64) -> String {
        use std::collections::hash_map::DefaultHasher;
        use std::hash::{Hash, Hasher};

        let mut hasher = DefaultHasher::new();
        user.to_bytes().hash(&mut hasher);
        aggregator.to_bytes().hash(&mut hasher);
        timestamp.hash(&mut hasher);

        format!("{}_{}", hex::encode(hasher.finish().to_be_bytes()), timestamp)
    }

    /// Verify the balance invariant: sum of all balances equals total locked
    ///
    /// This is CRITICAL for preventing balance manipulation attacks
    pub fn verify_invariant(&self) -> bool {
        let mut total = self.user_balance.saturating_add(self.aggregator_balance);

        if let Some(merchant_bal) = self.merchant_balance {
            total = total.saturating_add(merchant_bal);
        }

        total == self.balance_lamports
    }

    /// Apply a state update to the channel
    ///
    /// # Arguments
    /// * `new_user_balance` - New user balance
    /// * `new_aggregator_balance` - New aggregator balance
    /// * `new_nonce` - New nonce (must be greater than current)
    /// * `timestamp` - Timestamp of the update
    ///
    /// # Returns
    /// Result indicating success or error
    pub fn apply_update(
        &mut self,
        new_user_balance: u64,
        new_aggregator_balance: u64,
        new_merchant_balance: Option<u64>,
        new_nonce: u64,
        timestamp: i64,
    ) -> Result<(), ChannelError> {
        // Nonce must increase
        if new_nonce <= self.nonce {
            return Err(ChannelError::NonceNotIncreasing {
                current: self.nonce,
                new: new_nonce,
            });
        }

        // Calculate expected total
        let new_total = new_user_balance.saturating_add(new_aggregator_balance);
        let new_total = if let Some(merchant_bal) = new_merchant_balance {
            new_total.saturating_add(merchant_bal)
        } else {
            new_total
        };

        // Verify invariant
        if new_total != self.balance_lamports {
            return Err(ChannelError::BalanceInvariantViolation {
                expected: self.balance_lamports,
                actual: new_total,
            });
        }

        // Apply update
        self.user_balance = new_user_balance;
        self.aggregator_balance = new_aggregator_balance;
        self.merchant_balance = new_merchant_balance;
        self.nonce = new_nonce;
        self.last_updated = timestamp;

        Ok(())
    }

    /// Initiate channel closing (start challenge period)
    pub fn initiate_close(&mut self, challenge_period_sec: u64) -> Result<(), ChannelError> {
        if !self.is_active() {
            return Err(ChannelError::InvalidStateTransition {
                from: self.status.clone(),
                to: ChannelStatus::Closing,
            });
        }

        let now = chrono::Utc::now().timestamp();
        self.status = ChannelStatus::Closing;
        self.challenge_deadline = Some(now + (challenge_period_sec as i64));
        self.last_updated = now;

        Ok(())
    }

    /// Complete channel closure
    pub fn close(&mut self) -> Result<(), ChannelError> {
        if !self.is_closing() {
            return Err(ChannelError::InvalidStateTransition {
                from: self.status.clone(),
                to: ChannelStatus::Closed,
            });
        }

        // Check if challenge period has expired
        if let Some(deadline) = self.challenge_deadline {
            let now = chrono::Utc::now().timestamp();
            if now < deadline {
                return Err(ChannelError::ChallengePeriodNotExpired {
                    expires_at: deadline,
                });
            }
        }

        self.status = ChannelStatus::Closed;
        self.last_updated = chrono::Utc::now().timestamp();

        Ok(())
    }

    /// Force close channel (bypassing challenge period)
    pub fn force_close(&mut self) -> Result<(), ChannelError> {
        self.status = ChannelStatus::Closed;
        self.last_updated = chrono::Utc::now().timestamp();
        Ok(())
    }

    /// Mark channel as challenged
    pub fn mark_challenged(&mut self) -> Result<(), ChannelError> {
        if self.status == ChannelStatus::Closed {
            return Err(ChannelError::ChannelAlreadyClosed);
        }

        self.status = ChannelStatus::Challenged;
        self.last_updated = chrono::Utc::now().timestamp();
        Ok(())
    }

    /// Check if channel is active (open)
    pub fn is_active(&self) -> bool {
        self.status == ChannelStatus::Open
    }

    /// Check if channel is in closing period
    pub fn is_closing(&self) -> bool {
        self.status == ChannelStatus::Closing
    }

    /// Check if channel is closed
    pub fn is_closed(&self) -> bool {
        self.status == ChannelStatus::Closed
    }

    /// Check if channel is challenged
    pub fn is_challenged(&self) -> bool {
        self.status == ChannelStatus::Challenged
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

    /// Convert to API response format
    pub fn to_state(&self) -> ChannelState {
        ChannelState {
            channel_id: self.channel_id.clone(),
            user: self.user.to_string(),
            aggregator: self.aggregator.to_string(),
            merchant: self.merchant.map(|m| m.to_string()),
            balance_lamports: self.balance_lamports,
            user_balance: self.user_balance,
            aggregator_balance: self.aggregator_balance,
            merchant_balance: self.merchant_balance,
            nonce: self.nonce,
            status: self.status.clone(),
            challenge_deadline: self.challenge_deadline,
            created_at: self.created_at,
            last_updated: self.last_updated,
            pda_address: self.pda_address.map(|p| p.to_string()),
            sequence_number: self.sequence_number,
        }
    }

    /// Calculate channel age in seconds
    pub fn age(&self) -> u64 {
        let now = chrono::Utc::now().timestamp();
        (now - self.created_at).max(0) as u64
    }

    /// Calculate time since last update in seconds
    pub fn time_since_last_update(&self) -> u64 {
        let now = chrono::Utc::now().timestamp();
        (now - self.last_updated).max(0) as u64
    }
}

/// Channel-specific errors
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ChannelError {
    NonceNotIncreasing { current: u64, new: u64 },
    BalanceInvariantViolation { expected: u64, actual: u64 },
    InvalidStateTransition { from: ChannelStatus, to: ChannelStatus },
    ChallengePeriodNotExpired { expires_at: i64 },
    ChannelAlreadyClosed,
    InsufficientBalance { required: u64, available: u64 },
}

impl fmt::Display for ChannelError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ChannelError::NonceNotIncreasing { current, new } => {
                write!(f, "Nonce not increasing: current {}, new {}", current, new)
            }
            ChannelError::BalanceInvariantViolation { expected, actual } => write!(
                f,
                "Balance invariant violation: expected {}, actual {}",
                expected, actual
            ),
            ChannelError::InvalidStateTransition { from, to } => {
                write!(f, "Invalid state transition: from {} to {}", from, to)
            }
            ChannelError::ChallengePeriodNotExpired { expires_at } => write!(
                f,
                "Challenge period not expired: expires at {}",
                expires_at
            ),
            ChannelError::ChannelAlreadyClosed => {
                write!(f, "Channel is already closed")
            }
            ChannelError::InsufficientBalance { required, available } => write!(
                f,
                "Insufficient balance: required {}, available {}",
                required, available
            ),
        }
    }
}

impl std::error::Error for ChannelError {}

#[cfg(test)]
mod tests {
    use super::*;
    use solana_sdk::pubkey::Pubkey;

    fn create_test_channel() -> Channel {
        let user = Pubkey::new_unique();
        let aggregator = Pubkey::new_unique();
        Channel::new(user, aggregator, 1_000_000, 86400)
    }

    #[test]
    fn test_channel_creation() {
        let channel = create_test_channel();
        assert!(channel.verify_invariant());
        assert_eq!(channel.user_balance, 1_000_000);
        assert_eq!(channel.aggregator_balance, 0);
        assert_eq!(channel.nonce, 0);
        assert!(channel.is_active());
    }

    #[test]
    fn test_state_update() {
        let mut channel = create_test_channel();

        // Valid update
        let result = channel.apply_update(900_000, 100_000, None, 1, chrono::Utc::now().timestamp());
        assert!(result.is_ok());
        assert_eq!(channel.nonce, 1);
        assert!(channel.verify_invariant());
    }

    #[test]
    fn test_nonce_must_increase() {
        let mut channel = create_test_channel();

        let result = channel.apply_update(900_000, 100_000, None, 0, chrono::Utc::now().timestamp());
        assert!(matches!(result, Err(ChannelError::NonceNotIncreasing { .. })));
    }

    #[test]
    fn test_balance_invariant() {
        let mut channel = create_test_channel();

        // Invalid update (balance doesn't sum to total)
        let result = channel.apply_update(900_000, 200_000, None, 1, chrono::Utc::now().timestamp());
        assert!(matches!(result, Err(ChannelError::BalanceInvariantViolation { .. })));
    }

    #[test]
    fn test_channel_close_flow() {
        let mut channel = create_test_channel();

        // Initiate close
        let result = channel.initiate_close(86400);
        assert!(result.is_ok());
        assert!(channel.is_closing());
        assert!(channel.challenge_deadline.is_some());

        // Try to close before challenge period expires
        let result = channel.close();
        assert!(matches!(result, Err(ChannelError::ChallengePeriodNotExpired { .. })));

        // Force close
        let result = channel.force_close();
        assert!(result.is_ok());
        assert!(channel.is_closed());
    }

    #[test]
    fn test_channel_with_merchant() {
        let user = Pubkey::new_unique();
        let aggregator = Pubkey::new_unique();
        let merchant = Pubkey::new_unique();

        let mut channel = Channel::new_with_merchant(user, aggregator, merchant, 1_000_000, 86400);
        assert!(channel.verify_invariant());

        // Apply update with merchant
        let result = channel.apply_update(700_000, 200_000, Some(100_000), 1, chrono::Utc::now().timestamp());
        assert!(result.is_ok());
        assert!(channel.verify_invariant());
    }

    #[test]
    fn test_remaining_challenge_period() {
        let mut channel = create_test_channel();
        channel.initiate_close(3600).unwrap();

        let remaining = channel.remaining_challenge_period();
        assert!(remaining.is_some());
        assert!(remaining.unwrap() > 0 && remaining.unwrap() <= 3600);
    }
}
