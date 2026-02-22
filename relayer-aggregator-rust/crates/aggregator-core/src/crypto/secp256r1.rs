use crate::api::CryptoError;
use crate::crypto::sig_converter::convert_base64_der_to_rs;
use base64::Engine;
use p256::ecdsa::signature::{Signature as SignatureTrait, Signer, Verifier as _};
use p256::ecdsa::{Signature, SigningKey, VerifyingKey};
use solana_sdk::pubkey::Pubkey;
use std::str::FromStr;

/// Secp256r1 (P-256) signature verifier
///
/// This verifier handles signatures from hardware biometric devices (Secure Enclave, TEE).
/// These devices typically produce DER-encoded signatures which must be converted to
/// raw R||S format for verification.
#[derive(Debug, Clone)]
pub struct Secp256r1Verifier;

impl Secp256r1Verifier {
    /// Verify a Secp256r1 signature
    ///
    /// # Arguments
    /// * `user_pubkey` - User's Solana public key (contains the x-coordinate of Secp256r1 key)
    /// * `message` - Message that was signed
    /// * `signature_b64` - Base64-encoded DER signature
    ///
    /// # Returns
    /// Ok(()) if signature is valid, Err(CryptoError) otherwise
    ///
    /// # Process
    /// 1. Decode base64 signature
    /// 2. Convert DER to raw R||S format (64 bytes)
    /// 3. Try both possible y-coordinates (even and odd) for verification
    /// 4. Verify signature against message
    pub fn verify(
        user_pubkey: &Pubkey,
        message: &[u8],
        signature_b64: &str,
    ) -> Result<(), CryptoError> {
        // Step 1: Decode base64 signature
        let signature_raw = convert_base64_der_to_rs(signature_b64)?;

        // Step 2: Create signature object from raw bytes
        let signature_bytes: [u8; 64] = signature_raw.try_into()
            .map_err(|_| CryptoError::InvalidSignatureFormat("Signature must be 64 bytes".to_string()))?;
        let signature = Signature::from_bytes(&signature_bytes)
            .map_err(|e| CryptoError::InvalidSignatureFormat(e.to_string()))?;

        // Step 3: Try both possible y-coordinates for the public key
        let bytes = user_pubkey.as_ref();
        let mut compressed_key = [0u8; 33];
        compressed_key[1..].copy_from_slice(bytes);

        // Try even y-coordinate (0x02)
        compressed_key[0] = 0x02;
        if let Ok(verifying_key) = VerifyingKey::from_sec1_bytes(&compressed_key) {
            if verifying_key.verify(message, &signature).is_ok() {
                return Ok(());
            }
        }

        // Try odd y-coordinate (0x03)
        compressed_key[0] = 0x03;
        if let Ok(verifying_key) = VerifyingKey::from_sec1_bytes(&compressed_key) {
            if verifying_key.verify(message, &signature).is_ok() {
                return Ok(());
            }
        }

        Err(CryptoError::VerificationFailed("Signature verification failed with both y-coordinates".to_string()))
    }

    /// Extract Secp256r1 verifying key from Solana pubkey
    ///
    /// Solana pubkeys are 32 bytes. We try both possible y-coordinates
    /// (even and odd) since only x is stored.
    ///
    /// # Arguments
    /// * `pubkey` - Solana public key
    ///
    /// # Returns
    /// Secp256r1 verifying key
    fn extract_verifying_key(pubkey: &Pubkey) -> Result<VerifyingKey, CryptoError> {
        let bytes = pubkey.as_ref();

        // Build compressed key - try even y first (0x02), then odd (0x03)
        let mut compressed_key = [0u8; 33];
        compressed_key[1..].copy_from_slice(bytes);

        // Try even y-coordinate
        compressed_key[0] = 0x02;
        if let Ok(key) = VerifyingKey::from_sec1_bytes(&compressed_key) {
            return Ok(key);
        }

        // Try odd y-coordinate
        compressed_key[0] = 0x03;
        VerifyingKey::from_sec1_bytes(&compressed_key).map_err(|e| {
            CryptoError::InvalidPublicKey(format!(
                "Failed to extract verifying key: {}",
                e
            ))
        })
    }

    /// Verify signature using raw 64-byte signature (R||S format)
    ///
    /// This is useful when you already have the signature in raw format.
    ///
    /// # Arguments
    /// * `user_pubkey` - User's Solana public key
    /// * `message` - Message that was signed
    /// * `signature_raw` - 64-byte raw signature (R || S)
    pub fn verify_raw(
        user_pubkey: &Pubkey,
        message: &[u8],
        signature_raw: &[u8; 64],
    ) -> Result<(), CryptoError> {
        let signature = Signature::from_bytes(signature_raw)
            .map_err(|e| CryptoError::InvalidSignatureFormat(e.to_string()))?;

        // Try both possible y-coordinates for the public key
        let bytes = user_pubkey.as_ref();
        let mut compressed_key = [0u8; 33];
        compressed_key[1..].copy_from_slice(bytes);

        // Try even y-coordinate (0x02)
        compressed_key[0] = 0x02;
        if let Ok(verifying_key) = VerifyingKey::from_sec1_bytes(&compressed_key) {
            if verifying_key.verify(message, &signature).is_ok() {
                return Ok(());
            }
        }

        // Try odd y-coordinate (0x03)
        compressed_key[0] = 0x03;
        if let Ok(verifying_key) = VerifyingKey::from_sec1_bytes(&compressed_key) {
            if verifying_key.verify(message, &signature).is_ok() {
                return Ok(());
            }
        }

        Err(CryptoError::VerificationFailed("Signature verification failed with both y-coordinates".to_string()))
    }

