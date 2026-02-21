/**
 * Challenge State Instruction
 *
 * Allows a party to submit a more recent state during challenge period.
 * This prevents state flashback attacks by allowing challenges with higher nonces.
 */

use anchor_lang::prelude::*;

use crate::{
    error::ChannelError,
    state::{Channel, ChannelStatus},
};

#[derive(Accounts)]
pub struct ChallengeState<'info> {
    #[account(
        mut,
        seeds = [
            b"channel",
            channel.user.as_ref(),
            channel.aggregator.as_ref(),
            &channel.nonce.to_le_bytes(),
        ],
        bump = channel.bump,
        constraint = matches!(channel.status, ChannelStatus::Closing | ChannelStatus::Challenge)
            @ ChannelError::NotInChallengePeriod
    )]
    pub channel: Account<'info, Channel>,

    /// User or aggregator submitting challenge
    #[account(
        constraint = authority.key() == channel.user || authority.key() == channel.aggregator
        @ ChannelError::Unauthorized
    )]
    pub authority: Signer<'info>,
}

pub fn handler(
    ctx: Context<ChallengeState>,
    nonce: u64,
    user_balance: u64,
    aggregator_balance: u64,
    _user_signature: Vec<u8>,
    _aggregator_signature: Vec<u8>,
) -> Result<()> {
    let channel = &mut ctx.accounts.channel;
    let clock = Clock::get()?;

    // Verify still within challenge period
    require!(
        clock.unix_timestamp < channel.challenge_deadline,
        ChannelError::ChallengePeriodNotExpired
    );

    // Challenging nonce must be higher
    require!(nonce > channel.nonce, ChannelError::NonceMustIncrease);

    // Verify balance invariant
    let total_balance = user_balance + aggregator_balance;
    require!(
        total_balance == channel.balance_lamports,
        ChannelError::BalanceInvariantBroken
    );

    // Update to challenged state
    channel.nonce = nonce;
    channel.user_balance = user_balance;
    channel.aggregator_balance = aggregator_balance;
    channel.status = ChannelStatus::Challenge;
    channel.last_updated = clock.unix_timestamp;

    // Verify invariant
    require!(
        channel.verify_invariant(),
        ChannelError::BalanceInvariantBroken
    );

    msg!(
        "State challenged: New nonce={}, User={}, Aggregator={}",
        nonce,
        user_balance,
        aggregator_balance
    );

    Ok(())
}
