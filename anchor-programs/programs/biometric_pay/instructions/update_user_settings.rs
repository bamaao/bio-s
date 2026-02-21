/**
 * Update User Settings Instruction
 *
 * Allows user to modify their account settings
 */

use anchor_lang::prelude::*;

use crate::{
    error::BioPayError,
    state::User,
};

#[derive(Accounts)]
pub struct UpdateUserSettings<'info> {
    #[account(
        mut,
        seeds = [b"user", user.authority.as_ref()],
        bump = user.bump,
        has_one = authority
    )]
    pub user: Account<'info, User>,

    pub authority: Signer<'info>,
}

pub fn handler(
    ctx: Context<UpdateUserSettings>,
    max_daily_amount: Option<u64>,
    enabled: Option<bool>,
) -> Result<()> {
    let user = &mut ctx.accounts.user;

    // Update max_daily_amount if provided
    if let Some(amount) = max_daily_amount {
        user.max_daily_amount = amount;
        msg!("Updated max_daily_amount to: {}", amount);
    }

    // Update enabled status if provided
    if let Some(enabled_flag) = enabled {
        user.enabled = enabled_flag;
        msg!("Updated enabled status to: {}", enabled_flag);
    }

    Ok(())
}
