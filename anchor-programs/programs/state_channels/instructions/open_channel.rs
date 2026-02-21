/**
 * Open Channel Instruction
 *
 * Creates a new payment channel between user and aggregator.
 * User deposits initial amount which is split based on user_percentage.
 */

use anchor_lang::prelude::*;

use crate::{
    error::ChannelError,
    state::{Channel, ChannelStatus},
};

#[derive(Accounts)]
#[instruction(amount: u64, user_percentage: u8)]
pub struct OpenChannel<'info> {
    #[account(
        init,
        payer = user,
        space = Channel::LEN,
        seeds = [
            b"channel",
            user.key().as_ref(),
            aggregator.key().as_ref(),
            &0u64.to_le_bytes(), // initial nonce is 0
        ],
        bump
    )]
    pub channel: Account<'info, Channel>,

    /// User opening the channel
    #[account(mut)]
    pub user: Signer<'info>,

    /// Aggregator (hub) managing the channel
    /// CHECK: Aggregator is validated by seeds
    #[account(
        seeds = [b"aggregator", aggregator.key().as_ref()],
        bump
    )]
    pub aggregator: UncheckedAccount<'info>,

    /// System program
    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<OpenChannel>,
    amount: u64,
    user_percentage: u8,
) -> Result<()> {
    let channel = &mut ctx.accounts.channel;
    let user = &ctx.accounts.user;
    let aggregator = &ctx.accounts.aggregator;

    // Validate amount
    require!(amount > 0, ChannelError::InvalidAmount);

    // Validate percentage
    require!(user_percentage <= 100, ChannelError::InvalidPercentage);

    // Calculate initial balances
    let user_balance = (amount as u128 * user_percentage as u128 / 100) as u64;
    let aggregator_balance = amount - user_balance;

    // Initialize channel
    channel.user = user.key();
    channel.aggregator = aggregator.key();
    channel.balance_lamports = amount;
    channel.user_balance = user_balance;
    channel.aggregator_balance = aggregator_balance;
    channel.nonce = 0;
    channel.status = ChannelStatus::Open;
    channel.challenge_deadline = 0;
    channel.created_at = Clock::get()?.unix_timestamp;
    channel.last_updated = Clock::get()?.unix_timestamp;
    channel.bump = ctx.bumps.channel;

    // Verify invariant
    require!(
        channel.verify_invariant(),
        ChannelError::BalanceInvariantBroken
    );

    msg!(
        "Channel opened: {} -> {}, Amount: {}, User %: {}",
        user.key(),
        aggregator.key(),
        amount,
        user_percentage
    );

    Ok(())
}
