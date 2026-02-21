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
    let channel = &mut ctx.accounts.channel;
    let clock = Clock::get()?;

    // Verify challenge period has expired
    require!(
        clock.unix_timestamp >= channel.challenge_deadline,
        ChannelError::ChallengePeriodNotExpired
    );

    // Transfer funds to user
    if channel.user_balance > 0 {
        **ctx.accounts.channel.to_account_info().try_borrow_mut_lamports()? -= channel.user_balance;
        **ctx.accounts.user.to_account_info().try_borrow_mut_lamports()? += channel.user_balance;
    }

    // Transfer remaining funds to aggregator
    let aggregator_balance = channel.balance_lamports - channel.user_balance;
    if aggregator_balance > 0 {
        **ctx.accounts.channel.to_account_info().try_borrow_mut_lamports()? -= aggregator_balance;
        **ctx.accounts.aggregator.to_account_info().try_borrow_mut_lamports()? += aggregator_balance;
    }

    // Mark channel as closed
    channel.status = ChannelStatus::Closed;
    channel.last_updated = clock.unix_timestamp;

    msg!(
        "Channel settled: User received={}, Aggregator received={}",
        channel.user_balance,
        aggregator_balance
    );

    Ok(())
}
