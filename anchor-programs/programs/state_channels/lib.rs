/**
 * State Channels - Solana Smart Contract
 *
 * Manages payment channels for micro-transactions with aggregator model.
 * Supports opening, updating, settling, and dispute resolution.
 */

use anchor_lang::prelude::*;

pub mod error;
pub mod instructions;
pub mod state;

use instructions::*;
pub use state::*;

declare_id!("3YmNY4yH7KiJgA3RRQGCZA1vxDG9pVVYxvBJv8v6CnME");

#[program]
pub mod state_channels {
    use super::*;

    /// Open a new payment channel between user and aggregator
    ///
    /// # Arguments
    /// * `ctx` - Transaction context
    /// * `amount` - Initial deposit amount in lamports
    /// * `user_percentage` - Percentage of balance allocated to user (0-100)
    pub fn open_channel(
        ctx: Context<OpenChannel>,
        amount: u64,
        user_percentage: u8,
    ) -> Result<()> {
        instructions::open_channel::handler(ctx, amount, user_percentage)
    }

    /// Update channel state (off-chain state transition)
    ///
    /// This instruction is called when both parties have signed a new state.
    ///
    /// # Arguments
    /// * `ctx` - Transaction context
    /// * `nonce` - New state nonce (must be strictly increasing)
    /// * `user_balance` - User's new balance
    /// * `aggregator_balance` - Aggregator's new balance
    /// * `user_signature` - User's Secp256r1 signature on the state
    /// * `aggregator_signature` - Aggregator's Ed25519 signature
    pub fn update_state(
        ctx: Context<UpdateState>,
        nonce: u64,
        user_balance: u64,
        aggregator_balance: u64,
        user_signature: Vec<u8>,
        aggregator_signature: Vec<u8>,
    ) -> Result<()> {
        instructions::update_state::handler(
            ctx,
            nonce,
            user_balance,
            aggregator_balance,
            user_signature,
            aggregator_signature,
        )
    }

    /// Initiate channel closing (starts challenge period)
    ///
    /// # Arguments
    /// * `ctx` - Transaction context
    pub fn close_channel(ctx: Context<CloseChannel>) -> Result<()> {
        instructions::close_channel::handler(ctx)
    }

    /// Settle channel (final withdrawal after challenge period)
    ///
    /// # Arguments
    /// * `ctx` - Transaction context
    pub fn settle_channel(ctx: Context<SettleChannel>) -> Result<()> {
        instructions::settle_channel::handler(ctx)
    }

    /// Force settlement by merchant (dispute resolution)
    ///
    /// Allows merchant to bypass aggregator and submit evidence directly.
    /// Only available after challenge deadline.
    ///
    /// # Arguments
    /// * `ctx` - Transaction context
    /// * `nonce` - State nonce being settled
    /// * `user_balance` - User's balance at this nonce
    /// * `aggregator_balance` - Aggregator's balance at this nonce
    /// * `user_signature` - User's signature on this state
    /// * `aggregator_intent` - Aggregator's intent signature
    pub fn force_settle(
        ctx: Context<ForceSettle>,
        nonce: u64,
        user_balance: u64,
        aggregator_balance: u64,
        user_signature: Vec<u8>,
        aggregator_intent: Vec<u8>,
    ) -> Result<()> {
        instructions::force_settle::handler(
            ctx,
            nonce,
            user_balance,
            aggregator_balance,
            user_signature,
            aggregator_intent,
        )
    }

    /// Challenge a state update (dispute mechanism)
    ///
    /// Allows a party to submit a more recent state during challenge period.
    ///
    /// # Arguments
    /// * `ctx` - Transaction context
    /// * `nonce` - Challenging nonce
    /// * `user_balance` - Balance at challenging state
    /// * `aggregator_balance` - Balance at challenging state
    /// * `user_signature` - User's signature on challenging state
    /// * `aggregator_signature` - Aggregator's signature
    pub fn challenge_state(
        ctx: Context<ChallengeState>,
        nonce: u64,
        user_balance: u64,
        aggregator_balance: u64,
        user_signature: Vec<u8>,
        aggregator_signature: Vec<u8>,
    ) -> Result<()> {
        instructions::challenge_state::handler(
            ctx,
            nonce,
            user_balance,
            aggregator_balance,
            user_signature,
            aggregator_signature,
        )
    }
}
