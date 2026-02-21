//! # Aggregator Core
//!
//! Core library for the Solana Biometric Payment Relayer-Aggregator.
//!
//! This library provides:
//! - Channel lifecycle management
//! - State validation
//! - Signature verification (Secp256r1 and Ed25519)
//! - Persistent storage
//! - Solana transaction building

pub mod api;
pub mod channel;
pub mod crosschain;
pub mod crypto;
pub mod merchant;
pub mod solana;
pub mod storage;

pub use api::*;
pub use channel::*;
pub use crosschain::*;
pub use crypto::*;
pub use merchant::*;
pub use solana::*;
pub use storage::*;

/// Result type alias for aggregator operations
pub type Result<T> = std::result::Result<T, AggregatorError>;
