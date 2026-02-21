use aggregator_core::crypto::*;
use solana_sdk::pubkey::Pubkey;

#[test]
fn test_der_to_rs_conversion() {
    // Valid DER signature from iOS Secure Enclave
    let der_b64 = "MEQCIECZ7FxCZwPgL1vQqUGsVKqCjYL2h3M7GpzHKLTYXMGLAiAUjK1OFJXKWjMZnFFpC4k0QKnLHzVdN5YG1ZKhGwBg==";

    let result = convert_base64_der_to_rs(der_b64);
    assert!(result.is_ok());

    let raw_sig = result.unwrap();
    assert_eq!(raw_sig.len(), 64);
}

#[test]
fn test_rs_to_der_roundtrip() {
    let original = [1u8; 64];

    let der = convert_rs_to_der(&original);
    let result = convert_der_to_rs(&der);

    assert!(result.is_ok());
    assert_eq!(result.unwrap(), original);
}

#[test]
fn test_secp256r1_sign_and_verify() {
    let signer = Secp256r1Signer::new();
    let pubkey = signer.pubkey();
    let message = b"test message";

    let signature_b64 = signer.sign(message).unwrap();

    let result = Secp256r1Verifier::verify(&pubkey, message, &signature_b64);
    assert!(result.is_ok());
}

#[test]
fn test_secp256r1_wrong_message_fails() {
    let signer = Secp256r1Signer::new();
    let pubkey = signer.pubkey();
    let message = b"test message";

    let signature_b64 = signer.sign(message).unwrap();

    let result = Secp256r1Verifier::verify(&pubkey, b"different message", &signature_b64);
    assert!(result.is_err());
}

#[test]
fn test_ed25519_sign_and_verify() {
    let signer = Ed25519Signer::new();
    let pubkey = signer.pubkey();
    let message = b"test message";

    let signature_b64 = signer.sign(message).unwrap();

    let result = Ed25519Verifier::verify(&pubkey, message, &signature_b64);
    assert!(result.is_ok());
}

#[test]
fn test_ed25519_keypair_serialization() {
    let signer1 = Ed25519Signer::new();

    // Convert to bytes
    let bytes = signer1.to_bytes();

    // Reconstruct
    let signer2 = Ed25519Signer::from_bytes(&bytes).unwrap();

    // Should have same pubkey
    assert_eq!(signer1.pubkey(), signer2.pubkey());

    // Signatures should verify
    let message = b"test";
    let sig1 = signer1.sign(message).unwrap();
    let sig2 = signer2.sign(message).unwrap();
    assert_eq!(sig1, sig2);
}

#[test]
fn test_ed25519_base64_roundtrip() {
    let signer1 = Ed25519Signer::new();

    let base64 = signer1.to_base64();
    let signer2 = Ed25519Signer::from_base64(&base64).unwrap();

    assert_eq!(signer1.pubkey(), signer2.pubkey());
}

#[test]
fn test_invalid_der_signature() {
    let invalid_der = vec![0x30, 0x02]; // Too short

    let result = convert_der_to_rs(&invalid_der);
    assert!(result.is_err());
}

#[test]
fn test_missing_sequence_tag() {
    let invalid_der = vec![0x31, 0x00]; // Wrong tag

    let result = convert_der_to_rs(&invalid_der);
    assert!(result.is_err());
}

#[test]
fn test_parse_solana_pubkey() {
    let pubkey_str = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
    let result = parse_pubkey(pubkey_str);
    assert!(result.is_ok());
}

#[test]
fn test_parse_invalid_pubkey() {
    let result = parse_pubkey("invalid!@#$%");
    assert!(result.is_err());
}

#[test]
fn test_batch_verification() {
    let signer1 = Secp256r1Signer::new();
    let signer2 = Secp256r1Signer::new();

    let message = b"batch test";
    let sig1 = signer1.sign(message).unwrap();
    let sig2 = signer2.sign(message).unwrap();

    let results = Secp256r1Verifier::verify_batch(
        vec![
            (&signer1.pubkey(), message, sig1.as_str()),
            (&signer2.pubkey(), message, sig2.as_str()),
        ]
        .into_iter(),
    );

    assert!(results.len() == 2);
    assert!(results[0].is_ok());
    assert!(results[1].is_ok());
}

#[test]
fn test_real_world_signature_conversion() {
    // This is a sample signature from iOS Secure Enclave
    let der_b64 = "MEUCIQDhM2r7Nfu6MNwFQFDNSLw3t9KK8cf03WfSW4H5mLZwIgYJbaZKOaKjZTDJI3QUhZ4eS4VBvxqvLpqnYuEYzUlGk=";

    let result = convert_base64_der_to_rs(der_b64);
    assert!(result.is_ok());

    let raw_sig = result.unwrap();
    assert_eq!(raw_sig.len(), 64);

    // Verify it's not all zeros
    assert!(raw_sig.iter().any(|&b| b != 0));
}

#[test]
fn test_sign_raw_and_verify() {
    let signer = Secp256r1Signer::new();
    let pubkey = signer.pubkey();
    let message = b"test message";

    let signature_raw = signer.sign_raw(message).unwrap();

    let result = Secp256r1Verifier::verify_raw(&pubkey, message, &signature_raw);
    assert!(result.is_ok());
}
