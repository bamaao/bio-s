/**
 * Biometric Pay - Solana Smart Contract
 *
 * Handles biometric payment processing with Secp256r1 signature verification.
 * Integrates with Octane for gasless transactions.
 */

use anchor_lang::prelude::*;

pub mod error;
pub mod instructions;
pub mod state;
pub mod util;

use instructions::*;
pub use state::*;

declare_id!("BioPaymentProgram1111111111111111111111111111");

#[program]
pub mod biometric_pay {
    use super::*;

    /// Initialize a user account
    pub fn initialize_user(
        ctx: Context<InitializeUser>,
        name: String,
    ) -> Result<()> {
        instructions::initialize_user::handler(ctx, name)
    }

    /// Process a biometric payment
    ///
    /// This instruction verifies a Secp256r1 signature (from Passkey/WebAuthn)
    /// and transfers USDC from user to recipient.
    ///
    /// # Arguments
    /// * `ctx` - Transaction context
    /// * `amount` - Payment amount in smallest units (6 decimals for USDC)
    /// * `signature_r` - R component of Secp256r1 signature (32 bytes)
    /// * `signature_s` - S component of Secp256r1 signature (32 bytes)
    /// * `recovery_id` - Recovery ID for signature verification (0 or 1)
    /// * `message_hash` - Hash of the signed message
    pub fn process_payment(
        ctx: Context<ProcessPayment>,
        amount: u64,
        signature_r: [u8; 32],
        signature_s: [u8; 32],
        recovery_id: u8,
        message_hash: [u8; 32],
    ) -> Result<()> {
        instructions::process_payment::handler(
            ctx,
            amount,
            signature_r,
            signature_s,
            recovery_id,
            message_hash,
        )
    }

    /// Verify a Secp256r1 signature
    ///
    /// This is a standalone instruction for signature verification,
    /// useful for testing and off-chain verification
    pub fn verify_signature(
        ctx: Context<VerifySignature>,
        public_key: [u8; 64],
        signature_r: [u8; 32],
        signature_s: [u8; 32],
        message: Vec<u8>,
    ) -> Result<()> {
        instructions::verify_signature::handler(
            ctx,
            public_key,
            signature_r,
            signature_s,
            message,
        )
    }

    /// Update user account settings
    pub fn update_user_settings(
        ctx: Context<UpdateUserSettings>,
        max_daily_amount: Option<u64>,
        enabled: Option<bool>,
    ) -> Result<()> {
        instructions::update_user_settings::handler(
            ctx,
            max_daily_amount,
            enabled,
        )
    }
}
