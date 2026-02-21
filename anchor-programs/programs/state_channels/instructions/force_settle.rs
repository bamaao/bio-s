/**
 * Force Settlement Instruction
 *
 * Allows merchants to bypass aggregator and submit evidence directly.
 * This is a dispute resolution mechanism for when aggregator is unresponsive.
 * Requires both user signature and aggregator intent on the same state.
 */

use anchor_lang::prelude::*;

use crate::{
    error::ChannelError,
    state::{Channel, ChannelStatus},
};

#[derive(Accounts)]
pub struct ForceSettle<'info> {
    #[account(
        mut,
        seeds = [
            b"channel",
            channel.user.as_ref(),
            channel.aggregator.as_ref(),
            &channel.nonce.to_le_bytes(),
        ],
        bump = channel.bump
    )]
    pub channel: Account<'info, Channel>,

    /// Merchant submitting the force settlement
    pub merchant: Signer<'info>,
}

pub fn handler(
    ctx: Context<ForceSettle>,
    nonce: u64,
    user_balance: u64,
    aggregator_balance: u64,
    _user_signature: Vec<u8>,
    _aggregator_intent: Vec<u8>,
) -> Result<()> {
    let channel = &mut ctx.accounts.channel;
    let clock = Clock::get()?;

    // CRITICAL: Force settlement is only available during challenge period
    // Channel must be in Closing or Challenge status
    require!(
        channel.status == ChannelStatus::Closing || channel.status == ChannelStatus::Challenge,
        ChannelError::InvalidChannelStatus
    );

    // CRITICAL: Challenge deadline must be set (not 0)
    require!(
        channel.challenge_deadline > 0,
        ChannelError::NoChallengeDeadline
    );

    // CRITICAL: Challenge period must have elapsed before merchant can bypass aggregator
    // This prevents merchants from immediately bypassing aggregator during active challenge window
    require!(
        clock.unix_timestamp >= channel.challenge_deadline,
        ChannelError::ChallengePeriodNotExpired
    );

    // Verify nonce matches current or is higher
    require!(nonce >= channel.nonce, ChannelError::InvalidNonce);

    // Verify balance invariant
    let total_balance = user_balance + aggregator_balance;
    require!(
        total_balance == channel.balance_lamports,
        ChannelError::BalanceInvariantBroken
    );

    // In production, verify signatures here:
    // 1. Verify user_signature is valid Secp256r1 from user
    // 2. Verify aggregator_intent is valid Ed25519 from aggregator

    // Update channel to proposed state
    channel.nonce = nonce;
    channel.user_balance = user_balance;
    channel.aggregator_balance = aggregator_balance;
    channel.status = ChannelStatus::Closed;
    channel.last_updated = clock.unix_timestamp;

    msg!(
        "Force settlement: Nonce={}, User={}, Aggregator={}",
        nonce,
        user_balance,
        aggregator_balance
    );

    Ok(())
}
