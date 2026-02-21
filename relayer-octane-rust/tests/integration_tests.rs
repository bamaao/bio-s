use octane_core::api::{FeeInfo, RelayRequest, SimulateRequest};
use octane_core::relayer::OctaneRelayer;
use solana_sdk::{
    instruction::{Instruction, SystemInstruction},
    message::Message,
    pubkey::Pubkey,
    signature::{Keypair, Signer},
    transaction::Transaction,
};

#[test]
fn test_fee_info() {
    let fee = FeeInfo::default();
    assert_eq!(fee.lamports, 5000);
    assert_eq!(fee.total(), 5000);
}

#[test]
fn test_transaction_serialization() {
    let from = Keypair::new();
    let to = Pubkey::new_unique();

    let tx = Transaction::new_with_payer(
        &[Instruction {
            program_id: solana_sdk::system_program::id(),
            accounts: vec![],
            data: SystemInstruction::Transfer {
                lamports: 1_000_000,
            }
            .serialize(),
        }],
        Some(&from.pubkey()),
    );

    // Serialize to base64
    let tx_bytes = bincode::serialize(&tx).unwrap();
    let base64 = base64::engine::general_purpose::STANDARD.encode(&tx_bytes);

    // Deserialize
    let decoded_bytes = base64::engine::general_purpose::STANDARD.decode(&base64).unwrap();
    let decoded_tx = bincode::deserialize::<Transaction>(&decoded_bytes).unwrap();

    assert_eq!(tx.signatures.len(), decoded_tx.signatures.len());
}

#[test]
fn test_create_relay_request() {
    let from = Keypair::new();
    let to = Pubkey::new_unique();

    let mut tx = Transaction::new_with_payer(
        &[Instruction {
            program_id: solana_sdk::system_program::id(),
            accounts: vec![],
            data: SystemInstruction::Transfer {
                lamports: 1_000_000,
            }
            .serialize(),
        }],
        Some(&from.pubkey()),
    );

    // Get recent blockhash
    let recent_blockhash = solana_sdk::hash::Hash::new_unique();
    tx.message.recent_blockhash = recent_blockhash;
    tx.sign(&from, recent_blockhash);

    // Serialize
    let tx_bytes = bincode::serialize(&tx).unwrap();
    let base64 = base64::engine::general_purpose::STANDARD.encode(&tx_bytes);

    let request = RelayRequest {
        transaction: base64,
    };

    assert!(!request.transaction.is_empty());
}
