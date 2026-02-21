use solana_sdk::signature::{Keypair, Signer};
use std::fs::File;
use std::io::Write;

fn main() {
    let keypair = Keypair::new();
    let pubkey = keypair.pubkey();
    let secret_bytes = keypair.to_bytes();

    println!("========================================");
    println!("  Biø Octane Relayer - Keypair Generator");
    println!("========================================");
    println!();
    println!("Public Key (Base58):");
    println!("{}", pubkey.to_string());
    println!();
    println!("Secret Key (Base64):");
    println!("{}", base64::engine::general_purpose::STANDARD.encode(&secret_bytes));
    println!();
    println!("========================================");
    println!();
    println!("Add this to your .env file:");
    println!("RELAYER_PRIVATE_KEY={}", base64::engine::general_purpose::STANDARD.encode(&secret_bytes));
    println!();
    println!("Then fund this address on Devnet:");
    println!("solana airdrop 2 {} --url devnet", pubkey.to_string());
    println!("========================================");

    // Optionally save to file
    if let Ok(mut file) = File::create("relayer-keypair.txt") {
        writeln!(file, "Public Key: {}", pubkey.to_string()).ok();
        writeln!(file, "Secret Key (Base64): {}", base64::engine::general_purpose::STANDARD.encode(&secret_bytes)).ok();
    }
}
