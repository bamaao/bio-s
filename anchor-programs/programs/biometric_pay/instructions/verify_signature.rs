/**
 * Verify Signature Instruction
 *
 * Standalone signature verification for testing
 */

use anchor_lang::prelude::*;

use crate::{
    error::BioPayError,
    util::verify_secp256r1_signature,
    util::is_valid_secp256r1_public_key,
};

#[derive(Accounts)]
pub struct VerifySignature<'info> {
    /// Authority (signer pays for the verification)
    pub authority: Signer<'info>,
}

pub fn handler(
    _ctx: Context<VerifySignature>,
    public_key: [u8; 64],
    signature_r: [u8; 32],
    signature_s: [u8; 32],
    message: Vec<u8>,
) -> Result<()> {
    // Validate public key format
    require!(
        is_valid_secp256r1_public_key(&public_key),
        BioPayError::InvalidPublicKey
    );

    // Verify the signature
    verify_secp256r1_signature(
        &public_key,
        &signature_r,
        &signature_s,
        &message,
    )?;

    msg!("Signature verified successfully");
    Ok(())
}
