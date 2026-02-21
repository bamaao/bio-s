/**
 * Close Channel Instruction
 *
 * Initiates channel closing and starts the challenge period.
 * During challenge period, either party can submit a more recent state.
 */

use anchor_lang::prelude::*;

use crate::{
    error::ChannelError,
    state::{Channel, ChannelStatus},
};

const CHALLENGE_PERIOD_SECONDS: i64 = 24 * 60 * 60; // 24 hours

#[derive(Accounts)]
pub struct CloseChannel<'info> {
    #[account(
        mut,
        seeds = [
            b"channel",
            channel.user.as_ref(),
            channel.aggregator.as_ref(),
            &channel.nonce.to_le_bytes(),
        ],
        bump = channel.bump,
        constraint = channel.is_operational() @ ChannelError::ChannelNotOpen
    )]
    pub channel: Account<'info, Channel>,

    /// User or aggregator initiating close
    #[account(
        constraint = authority.key() == channel.user || authority.key() == channel.aggregator
        @ ChannelError::Unauthorized
    )]
    pub authority: Signer<'info>,
}

pub fn handler(ctx: Context<CloseChannel>) -> Result<()> {
    let channel = &mut ctx.accounts.channel;
    let clock = Clock::get()?;

    // Update channel status
    channel.status = ChannelStatus::Closing;
    channel.challenge_deadline = clock.unix_timestamp + CHALLENGE_PERIOD_SECONDS;
    channel.last_updated = clock.unix_timestamp;

    msg!(
        "Channel closing initiated: Challenge deadline={}",
        channel.challenge_deadline
    );

    Ok(())
}
