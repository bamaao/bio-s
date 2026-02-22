use crate::api::CryptoError;
use solana_sdk::pubkey::Pubkey;
use std::str::FromStr;

/// PDA (Program Derived Address) derivation utilities
///
/// PDAs are used to create deterministic addresses that are controlled by a program
/// rather than a private key. This is essential for the state channel program.
pub struct PdaDeriver;

impl PdaDeriver {
    /// Derive a channel PDA from user, aggregator, and nonce
    ///
    /// This matches the Anchor implementation:
    /// ```ignore
    /// pub fn channel(user: Pubkey, aggregator: Pubkey, nonce: u64) -> Pubkey {
    ///     Pubkey::find_program_address(
    ///         &[
    ///             b"channel",
    ///             user.as_ref(),
    ///             aggregator.as_ref(),
    ///             &nonce.to_le_bytes()[..],
    ///         ],
    ///         &program_id,
    ///     ).0
    /// }
    /// ```
    ///
    /// # Arguments
    /// * `program_id` - The state channel program ID
    /// * `user` - User's public key
    /// * `aggregator` - Aggregator's public key
    /// * `nonce` - Channel nonce
    ///
    /// # Returns
    /// Tuple of (PDA address, bump seed)
    pub fn derive_channel_pda(
        program_id: &Pubkey,
        user: &Pubkey,
        aggregator: &Pubkey,
        nonce: u64,
    ) -> (Pubkey, u8) {
        Pubkey::find_program_address(
            &[
                b"channel",
                user.as_ref(),
                aggregator.as_ref(),
                &nonce.to_le_bytes()[..],
            ],
            program_id,
        )
    }

    /// Derive a merchant state PDA
    pub fn derive_merchant_state_pda(
        program_id: &Pubkey,
        merchant: &Pubkey,
    ) -> (Pubkey, u8) {
        Pubkey::find_program_address(&[b"merchant", merchant.as_ref()], program_id)
    }

    /// Derive aggregator config PDA
    pub fn derive_aggregator_config_pda(
        program_id: &Pubkey,
        aggregator: &Pubkey,
    ) -> (Pubkey, u8) {
        Pubkey::find_program_address(&[b"config", aggregator.as_ref()], program_id)
    }

    /// Derive a channel PDA with custom seeds
    ///
    /// Useful for testing or custom program implementations
    pub fn derive_pda(
        program_id: &Pubkey,
        seeds: &[&[u8]],
    ) -> (Pubkey, u8) {
        Pubkey::find_program_address(seeds, program_id)
    }

    /// Verify that a pubkey is a valid PDA
    ///
    /// # Returns
    /// true if the address is a PDA (off-curve), false otherwise
    pub fn is_pda(pubkey: &Pubkey) -> bool {
        // PDAs are not on the ed25519 curve
        // Use Solana SDK's is_on_curve check
        !pubkey.is_on_curve()
    }

    /// Parse a pubkey from base58 string
    pub fn parse_pubkey(pubkey_str: &str) -> Result<Pubkey, CryptoError> {
        Pubkey::from_str(pubkey_str)
            .map_err(|e| CryptoError::InvalidPublicKey(format!("Invalid pubkey: {}", e)))
    }

    /// Create a PDA from a string seed (useful for testing)
    pub fn create_pda_from_seed(
        program_id: &Pubkey,
        seed: &str,
    ) -> Result<(Pubkey, u8), CryptoError> {
        let (pda, bump) = Pubkey::find_program_address(&[seed.as_bytes()], program_id);
        Ok((pda, bump))
    }
}

/// PDA derivation error
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PdaError {
    InvalidSeed,
    InvalidProgramId,
    DerivationFailed,
}

impl std::fmt::Display for PdaError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            PdaError::InvalidSeed => write!(f, "Invalid seed for PDA derivation"),
            PdaError::InvalidProgramId => write!(f, "Invalid program ID"),
            PdaError::DerivationFailed => write!(f, "PDA derivation failed"),
        }
    }
}

impl std::error::Error for PdaError {}

#[cfg(test)]
mod tests {
    use super::*;

