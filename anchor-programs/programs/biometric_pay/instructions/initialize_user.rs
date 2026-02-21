/**
 * Initialize User Instruction
 *
 * Creates a new user account with Secp256r1 public key
 */

use anchor_lang::prelude::*;

use crate::{
    error::BioPayError,
    state::User,
    util::is_valid_secp256r1_public_key,
};

#[derive(Accounts)]
#[instruction(name: String)]
pub struct InitializeUser<'info> {
    #[account(
        init,
        payer = payer,
        space = User::LEN,
        seeds = [
            b"user",
            payer.key().as_ref()
        ],
        bump
    )]
    pub user: Account<'info, User>,

    #[account(mut)]
    pub payer: Signer<'info>,

    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<InitializeUser>,
    name: String,
) -> Result<()> {
    let user = &mut ctx.accounts.user;
    let payer = &ctx.accounts.payer;

    // Validate name length
    require!(name.len() <= 32, BioPayError::InvalidAmount);

    // For now, store a placeholder public key
    // In production, this would be provided as an instruction argument
    let secp256r1_public_key = [0u8; 64];

    // Validate public key format
    require!(
        is_valid_secp256r1_public_key(&secp256r1_public_key),
        BioPayError::InvalidPublicKey
    );

    user.authority = payer.key();
    user.secp256r1_public_key = secp256r1_public_key;
    user.name = name;
    user.max_daily_amount = 0; // 0 = unlimited
    user.daily_amount_paid = 0;
    user.last_payment_timestamp = 0;
    user.enabled = true;
    user.bump = ctx.bumps.user;

    msg!("User initialized: {}", payer.key());
    Ok(())
}
