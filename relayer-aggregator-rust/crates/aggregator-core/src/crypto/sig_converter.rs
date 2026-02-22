use crate::api::CryptoError;

/// Convert a DER-encoded ECDSA signature to raw R||S format (64 bytes)
///
/// This function is CRITICAL for biometric signature verification.
/// Hardware wallets (Secure Enclave, TEE) typically return signatures in DER format,
/// but Solana programs expect raw 64-byte signatures (32-byte R + 32-byte S).
///
/// # Arguments
/// * `der_sig` - DER-encoded signature bytes
///
/// # Returns
/// 64-byte array containing R (32 bytes) followed by S (32 bytes)
///
/// # DER Format
/// DER encodes signatures as:
/// - 0x30 [total_length] 0x02 [R_length] [R_bytes] 0x02 [S_length] [S_bytes]
///
/// # Example
/// ```ignore
/// let der = base64::engine::general_purpose::STANDARD.decode("MEQCI...").unwrap();
/// let raw_rs = aggregator_core::crypto::sig_converter::convert_der_to_rs(&der).unwrap();
/// ```
pub fn convert_der_to_rs(der_sig: &[u8]) -> Result<[u8; 64], CryptoError> {
    // Minimum DER signature length:
    // 0x30 (1) + total_len (1) + 0x02 (1) + r_len (1) + r (≥32) + 0x02 (1) + s_len (1) + s (≥32)
    // Minimum: 1 + 1 + 1 + 1 + 32 + 1 + 1 + 1 + 32 = 70 bytes
    if der_sig.len() < 8 {
        return Err(CryptoError::InvalidDerEncoding(
            "Signature too short".to_string(),
        ));
    }

    let mut pos = 0;

    // Check SEQUENCE tag (0x30)
    if der_sig[pos] != 0x30 {
        return Err(CryptoError::InvalidDerEncoding(
            "Missing SEQUENCE tag".to_string(),
        ));
    }
    pos += 1;

    // Get total length
    let total_len = der_sig[pos] as usize;
    pos += 1;

    // Verify we have enough data
    if pos + total_len > der_sig.len() {
        return Err(CryptoError::InvalidDerEncoding(
            "Length mismatch".to_string(),
        ));
    }

    // Parse R value
    if der_sig[pos] != 0x02 {
        return Err(CryptoError::InvalidDerEncoding(
            "Missing INTEGER tag for R".to_string(),
        ));
    }
    pos += 1;

    let r_len = der_sig[pos] as usize;
    pos += 1;

    if pos + r_len > der_sig.len() {
        return Err(CryptoError::InvalidDerEncoding(
            "R value extends beyond signature".to_string(),
        ));
    }

    let r_bytes = &der_sig[pos..pos + r_len];
    pos += r_len;

    // Parse S value
    if der_sig[pos] != 0x02 {
        return Err(CryptoError::InvalidDerEncoding(
            "Missing INTEGER tag for S".to_string(),
        ));
    }
    pos += 1;

    let s_len = der_sig[pos] as usize;
    pos += 1;

    if pos + s_len > der_sig.len() {
        return Err(CryptoError::InvalidDerEncoding(
            "S value extends beyond signature".to_string(),
        ));
    }

    let s_bytes = &der_sig[pos..pos + s_len];

    // Convert R to 32 bytes (remove leading zero if present, pad if needed)
    let r_padded = pad_to_32_bytes(r_bytes);
    let s_padded = pad_to_32_bytes(s_bytes);

    // Concatenate R || S
    let mut result = [0u8; 64];
    result[0..32].copy_from_slice(&r_padded);
    result[32..64].copy_from_slice(&s_padded);

    Ok(result)
}

/// Pad or truncate a byte slice to exactly 32 bytes
///
/// If the first byte is 0x00 (sign byte), it's removed.
/// Then the result is padded on the left with zeros to reach 32 bytes.
fn pad_to_32_bytes(bytes: &[u8]) -> [u8; 32] {
    let mut result = [0u8; 32];

    // Skip leading zero if present (indicates positive value in DER INTEGER)
    let start = if bytes.len() > 1 && bytes[0] == 0x00 {
        1
    } else {
        0
    };

    let data = &bytes[start..];

    // If data is longer than 32 bytes, take the last 32 bytes
    if data.len() >= 32 {
        result.copy_from_slice(&data[data.len() - 32..]);
    } else {
        // Pad on the left with zeros
        let offset = 32 - data.len();
        result[offset..].copy_from_slice(data);
    }

    result
}

