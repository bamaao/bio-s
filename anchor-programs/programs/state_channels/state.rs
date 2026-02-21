/**
 * State structures for State Channels program
 */

use anchor_lang::prelude::*;

/// Channel status
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq)]
pub enum ChannelStatus {
    Opening,
    Open,
    Updating,
    Closing,
    Closed,
    Challenge,
}

impl Default for ChannelStatus {
    fn default() -> Self {
        ChannelStatus::Opening
    }
}

/// Payment channel account structure
///
/// CRITICAL INVARIANT: user_balance + aggregator_balance == balance_lamports
/// This invariant must always hold true.
#[account]
pub struct Channel {
    /// User who owns the channel
    pub user: Pubkey,

    /// Aggregator (hub) managing the channel
    pub aggregator: Pubkey,

    /// Total balance locked in the channel (in lamports)
    pub balance_lamports: u64,

    /// User's current balance (in lamports)
    pub user_balance: u64,

    /// Aggregator's current balance (in lamports)
    pub aggregator_balance: u64,

    /// Current nonce (strictly increasing)
    pub nonce: u64,

    /// Channel status
    pub status: ChannelStatus,

    /// Challenge deadline (Unix timestamp, 0 if not in challenge)
    pub challenge_deadline: i64,

    /// Channel creation timestamp
    pub created_at: i64,

    /// Last update timestamp
    pub last_updated: i64,

    /// PDA bump
    pub bump: u8,
}

impl Channel {
    /// Maximum size of Channel account
    pub const LEN: usize = 8 + // discriminator
        32 + // user
        32 + // aggregator
        8 + // balance_lamports
        8 + // user_balance
        8 + // aggregator_balance
        8 + // nonce
        1 + // status (enum)
        8 + // challenge_deadline
        8 + // created_at
        8 + // last_updated
        1;  // bump

    /// Derive PDA for channel account
    pub fn pda(user: &Pubkey, aggregator: &Pubkey, nonce: u64) -> (Pubkey, u8) {
        Pubkey::find_program_address(
            &[
                b"channel",
                user.as_ref(),
                aggregator.as_ref(),
                &nonce.to_le_bytes(),
            ],
            &crate::ID,
        )
    }

    /// Check if balance invariant holds
    pub fn verify_invariant(&self) -> bool {
        self.user_balance + self.aggregator_balance == self.balance_lamports
    }

    /// Check if channel is in valid state for operations
    pub fn is_operational(&self) -> bool {
        matches!(self.status, ChannelStatus::Open | ChannelStatus::Updating)
    }
}

/// Evidence package for dispute resolution
#[account]
pub struct Evidence {
    /// Channel this evidence belongs to
    pub channel: Pubkey,

    /// Nonce of this state
    pub nonce: u64,

    /// User's balance at this state
    pub user_balance: u64,

    /// Aggregator's balance at this state
    pub aggregator_balance: u64,

    /// User's signature (Secp256r1, 64 bytes)
    pub user_signature: [u8; 64],

    /// Aggregator's intent signature (Ed25519)
    pub aggregator_intent: Vec<u8>,

    /// Timestamp when evidence was created
    pub timestamp: i64,

    /// Whether this evidence has been used
    pub used: bool,

    /// PDA bump
    pub bump: u8,
}

impl Evidence {
    pub const LEN: usize = 8 + // discriminator
        32 + // channel
        8 + // nonce
        8 + // user_balance
        8 + // aggregator_balance
        64 + // user_signature
        4 + 64 + // aggregator_intent (max 64 bytes)
        8 + // timestamp
        1 + // used
        1;  // bump
}
