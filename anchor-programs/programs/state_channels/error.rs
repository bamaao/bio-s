/**
 * Error types for State Channels program
 */

use anchor_lang::prelude::*;

#[error_code]
pub enum ChannelError {
    #[msg("Channel already exists")]
    ChannelAlreadyExists,

    #[msg("Channel not found")]
    ChannelNotFound,

    #[msg("Channel is not open")]
    ChannelNotOpen,

    #[msg("Channel is closed")]
    ChannelClosed,

    #[msg("Channel is in challenge period")]
    ChannelInChallenge,

    #[msg("Invalid nonce")]
    InvalidNonce,

    #[msg("Nonce must increase")]
    NonceMustIncrease,

    #[msg("Balance invariant broken")]
    BalanceInvariantBroken,

    #[msg("Insufficient channel balance")]
    InsufficientBalance,

    #[msg("Invalid signature")]
    InvalidSignature,

    #[msg("Invalid user signature")]
    InvalidUserSignature,

    #[msg("Invalid aggregator signature")]
    InvalidAggregatorSignature,

    #[msg("Challenge period not expired")]
    ChallengePeriodNotExpired,

    #[msg("No challenge deadline set")]
    NoChallengeDeadline,

    #[msg("Invalid channel status for this operation")]
    InvalidChannelStatus,

    #[msg("Channel not in challenge period")]
    NotInChallengePeriod,

    #[msg("Unauthorized access")]
    Unauthorized,

    #[msg("Invalid amount")]
    InvalidAmount,

    #[msg("Invalid percentage")]
    InvalidPercentage,

    #[msg("Channel expired")]
    ChannelExpired,

    #[msg("State rollback detected")]
    StateRollback,

    #[msg("Duplicate challenge")]
    DuplicateChallenge,

    #[msg("Invalid evidence")]
    InvalidEvidence,

    #[msg("Liquidity buffer insufficient")]
    InsufficientLiquidity,
}
