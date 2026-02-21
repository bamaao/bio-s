use solana_sdk::signature::{Keypair, Signer};
use base64::Engine;
use std::env;

fn main() {
    let keypair = Keypair::new();
    let secret_bytes = keypair.to_bytes();

    let args: Vec<String> = env::args().collect();

    if args.len() > 1 && args[1] == "base64" {
        // Output only base64
        println!("{}", base64::engine::general_purpose::STANDARD.encode(&secret_bytes));
    } else {
        // Full output
        println!("Public Key: {}", keypair.pubkey().to_string());
        println!("Secret Key (Base64): {}", base64::engine::general_purpose::STANDARD.encode(&secret_bytes));
    }
}