    /// Verify batch of signatures efficiently
    ///
    /// # Arguments
    /// * `verifications` - Iterator of (pubkey, message, signature) tuples
    ///
    /// # Returns
    /// Vec of results (Ok or Err for each verification)
    pub fn verify_batch<'a>(
        verifications: impl Iterator<Item = (&'a Pubkey, &'a [u8], &'a str)>,
    ) -> Vec<Result<(), CryptoError>> {
        verifications
            .map(|(pubkey, message, sig)| Self::verify(pubkey, message, sig))
            .collect()
    }
}

/// Secp256r1 signer for testing purposes
///
/// NOTE: In production, signatures come from hardware devices, not this signer.
/// This is primarily used for testing and development.
#[derive(Debug, Clone)]
pub struct Secp256r1Signer {
    signing_key: SigningKey,
}

impl Secp256r1Signer {
    /// Create a new random signer
    pub fn new() -> Self {
        let signing_key = SigningKey::random(&mut rand::rngs::OsRng);
        Self { signing_key }
    }

    /// Create signer from bytes
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, CryptoError> {
        let array_bytes: [u8; 32] = bytes
            .try_into()
            .map_err(|_| CryptoError::InvalidKeypair("Invalid key length".to_string()))?;

        let signing_key = SigningKey::from_bytes(&array_bytes).map_err(|e| {
            CryptoError::InvalidKeypair(format!("Invalid signing key: {}", e))
        })?;

        Ok(Self { signing_key })
    }

    /// Sign a message
    ///
    /// # Arguments
    /// * `message` - Message to sign
    ///
    /// # Returns
    /// DER-encoded signature as base64 string
    pub fn sign(&self, message: &[u8]) -> Result<String, CryptoError> {
        use p256::ecdsa::Signature;
        let signature: Signature = self.signing_key.sign(message);

        // Get raw signature bytes (64 bytes: r||s)
        let sig_bytes = signature.as_ref();

        // Convert to DER format
        let r = &sig_bytes[0..32];
        let s = &sig_bytes[32..64];

        // Build DER encoding
        let mut der = Vec::new();

        // Trim leading zeros and add sign byte if needed
        fn encode_integer(value: &[u8]) -> Vec<u8> {
            let mut trimmed: &[u8] = value;
            // Remove leading zeros
            while trimmed.len() > 1 && trimmed[0] == 0 {
                trimmed = &trimmed[1..];
            }
            // Add sign byte if high bit is set
            if trimmed[0] & 0x80 != 0 {
                let mut with_sign = vec![0u8];
                with_sign.extend_from_slice(trimmed);
                with_sign
            } else {
                trimmed.to_vec()
            }
        }

        let r_der = encode_integer(r);
        let s_der = encode_integer(s);

        // Build DER structure
        let total_len = 2 + r_der.len() + 2 + s_der.len();
        der.push(0x30); // SEQUENCE
        der.push(total_len as u8);
        der.push(0x02); // INTEGER (R)
        der.push(r_der.len() as u8);
        der.extend_from_slice(&r_der);
        der.push(0x02); // INTEGER (S)
        der.push(s_der.len() as u8);
        der.extend_from_slice(&s_der);

        // Encode as base64
        let b64 = base64::engine::general_purpose::STANDARD.encode(&der);

        Ok(b64)
    }

    /// Sign a message and return raw 64-byte signature (R||S format)
    pub fn sign_raw(&self, message: &[u8]) -> Result<[u8; 64], CryptoError> {
        use p256::ecdsa::Signature;
        let signature: Signature = self.signing_key.sign(message);

        // Convert to bytes
        let sig_bytes = signature.as_ref();

        // Convert to 64-byte array
        let mut result = [0u8; 64];
        result.copy_from_slice(sig_bytes);

        Ok(result)
    }

    /// Get the verifying key (public key) for this signer
    pub fn verifying_key(&self) -> VerifyingKey {
        // Clone the verifying key from the signing key
        // Note: This is a workaround - ideally we'd use from_bytes
        let encoded = self.signing_key.verifying_key().to_encoded_point(false);
        VerifyingKey::from_sec1_bytes(encoded.as_bytes())
            .unwrap_or_else(|_| Self::new().signing_key.verifying_key().clone())
    }

