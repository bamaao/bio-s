use crate::api::CryptoError;
use solana_sdk::{
    pubkey::Pubkey as SolanaPubkey,
    signature::{Keypair, Signature, Signer},
};
use std::str::FromStr;

/// Ed25519 signer for aggregator operations
///
/// The aggregator uses Ed25519 (Solana's native signature scheme) to sign
/// state updates and other operations.
#[derive(Debug)]
pub struct Ed25519Signer {
    keypair: Keypair,
}

impl Ed25519Signer {
    /// Create a new random Ed25519 signer
    pub fn new() -> Self {
        let keypair = Keypair::new();
        Self { keypair }
    }

    /// Create signer from bytes
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, CryptoError> {
        let keypair = Keypair::from_bytes(bytes)
            .map_err(|e| CryptoError::InvalidKeypair(format!("Invalid keypair: {}", e)))?;

        Ok(Self { keypair })
    }

    /// Create signer from base64-encoded keypair
    pub fn from_base64(encoded: &str) -> Result<Self, CryptoError> {
        use base64::Engine;

        let bytes = base64::engine::general_purpose::STANDARD
            .decode(encoded)
            .map_err(|e| CryptoError::Base64Error(e.to_string()))?;

        Self::from_bytes(&bytes)
    }

    /// Sign a message
    pub fn sign(&self, message: &[u8]) -> Result<String, CryptoError> {
        use base64::Engine;
        let signature = self.keypair.sign_message(message);
        Ok(base64::engine::general_purpose::STANDARD.encode(signature.as_ref()))
    }

    /// Get the public key as Solana pubkey
    pub fn pubkey(&self) -> SolanaPubkey {
        Signer::pubkey(&self.keypair)
    }

    /// Get the public key as base58 string (Solana format)
    pub fn pubkey_as_base58(&self) -> String {
        self.pubkey().to_string()
    }

    /// Export keypair as bytes
    pub fn to_bytes(&self) -> Vec<u8> {
        self.keypair.to_bytes().to_vec()
    }

    /// Export keypair as base64
    pub fn to_base64(&self) -> String {
        use base64::Engine;
        base64::engine::general_purpose::STANDARD.encode(self.to_bytes())
    }
}

impl Default for Ed25519Signer {
    fn default() -> Self {
        Self::new()
    }
}

impl Clone for Ed25519Signer {
    fn clone(&self) -> Self {
        Self::from_bytes(&self.keypair.to_bytes()).unwrap()
    }
}

/// Ed25519 verifier
pub struct Ed25519Verifier;

impl Ed25519Verifier {
    /// Verify an Ed25519 signature
    pub fn verify(
        pubkey: &SolanaPubkey,
        message: &[u8],
        signature_b64: &str,
    ) -> Result<(), CryptoError> {
        use base64::Engine;

        let sig_bytes = base64::engine::general_purpose::STANDARD
            .decode(signature_b64)
            .map_err(|e| CryptoError::Base64Error(e.to_string()))?;

        let signature = Signature::try_from(sig_bytes.as_slice())
            .map_err(|_| CryptoError::InvalidSignatureFormat("Invalid signature".to_string()))?;

        // Verify using Solana's signature verify method
        let result = signature.verify(&pubkey.to_bytes(), message);
        if !result {
            return Err(CryptoError::VerificationFailed("Signature verification failed".to_string()));
        }

        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_sign_and_verify() {
        let signer = Ed25519Signer::new();
        let pubkey = signer.pubkey();
        let message = b"test message";

        let signature = signer.sign(message).unwrap();

        let result = Ed25519Verifier::verify(&pubkey, message, &signature);
        assert!(result.is_ok());
    }

    #[test]
    fn test_wrong_message_fails() {
        let signer = Ed25519Signer::new();
        let pubkey = signer.pubkey();
        let message = b"test message";

        let signature = signer.sign(message).unwrap();

        let result = Ed25519Verifier::verify(&pubkey, b"different message", &signature);
        assert!(result.is_err());
    }

    #[test]
    fn test_keypair_serialization() {
        let signer1 = Ed25519Signer::new();

        let bytes = signer1.to_bytes();
        let signer2 = Ed25519Signer::from_bytes(&bytes).unwrap();

        assert_eq!(signer1.pubkey(), signer2.pubkey());
    }

    #[test]
    fn test_base64_roundtrip() {
        let signer1 = Ed25519Signer::new();

        let base64 = signer1.to_base64();
        let signer2 = Ed25519Signer::from_base64(&base64).unwrap();

        assert_eq!(signer1.pubkey(), signer2.pubkey());
    }

    #[test]
    fn test_pubkey_as_base58() {
        let signer = Ed25519Signer::new();
        let base58 = signer.pubkey_as_base58();

        let decoded = bs58::decode(&base58).into_vec().unwrap();
        assert_eq!(decoded.len(), 32);

        let pubkey = SolanaPubkey::from_str(&base58).unwrap();
        assert_eq!(pubkey, signer.pubkey());
    }
}
