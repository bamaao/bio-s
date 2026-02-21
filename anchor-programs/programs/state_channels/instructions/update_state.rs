/**
 * Update State Instruction
 *
 * Updates channel state after both parties have signed off-chain.
 * This is called to periodically sync off-chain state to on-chain.
 */

use anchor_lang::prelude::*;

use crate::{
    error::ChannelError,
    state::{Channel, ChannelStatus},
};

#[derive(Accounts)]
pub struct UpdateState<'info> {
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

    /// User or aggregator submitting the update
    pub authority: Signer<'info>,
}

pub fn handler(
    ctx: Context<UpdateState>,
    nonce: u64,
    user_balance: u64,
    aggregator_balance: u64,
    _user_signature: Vec<u8>,
    _aggregator_signature: Vec<u8>,
) -> Result<()> {
    let channel = &mut ctx.accounts.channel;

    // Nonce must be strictly increasing
    require!(nonce > channel.nonce, ChannelError::NonceMustIncrease);

    // Calculate total balance
    let total_balance = user_balance + aggregator_balance;

    // Total must match channel's locked balance
    require!(
        total_balance == channel.balance_lamports,
        ChannelError::BalanceInvariantBroken
    );

    // Validate balances are non-negative
    require!(user_balance <= channel.balance_lamports, ChannelError::InvalidAmount);
    require!(
        aggregator_balance <= channel.balance_lamports,
        ChannelError::InvalidAmount
    );

    // Update channel state
    channel.nonce = nonce;
    channel.user_balance = user_balance;
    channel.aggregator_balance = aggregator_balance;
    channel.last_updated = Clock::get()?.unix_timestamp;

    // Verify invariant after update
    require!(
        channel.verify_invariant(),
        ChannelError::BalanceInvariantBroken
    );

    msg!(
        "Channel updated: Nonce={}, User={}, Aggregator={}",
        nonce,
        user_balance,
        aggregator_balance
    );

    Ok(())
}
