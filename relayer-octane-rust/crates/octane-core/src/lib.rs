//! # Octane Core
//!
//! Core library for the Biø Octane Gasless Relayer.
//!
//! This library provides the core functionality for relaying Solana
//! transactions without requiring users to pay gas fees.

pub mod api;
pub mod relayer;

pub use api::*;
pub use relayer::*;
