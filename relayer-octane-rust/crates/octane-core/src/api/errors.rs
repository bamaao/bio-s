use thiserror::Error;

/// Octane relayer errors
#[derive(Error, Debug)]
pub enum OctaneError {
    #[error("Transaction deserialization failed: {0}")]
    TransactionDeserializationError(String),

    #[error("Invalid transaction format")]
    InvalidTransactionFormat,

    #[error("Missing transaction")]
    MissingTransaction,

    #[error("Transaction simulation failed: {0}")]
    SimulationFailed(String),

    #[error("Transaction relay failed: {0}")]
    RelayFailed(String),

    #[error("Solana RPC error: {0}")]
    SolanaError(String),

    #[error("Keypair error: {0}")]
    KeypairError(String),

    #[error("Base64 decode error: {0}")]
    Base64Error(String),

    #[error("Invalid fee amount")]
    InvalidFeeAmount,

    #[error("Configuration error: {0}")]
    ConfigError(String),

    #[error("Internal error: {0}")]
    InternalError(String),
}

impl OctaneError {
    /// Create a transaction deserialization error
    pub fn tx_deserialization(err: impl Into<String>) -> Self {
        OctaneError::TransactionDeserializationError(err.into())
    }

    /// Create a simulation failed error
    pub fn simulation_failed(err: impl Into<String>) -> Self {
        OctaneError::SimulationFailed(err.into())
    }

    /// Create a relay failed error
    pub fn relay_failed(err: impl Into<String>) -> Self {
        OctaneError::RelayFailed(err.into())
    }

    /// Check if error is retryable
    pub fn is_retryable(&self) -> bool {
        matches!(
            self,
            OctaneError::SolanaError(_) | OctaneError::RelayFailed(_)
        )
    }
}

impl From<base64::DecodeError> for OctaneError {
    fn from(err: base64::DecodeError) -> Self {
        OctaneError::Base64Error(err.to_string())
    }
}

impl From<solana_client::client_error::ClientError> for OctaneError {
    fn from(err: solana_client::client_error::ClientError) -> Self {
        OctaneError::SolanaError(err.to_string())
    }
}

impl From<std::io::Error> for OctaneError {
    fn from(err: std::io::Error) -> Self {
        OctaneError::InternalError(err.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_error_messages() {
        let err = OctaneError::MissingTransaction;
        assert_eq!(err.to_string(), "Missing transaction");

        let err = OctaneError::relay_failed("network error");
        assert!(err.to_string().contains("network error"));
    }

    #[test]
    fn test_retryable_errors() {
        let err = OctaneError::SolanaError("timeout".to_string());
        assert!(err.is_retryable());

        let err = OctaneError::MissingTransaction;
        assert!(!err.is_retryable());
    }
}