    /// Get Solana pubkey representation
    ///
    /// This extracts the 32-byte x-coordinate for use as a Solana pubkey.
    pub fn pubkey(&self) -> Pubkey {
        let verifying_key = self.signing_key.verifying_key();
        let encoded_point = verifying_key.to_encoded_point(true); // compressed format

        let bytes = encoded_point.as_bytes();
        // bytes[0] is 0x02 (even y) or 0x03 (odd y)
        // bytes[1..33] is the x-coordinate

        let mut pubkey_bytes = [0u8; 32];
        pubkey_bytes.copy_from_slice(&bytes[1..33]);

        Pubkey::try_from(&pubkey_bytes[..]).expect("Invalid pubkey length")
    }
}

impl Default for Secp256r1Signer {
    fn default() -> Self {
        Self::new()
    }
}

/// Helper function to convert a Solana pubkey string to Pubkey
pub fn parse_pubkey(pubkey_str: &str) -> Result<Pubkey, CryptoError> {
    Pubkey::from_str(pubkey_str)
        .map_err(|e| CryptoError::InvalidPublicKey(format!("Invalid pubkey: {}", e)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_sign_and_verify() {
        let signer = Secp256r1Signer::new();
        let pubkey = signer.pubkey();
        let message = b"test message";

        // Sign
        let signature_b64 = signer.sign(message).unwrap();

        // Verify
        let result = Secp256r1Verifier::verify(&pubkey, message, &signature_b64);
        assert!(result.is_ok(), "Verification failed: {:?}", result);
    }

    #[test]
    fn test_sign_and_verify_raw() {
        let signer = Secp256r1Signer::new();
        let pubkey = signer.pubkey();
        let message = b"test message";

        // Sign raw
        let signature_raw = signer.sign_raw(message).unwrap();

        // Verify raw
        let result = Secp256r1Verifier::verify_raw(&pubkey, message, &signature_raw);
        assert!(result.is_ok(), "Verification failed: {:?}", result);
    }

    #[test]
    fn test_invalid_signature_fails() {
        let signer = Secp256r1Signer::new();
        let pubkey = signer.pubkey();
        let message = b"test message";

        // Use a different message for verification
        let signature_b64 = signer.sign(message).unwrap();
        let result = Secp256r1Verifier::verify(&pubkey, b"different message", &signature_b64);

        assert!(result.is_err());
    }

    #[test]
    fn test_batch_verification() {
        let signer1 = Secp256r1Signer::new();
        let signer2 = Secp256r1Signer::new();

        let pubkey1 = signer1.pubkey();
        let pubkey2 = signer2.pubkey();

        let message = b"batch test";
        let sig1 = signer1.sign(message).unwrap();
        let sig2 = signer2.sign(message).unwrap();

        // First verify individually to ensure both work
        let result1 = Secp256r1Verifier::verify(&pubkey1, message, &sig1);
        let result2 = Secp256r1Verifier::verify(&pubkey2, message, &sig2);
        assert!(result1.is_ok(), "Individual verify 1 error: {:?}", result1);
        assert!(result2.is_ok(), "Individual verify 2 error: {:?}", result2);

        // Now test batch verification
        let results = Secp256r1Verifier::verify_batch(
            vec![
                (&pubkey1, message.as_slice(), sig1.as_str()),
                (&pubkey2, message.as_slice(), sig2.as_str()),
            ]
            .into_iter(),
        );

        assert!(results.len() == 2);
        assert!(results[0].is_ok(), "Result 0 error: {:?}", results[0]);
        assert!(results[1].is_ok(), "Result 1 error: {:?}", results[1]);
    }

    #[test]
    fn test_parse_pubkey() {
        let pubkey_str = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
        let result = parse_pubkey(pubkey_str);
        assert!(result.is_ok());
    }

    #[test]
    fn test_invalid_pubkey() {
        let result = parse_pubkey("invalid!@#$%");
        assert!(result.is_err());
    }

    #[test]
    fn test_signer_from_bytes() {
        let signer1 = Secp256r1Signer::new();
        let bytes = signer1.signing_key.to_bytes();

        let signer2 = Secp256r1Signer::from_bytes(&bytes).unwrap();
        assert_eq!(signer1.pubkey(), signer2.pubkey());
    }

    #[test]
    fn test_verifying_key_extraction() {
        let signer = Secp256r1Signer::new();
        let pubkey = signer.pubkey();
        let message = b"test";
        let signature = signer.sign(message).unwrap();

        // Should successfully extract and verify
        let result = Secp256r1Verifier::verify(&pubkey, message, &signature);
        assert!(result.is_ok());
    }

    #[test]
    fn test_der_to_raw_conversion() {
        let signer = Secp256r1Signer::new();
        let message = b"conversion test";

        // Get DER signature
        let der_b64 = signer.sign(message).unwrap();

        // Convert to raw
        let raw = convert_base64_der_to_rs(&der_b64).unwrap();

        // Should be 64 bytes
        assert_eq!(raw.len(), 64);

        // Both formats should verify
        assert!(Secp256r1Verifier::verify(&signer.pubkey(), message, &der_b64).is_ok());
        assert!(
            Secp256r1Verifier::verify_raw(&signer.pubkey(), message, &raw).is_ok()
        );
    }
}
