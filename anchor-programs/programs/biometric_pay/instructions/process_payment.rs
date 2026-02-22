/**
 * Process Payment Instruction
 *
 * Verifies Secp256r1 signature and transfers USDC from user to recipient
 */

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::{
    error::BioPayError,
    state::User,
    util::{verify_secp256r1_signature, verify_payment_message, should_reset_daily_limit},
};

#[derive(Accounts)]
pub struct ProcessPayment<'info> {
    #[account(
        seeds = [b"user", user_authority.key().as_ref()],
        bump = user.bump,
        has_one = authority,
        constraint = user.enabled @ BioPayError::UserDisabled
    )]
    pub user: Account<'info, User>,

    /// User authority (must match stored authority)
    /// CHECK: This is verified by has_one constraint above
    pub user_authority: UncheckedAccount<'info>,

    /// User's USDC token account
    #[account(
        mut,
        constraint = user_token_account.mint == usdc_mint.key() @ BioPayError::InvalidTokenMint
    )]
    pub user_token_account: Account<'info, TokenAccount>,

    /// Recipient's USDC token account
    #[account(
        mut,
        constraint = recipient_token_account.mint == usdc_mint.key() @ BioPayError::InvalidTokenMint
    )]
    pub recipient_token_account: Account<'info, TokenAccount>,

    /// USDC mint
    pub usdc_mint: Account<'info, Mint>,

    /// Token program
    pub token_program: Program<'info, Token>,

    /// Authority for the payment
    pub authority: Signer<'info>,
}

pub fn handler(
    ctx: Context<ProcessPayment>,
    amount: u64,
    signature_r: [u8; 32],
    signature_s: [u8; 32],
    recovery_id: u8,
    message_hash: [u8; 32],
) -> Result<()> {
    let user = &mut ctx.accounts.user;

    // Validate amount
    require!(amount > 0, BioPayError::InvalidAmount);

    // Check recovery_id is valid (must be 0 or 1)
    require!(recovery_id <= 1, BioPayError::InvalidRecoveryId);

    // Verify user has sufficient balance
    require!(
        ctx.accounts.user_token_account.amount >= amount,
        BioPayError::InsufficientBalance
    );

    // Check and reset daily limit if needed
    if user.last_payment_timestamp > 0 && should_reset_daily_limit(user.last_payment_timestamp)? {
        user.daily_amount_paid = 0;
    }

    // Check daily limit
    if user.max_daily_amount > 0 {
        require!(
            user.daily_amount_paid + amount <= user.max_daily_amount,
            BioPayError::DailyLimitExceeded
        );
    }

    // Create payment message for verification
    let payment_message = [
        ctx.accounts.user_token_account.key().as_ref(),
        ctx.accounts.recipient_token_account.key().as_ref(),
        &amount.to_le_bytes(),
        &user.last_payment_timestamp.to_le_bytes(),
    ].concat();

    // Verify Secp256r1 signature
    verify_secp256r1_signature(
        &user.secp256r1_public_key,
        &signature_r,
        &signature_s,
        &payment_message,
    )?;

    // Transfer USDC
    let transfer_instruction = Transfer {
        from: ctx.accounts.user_token_account.to_account_info(),
        to: ctx.accounts.recipient_token_account.to_account_info(),
        authority: ctx.accounts.authority.to_account_info(),
    };

    let cpi_ctx = CpiContext::new(
        ctx.accounts.token_program.to_account_info(),
        transfer_instruction,
    );

    token::transfer(cpi_ctx, amount)?;

    // Update user stats
    user.daily_amount_paid += amount;
    user.last_payment_timestamp = Clock::get()?.unix_timestamp;

    msg!(
        "Payment processed: {} -> {}, Amount: {}",
        ctx.accounts.user_token_account.key(),
        ctx.accounts.recipient_token_account.key(),
        amount
    );

    Ok(())
}
