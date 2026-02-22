/**
 * Settle Channel Instruction
 *
 * Finalizes channel closure and distributes funds after challenge period.
 * This can only be called after the challenge deadline has passed.
 */

use anchor_lang::prelude::*;

use crate::{
    error::ChannelError,
    state::{Channel, ChannelStatus},
};

#[derive(Accounts)]
pub struct SettleChannel<'info> {
    #[account(
        mut,
        seeds = [
            b"channel",
            channel.user.as_ref(),
            channel.aggregator.as_ref(),
            &channel.nonce.to_le_bytes(),
        ],
        bump = channel.bump,
        constraint = channel.status == ChannelStatus::Closing @ ChannelError::NotInChallengePeriod
    )]
    pub channel: Account<'info, Channel>,

    /// User receiving their balance
    #[account(mut)]
    pub user: SystemAccount<'info>,

    /// Aggregator receiving their balance
    #[account(mut)]
    pub aggregator: SystemAccount<'info>,

    /// System program for transfers
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<SettleChannel>) -> Result<()> {
    let clock = Clock::get()?;

    // Read channel data first to avoid borrow conflicts
    let user_balance = ctx.accounts.channel.user_balance;
    let balance_lamports = ctx.accounts.channel.balance_lamports;
    let challenge_deadline = ctx.accounts.channel.challenge_deadline;

    // Verify challenge period has expired
    require!(
        clock.unix_timestamp >= challenge_deadline,
        ChannelError::ChallengePeriodNotExpired
    );

    // Calculate aggregator balance
    let aggregator_balance = balance_lamports - user_balance;

    // Transfer funds to user
    if user_balance > 0 {
        **ctx.accounts.channel.to_account_info().try_borrow_mut_lamports()? -= user_balance;
        **ctx.accounts.user.to_account_info().try_borrow_mut_lamports()? += user_balance;
    }

    // Transfer remaining funds to aggregator
    if aggregator_balance > 0 {
        **ctx.accounts.channel.to_account_info().try_borrow_mut_lamports()? -= aggregator_balance;
        **ctx.accounts.aggregator.to_account_info().try_borrow_mut_lamports()? += aggregator_balance;
    }

    // Mark channel as closed
    let channel = &mut ctx.accounts.channel;
    channel.status = ChannelStatus::Closed;
    channel.last_updated = clock.unix_timestamp;

    msg!(
        "Channel settled: User received={}, Aggregator received={}",
        user_balance,
        aggregator_balance
    );

    Ok(())
}