    const TEST_PROGRAM_ID: &str = "StateCh1nProgram111111111111111111111111111";

    #[test]
    fn test_derive_channel_pda() {
        let program_id = Pubkey::from_str(TEST_PROGRAM_ID).unwrap();
        let user = Pubkey::new_unique();
        let aggregator = Pubkey::new_unique();

        let (pda, bump) = PdaDeriver::derive_channel_pda(&program_id, &user, &aggregator, 0);

        // PDA should be off-curve
        assert!(PdaDeriver::is_pda(&pda));

        // Bump should be valid (1-255)
        assert!(bump > 0);
    }

    #[test]
    fn test_derive_merchant_state_pda() {
        let program_id = Pubkey::from_str(TEST_PROGRAM_ID).unwrap();
        let merchant = Pubkey::new_unique();

        let (pda, bump) = PdaDeriver::derive_merchant_state_pda(&program_id, &merchant);

        assert!(PdaDeriver::is_pda(&pda));
        assert!(bump > 0);
    }

    #[test]
    fn test_pda_deterministic() {
        let program_id = Pubkey::from_str(TEST_PROGRAM_ID).unwrap();
        let user = Pubkey::new_unique();
        let aggregator = Pubkey::new_unique();

        let (pda1, bump1) = PdaDeriver::derive_channel_pda(&program_id, &user, &aggregator, 0);
        let (pda2, bump2) = PdaDeriver::derive_channel_pda(&program_id, &user, &aggregator, 0);

        // Same inputs should produce same PDA
        assert_eq!(pda1, pda2);
        assert_eq!(bump1, bump2);
    }

    #[test]
    fn test_pda_different_nonce() {
        let program_id = Pubkey::from_str(TEST_PROGRAM_ID).unwrap();
        let user = Pubkey::new_unique();
        let aggregator = Pubkey::new_unique();

        let (pda1, _) = PdaDeriver::derive_channel_pda(&program_id, &user, &aggregator, 0);
        let (pda2, _) = PdaDeriver::derive_channel_pda(&program_id, &user, &aggregator, 1);

        // Different nonces should produce different PDAs
        assert_ne!(pda1, pda2);
    }

    #[test]
    fn test_pda_different_participants() {
        let program_id = Pubkey::from_str(TEST_PROGRAM_ID).unwrap();
        let user = Pubkey::new_unique();
        let aggregator1 = Pubkey::new_unique();
        let aggregator2 = Pubkey::new_unique();

        let (pda1, _) = PdaDeriver::derive_channel_pda(&program_id, &user, &aggregator1, 0);
        let (pda2, _) = PdaDeriver::derive_channel_pda(&program_id, &user, &aggregator2, 0);

        // Different aggregators should produce different PDAs
        assert_ne!(pda1, pda2);
    }

    #[test]
    fn test_parse_pubkey() {
        let pubkey_str = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
        let result = PdaDeriver::parse_pubkey(pubkey_str);
        assert!(result.is_ok());
    }

    #[test]
    fn test_parse_invalid_pubkey() {
        let result = PdaDeriver::parse_pubkey("invalid!@#$%");
        assert!(result.is_err());
    }

    #[test]
    fn test_is_pda() {
        // Normal key should return false
        let normal_key = Pubkey::new_unique();
        assert!(!PdaDeriver::is_pda(&normal_key));

        // PDA should return true
        let program_id = Pubkey::from_str(TEST_PROGRAM_ID).unwrap();
        let user = Pubkey::new_unique();
        let aggregator = Pubkey::new_unique();
        let (pda, _) = PdaDeriver::derive_channel_pda(&program_id, &user, &aggregator, 0);
        assert!(PdaDeriver::is_pda(&pda));
    }

    #[test]
    fn test_create_pda_from_seed() {
        let program_id = Pubkey::from_str(TEST_PROGRAM_ID).unwrap();

        let result = PdaDeriver::create_pda_from_seed(&program_id, "test_seed");
        assert!(result.is_ok());

        let (pda, bump) = result.unwrap();
        assert!(PdaDeriver::is_pda(&pda));
        assert!(bump > 0);
    }
}