/// Convert raw R||S format (64 bytes) to DER encoding
///
/// This is the inverse of convert_der_to_rs, useful for testing
/// and compatibility with systems expecting DER format.
///
/// # Arguments
/// * `raw_sig` - 64-byte array containing R (first 32) and S (last 32)
///
/// # Returns
/// DER-encoded signature as a Vec<u8>
pub fn convert_rs_to_der(raw_sig: &[u8; 64]) -> Vec<u8> {
    let r = &raw_sig[0..32];
    let s = &raw_sig[32..64];

    // Remove leading zeros from R and S for DER encoding
    let r_trimmed = trim_leading_zeros(r);
    let s_trimmed = trim_leading_zeros(s);

    // Add sign byte if high bit is set (DER INTEGER is signed)
    let r_der = add_sign_byte_if_needed(r_trimmed);
    let s_der = add_sign_byte_if_needed(s_trimmed);

    // Build DER: 0x30 [total] 0x02 [r_len] [r] 0x02 [s_len] [s]
    let total_len = 2 + r_der.len() + 2 + s_der.len();

    let mut der = Vec::with_capacity(2 + total_len);
    der.push(0x30); // SEQUENCE tag
    der.push(total_len as u8);
    der.push(0x02); // INTEGER tag
    der.push(r_der.len() as u8);
    der.extend_from_slice(&r_der);
    der.push(0x02); // INTEGER tag
    der.push(s_der.len() as u8);
    der.extend_from_slice(&s_der);

    der
}

/// Trim leading zeros from a byte slice
fn trim_leading_zeros(bytes: &[u8]) -> &[u8] {
    let start = bytes.iter().position(|&b| b != 0).unwrap_or(bytes.len());
    &bytes[start..]
}

/// Add a leading zero byte if the high bit is set (to indicate positive value)
fn add_sign_byte_if_needed(bytes: &[u8]) -> Vec<u8> {
    if bytes.is_empty() || bytes[0] & 0x80 != 0 {
        let mut result = Vec::with_capacity(bytes.len() + 1);
        result.push(0x00);
        result.extend_from_slice(bytes);
        result
    } else {
        bytes.to_vec()
    }
}

/// Convert base64-encoded DER signature to raw R||S format
///
/// # Arguments
/// * `der_sig_b64` - Base64-encoded DER signature string
///
/// # Returns
/// 64-byte array containing R (32 bytes) followed by S (32 bytes)
pub fn convert_base64_der_to_rs(der_sig_b64: &str) -> Result<[u8; 64], CryptoError> {
    use base64::Engine;

    let der_sig = base64::engine::general_purpose::STANDARD
        .decode(der_sig_b64)
        .map_err(|e| CryptoError::Base64Error(e.to_string()))?;

    convert_der_to_rs(&der_sig)
}

