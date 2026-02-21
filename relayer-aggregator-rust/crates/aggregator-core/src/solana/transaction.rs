use crate::api::AggregatorError;
use crate::channel::Channel;
use crate::crypto::Ed25519Signer;
use crate::solana::client::SolanaClient;
use crate::solana::pda::PdaDeriver;
use solana_sdk::{
    instruction::{AccountMeta, Instruction},
    message::Message,
    pubkey::Pubkey,
    signature::Signature,
    system_instruction,
    transaction::Transaction,
};
use std::str::FromStr;

/// Transaction builder for state channel operations
///
/// Builds Solana transactions for channel opening, updating, and settling
#[derive(Debug, Clone)]
pub struct TransactionBuilder {
    pub program_id: Pubkey,
    pub aggregator_signer: Pubkey,
}

impl TransactionBuilder {
    /// Create a new transaction builder
    pub fn new(program_id: &str, aggregator_pubkey: &Pubkey) -> Result<Self, AggregatorError> {
        let program_id = Pubkey::from_str(program_id)
            .map_err(|e| AggregatorError::ConfigError(format!("Invalid program ID: {}", e)))?;

        Ok(Self {
            program_id,
            aggregator_signer: *aggregator_pubkey,
        })
    }

    /// Build a transaction to open a channel
    ///
    /// This creates the channel account on-chain with the initial deposit
    pub fn build_open_channel_transaction(
        &self,
        user: &Pubkey,
        aggregator: &Pubkey,
        deposit_amount: u64,
        challenge_period_sec: u64,
        user_signature: &str,
        recent_blockhash: &solana_sdk::hash::Hash,
    ) -> Result<Transaction, AggregatorError> {
        // Derive channel PDA
        let (channel_pda, bump) = PdaDeriver::derive_channel_pda(&self.program_id, user, aggregator, 0);

        // Build instruction data
        let mut data = Vec::new();
        // Instruction discriminator (first 8 bytes)
        data.extend_from_slice(&[0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
        // Deposit amount (8 bytes)
        data.extend_from_slice(&deposit_amount.to_le_bytes());
        // Challenge period (8 bytes)
        data.extend_from_slice(&challenge_period_sec.to_le_bytes());
        // Bump seed (1 byte)
        data.push(bump);
        // User signature (variable length, prefixed with length)
        let user_sig_bytes = bs58::decode(user_signature)
            .into_vec()
            .map_err(|e| AggregatorError::CryptoError(crate::api::CryptoError::InvalidSignatureFormat(e.to_string())))?;
        data.extend_from_slice(&(user_sig_bytes.len() as u16).to_le_bytes());
        data.extend_from_slice(&user_sig_bytes);

        // Build instruction
        let instruction = Instruction {
            program_id: self.program_id,
            accounts: vec![
                AccountMeta::new(channel_pda, false), // Channel PDA (writable)
                AccountMeta::new_readonly(*user, true),   // User (signer)
                AccountMeta::new_readonly(*aggregator, false), // Aggregator
                AccountMeta::new_readonly(solana_sdk::system_program::id(), false), // System program
            ],
            data,
        };

        // Build transaction
        let message = Message::new(&[instruction], Some(user));
        let mut transaction = Transaction::new_unsigned(message);

        // Set recent blockhash
        transaction.message.recent_blockhash = *recent_blockhash;

        // User signs the transaction
        transaction.try_sign(&[&self.get_user_keypair()?], *recent_blockhash)
            .map_err(|e| AggregatorError::SolanaError(format!("Sign failed: {}", e)))?;

        Ok(transaction)
    }

    /// Build a transaction to settle a channel on-chain
    ///
    /// Finalizes the channel and distributes funds according to final state
    pub fn build_settle_transaction(
        &self,
        channel: &Channel,
        final_user_signature: &str,
        final_aggregator_signature: &str,
        recent_blockhash: &solana_sdk::hash::Hash,
    ) -> Result<Transaction, AggregatorError> {
        // Derive channel PDA
        let (channel_pda, bump) = PdaDeriver::derive_channel_pda(
            &self.program_id,
            &channel.user,
            &channel.aggregator,
            channel.nonce,
        );

        // Build instruction data
        let mut data = Vec::new();
        // Instruction discriminator
        data.extend_from_slice(&[0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
        // Final nonce (8 bytes)
        data.extend_from_slice(&channel.nonce.to_le_bytes());
        // Final user balance (8 bytes)
        data.extend_from_slice(&channel.user_balance.to_le_bytes());
        // Final aggregator balance (8 bytes)
        data.extend_from_slice(&channel.aggregator_balance.to_le_bytes());
        // Bump seed (1 byte)
        data.push(bump);

        // Add user signature
        let user_sig_bytes = bs58::decode(final_user_signature)
            .into_vec()
            .map_err(|e| AggregatorError::CryptoError(crate::api::CryptoError::InvalidSignatureFormat(e.to_string())))?;
        data.extend_from_slice(&(user_sig_bytes.len() as u16).to_le_bytes());
        data.extend_from_slice(&user_sig_bytes);

        // Add aggregator signature
        let agg_sig_bytes = bs58::decode(final_aggregator_signature)
            .into_vec()
            .map_err(|e| AggregatorError::CryptoError(crate::api::CryptoError::InvalidSignatureFormat(e.to_string())))?;
        data.extend_from_slice(&(agg_sig_bytes.len() as u16).to_le_bytes());
        data.extend_from_slice(&agg_sig_bytes);

        // Build instruction
        let instruction = Instruction {
            program_id: self.program_id,
            accounts: vec![
                AccountMeta::new(channel_pda, false), // Channel PDA (writable)
                AccountMeta::new_readonly(channel.user, false), // User
                AccountMeta::new_readonly(channel.aggregator, true), // Aggregator (signer)
                AccountMeta::new(channel.user, false), // User's token account (writable)
                AccountMeta::new(channel.aggregator, false), // Aggregator's token account (writable)
                AccountMeta::new_readonly(solana_sdk::system_program::id(), false), // System program
            ],
            data,
        };

        // Build transaction
        let message = Message::new(&[instruction], Some(&channel.aggregator));
        let mut transaction = Transaction::new_unsigned(message);

        transaction.message.recent_blockhash = *recent_blockhash;

        // Aggregator signs
        transaction.try_sign(&[&self.get_aggregator_keypair()?], *recent_blockhash)
            .map_err(|e| AggregatorError::SolanaError(format!("Sign failed: {}", e)))?;

        Ok(transaction)
    }

    /// Build a transaction to challenge a channel (force close with dispute)
    pub fn build_challenge_transaction(
        &self,
        channel: &Channel,
        challenge_proof: &str,
        recent_blockhash: &solana_sdk::hash::Hash,
    ) -> Result<Transaction, AggregatorError> {
        let (channel_pda, bump) = PdaDeriver::derive_channel_pda(
            &self.program_id,
            &channel.user,
            &channel.aggregator,
            channel.nonce,
        );

        let mut data = Vec::new();
        data.extend_from_slice(&[0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
        data.extend_from_slice(&channel.nonce.to_le_bytes());
        data.push(bump);

        let proof_bytes = bs58::decode(challenge_proof)
            .into_vec()
            .map_err(|e| AggregatorError::CryptoError(crate::api::CryptoError::InvalidSignatureFormat(e.to_string())))?;
        data.extend_from_slice(&(proof_bytes.len() as u16).to_le_bytes());
        data.extend_from_slice(&proof_bytes);

        let instruction = Instruction {
            program_id: self.program_id,
            accounts: vec![
                AccountMeta::new(channel_pda, false),
                AccountMeta::new_readonly(channel.user, false),
                AccountMeta::new_readonly(channel.aggregator, true),
            ],
            data,
        };

        let message = Message::new(&[instruction], Some(&channel.aggregator));
        let mut transaction = Transaction::new_unsigned(message);
        transaction.message.recent_blockhash = *recent_blockhash;

        transaction.try_sign(&[&self.get_aggregator_keypair()?], *recent_blockhash)
            .map_err(|e| AggregatorError::SolanaError(format!("Sign failed: {}", e)))?;

        Ok(transaction)
    }

    /// Build a simple transfer transaction (for testing/deposit)
    pub fn build_transfer_transaction(
        &self,
        from: &Pubkey,
        to: &Pubkey,
        amount: u64,
        recent_blockhash: &solana_sdk::hash::Hash,
    ) -> Result<Transaction, AggregatorError> {
        let instruction = system_instruction::transfer(from, to, amount);

        let message = Message::new(&[instruction], Some(from));
        let mut transaction = Transaction::new_unsigned(message);
        transaction.message.recent_blockhash = *recent_blockhash;

        transaction.try_sign(&[&self.get_user_keypair()?], *recent_blockhash)
            .map_err(|e| AggregatorError::SolanaError(format!("Sign failed: {}", e)))?;

        Ok(transaction)
    }

    /// Get the aggregator keypair (in production, load from secure storage)
    fn get_aggregator_keypair(&self) -> Result<solana_sdk::signature::Keypair, AggregatorError> {
        // In production, load from environment or secure storage
        // For now, return a placeholder
        Err(AggregatorError::ConfigError(
            "Aggregator keypair not configured".to_string(),
        ))
    }

    /// Get a user keypair (for testing - in production user signs externally)
    fn get_user_keypair(&self) -> Result<solana_sdk::signature::Keypair, AggregatorError> {
        Err(AggregatorError::ConfigError(
            "User keypair not configured".to_string(),
        ))
    }

    /// Create a transaction with custom instructions
    pub fn build_custom_transaction(
        &self,
        instructions: &[Instruction],
        payer: &Pubkey,
        recent_blockhash: &solana_sdk::hash::Hash,
    ) -> Result<Transaction, AggregatorError> {
        let message = Message::new(instructions, Some(payer));
        let transaction = Transaction::new_unsigned(message);

        Ok(transaction)
    }

    /// Simulate a transaction without sending it
    pub fn simulate_transaction(
        &self,
        client: &SolanaClient,
        transaction: &Transaction,
    ) -> Result<solana_client::rpc_response::RpcSimulateTransactionResult, AggregatorError> {
        client.simulate_transaction(transaction)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_transaction_builder_creation() {
        let program_id = "StateCh1nProgram111111111111111111111111111";
        let aggregator = Pubkey::new_unique();

        let result = TransactionBuilder::new(program_id, &aggregator);
        assert!(result.is_ok());
    }

    #[test]
    fn test_build_custom_transaction() {
        let program_id = "StateCh1nProgram111111111111111111111111111";
        let aggregator = Pubkey::new_unique();

        let builder = TransactionBuilder::new(program_id, &aggregator).unwrap();

        let instruction = Instruction {
            program_id: builder.program_id,
            accounts: vec![],
            data: vec![],
        };

        let recent_blockhash = solana_sdk::hash::Hash::new_unique();
        let result = builder.build_custom_transaction(&[instruction], &aggregator, &recent_blockhash);

        assert!(result.is_ok());
    }

    #[test]
    fn test_pda_derivation_consistency() {
        let program_id = Pubkey::from_str("StateCh1nProgram111111111111111111111111111").unwrap();
        let user = Pubkey::new_unique();
        let aggregator = Pubkey::new_unique();

        let (pda1, bump1) = PdaDeriver::derive_channel_pda(&program_id, &user, &aggregator, 0);
        let (pda2, bump2) = PdaDeriver::derive_channel_pda(&program_id, &user, &aggregator, 0);

        assert_eq!(pda1, pda2);
        assert_eq!(bump1, bump2);
    }
}