/// Convert raw R||S format (64 bytes) to base64-encoded DER
///
/// # Arguments
/// * `raw_sig` - 64-byte array containing R (first 32) and S (last 32)
///
/// # Returns
/// Base64-encoded DER signature string
pub fn convert_rs_to_base64_der(raw_sig: &[u8; 64]) -> String {
    use base64::Engine;

    let der = convert_rs_to_der(raw_sig);
    base64::engine::general_purpose::STANDARD.encode(der)
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::Engine;

    /// Test vector: Valid DER signature (properly constructed)
    /// DER format: 0x30 [len] 0x02 [r_len] [r_bytes] 0x02 [s_len] [s_bytes]
    fn create_test_der_sig() -> String {
        // Create R value (32 bytes, starting with high bit clear to avoid sign byte)
        let r: [u8; 32] = [
            0x7F, 0xec, 0x5c, 0x42, 0x67, 0x02, 0xf8, 0x0b, 0xd6, 0xf4, 0x2a, 0x50, 0x6b, 0x15,
            0x2a, 0xa0, 0xa3, 0x60, 0xbd, 0x87, 0x73, 0x3b, 0x1a, 0x9c, 0xc7, 0x28, 0xb4, 0xd8,
            0x5c, 0x18, 0x2c, 0x01,
        ];
        // Create S value (32 bytes)
        let s: [u8; 32] = [
            0x12, 0x34, 0x56, 0x78, 0x9a, 0xbc, 0xde, 0xf0, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66,
            0x77, 0x88, 0x99, 0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff, 0x00, 0x01, 0x02, 0x03, 0x04,
            0x05, 0x06, 0x07, 0x08,
        ];

        // Build DER: 0x30 [total_len] 0x02 [r_len] [r] 0x02 [s_len] [s]
        let mut der = Vec::new();
        der.push(0x30); // SEQUENCE tag
        der.push((2 + 32 + 2 + 32) as u8); // total length
        der.push(0x02); // INTEGER tag for R
        der.push(32);   // R length
        der.extend_from_slice(&r);
        der.push(0x02); // INTEGER tag for S
        der.push(32);   // S length
        der.extend_from_slice(&s);

        base64::engine::general_purpose::STANDARD.encode(&der)
    }

    /// Expected R value for our test signature
    const EXPECTED_R: [u8; 32] = [
        0x7F, 0xec, 0x5c, 0x42, 0x67, 0x02, 0xf8, 0x0b, 0xd6, 0xf4, 0x2a, 0x50, 0x6b, 0x15,
        0x2a, 0xa0, 0xa3, 0x60, 0xbd, 0x87, 0x73, 0x3b, 0x1a, 0x9c, 0xc7, 0x28, 0xb4, 0xd8,
        0x5c, 0x18, 0x2c, 0x01,
    ];
    /// Expected S value for our test signature
    const EXPECTED_S: [u8; 32] = [
        0x12, 0x34, 0x56, 0x78, 0x9a, 0xbc, 0xde, 0xf0, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66,
        0x77, 0x88, 0x99, 0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff, 0x00, 0x01, 0x02, 0x03, 0x04,
        0x05, 0x06, 0x07, 0x08,
    ];

    #[test]
    fn test_convert_der_to_rs() {
        let test_sig = create_test_der_sig();
        let der_bytes =
            base64::engine::general_purpose::STANDARD.decode(&test_sig).unwrap();
        let result = convert_der_to_rs(&der_bytes).unwrap();

        // Verify length
        assert_eq!(result.len(), 64);

        // Verify R value
        assert_eq!(&result[0..32], &EXPECTED_R[..]);

        // Verify S value
        assert_eq!(&result[32..64], &EXPECTED_S[..]);
    }

    #[test]
    fn test_convert_base64_der_to_rs() {
        let test_sig = create_test_der_sig();
        let result = convert_base64_der_to_rs(&test_sig).unwrap();

        assert_eq!(result.len(), 64);
    }

    #[test]
    fn test_convert_rs_to_der_roundtrip() {
        // Start with known R and S values
        let mut raw_sig = [0u8; 64];
        raw_sig[0..32].copy_from_slice(&EXPECTED_R);
        raw_sig[32..64].copy_from_slice(&EXPECTED_S);

        // Convert to DER and back
        let der = convert_rs_to_der(&raw_sig);
        let result = convert_der_to_rs(&der).unwrap();

        // Should match original
        assert_eq!(result, raw_sig);
    }

    #[test]
    fn test_convert_rs_to_base64_der() {
        let raw_sig = [1u8; 64];
        let b64_der = convert_rs_to_base64_der(&raw_sig);

        // Should be valid base64
        let decoded = base64::engine::general_purpose::STANDARD
            .decode(&b64_der)
            .unwrap();

        // Should be valid DER
        let result = convert_der_to_rs(&decoded).unwrap();
        assert_eq!(result, raw_sig);
    }

    #[test]
    fn test_invalid_der_too_short() {
        let short_der = vec![0x30, 0x02];
        let result = convert_der_to_rs(&short_der);
        assert!(result.is_err());
    }

    #[test]
    fn test_invalid_der_missing_sequence_tag() {
        let invalid_der = vec![0x31, 0x00]; // Wrong tag
        let result = convert_der_to_rs(&invalid_der);
        assert!(result.is_err());
    }

    #[test]
    fn test_invalid_der_length_mismatch() {
        let mut invalid_der = vec![0x30, 0x10, 0x02, 0x03]; // Claims 16 bytes, only 4 provided
        let result = convert_der_to_rs(&invalid_der);
        assert!(result.is_err());
    }

    #[test]
    fn test_pad_to_32_bytes_with_leading_zero() {
        // Test value with leading zero (common in DER)
        let value = vec![0x00, 0x01, 0x02, 0x03];
        let padded = pad_to_32_bytes(&value);

        assert_eq!(padded.len(), 32);
        // Leading zero should be stripped, then padded
        assert_eq!(padded[31], 0x03);
        assert_eq!(padded[30], 0x02);
        assert_eq!(padded[29], 0x01);
    }

    #[test]
    fn test_pad_to_32_bytes_truncates() {
        // Test value longer than 32 bytes
        let mut value = vec![0xFFu8; 40];
        value[0] = 0x00; // Leading zero to strip
        let padded = pad_to_32_bytes(&value);

        assert_eq!(padded.len(), 32);
        // Should take last 32 bytes
        assert_eq!(padded, vec![0xFFu8; 32].as_slice());
    }

    #[test]
    fn test_trim_leading_zeros() {
        assert_eq!(trim_leading_zeros(&[0, 0, 0, 1, 2]), &[1, 2]);
        assert_eq!(trim_leading_zeros(&[1, 2, 3]), &[1, 2, 3]);
        let empty: &[u8] = &[];
        assert_eq!(trim_leading_zeros(&[0, 0, 0]), empty);
    }

    #[test]
    fn test_add_sign_byte_if_needed() {
        // High bit not set - no sign byte needed
        let result = add_sign_byte_if_needed(&[0x7F, 0x00]);
        assert_eq!(result, vec![0x7F, 0x00]);

        // High bit set - sign byte needed
        let result = add_sign_byte_if_needed(&[0xFF, 0x00]);
        assert_eq!(result, vec![0x00, 0xFF, 0x00]);

        // Empty input
        let result = add_sign_byte_if_needed(&[]);
        assert_eq!(result, vec![0x00]);
    }

    #[test]
    fn test_real_world_signature() {
        // Use our constructed test signature
        let der_b64 = create_test_der_sig();

        let result = convert_base64_der_to_rs(&der_b64);
        assert!(result.is_ok());

        let raw_sig = result.unwrap();
        assert_eq!(raw_sig.len(), 64);

        // All bytes should be valid
        assert!(raw_sig.iter().any(|&b| b != 0)); // Not all zeros
    }
}
