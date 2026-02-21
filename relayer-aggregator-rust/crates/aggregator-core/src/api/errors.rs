use thiserror::Error;

/// Main error type for the aggregator system
#[derive(Error, Debug)]
pub enum AggregatorError {
    #[error("Channel not found: {0}")]
    ChannelNotFound(String),

    #[error("Channel already exists: {0}")]
    ChannelAlreadyExists(String),

    #[error("Balance invariant violated: user_balance ({user_balance}) + aggregator_balance ({aggregator_balance}) != total ({total})")]
    BalanceInvariantViolation {
        user_balance: u64,
        aggregator_balance: u64,
        total: u64,
    },

    #[error("Insufficient balance: required {required}, available {available}")]
    InsufficientBalance { required: u64, available: u64 },

    #[error("Invalid nonce: current {current}, received {received}")]
    InvalidNonce { current: u64, received: u64 },

    #[error("Nonce jump too large: current {current}, received {received}, max jump {max_jump}")]
    NonceJumpTooLarge {
        current: u64,
        received: u64,
        max_jump: u64,
    },

    #[error("Channel status error: expected {expected}, got {actual}")]
    InvalidChannelStatus { expected: String, actual: String },

    #[error("Challenge period not expired: expires at {expires_at}")]
    ChallengePeriodNotExpired { expires_at: i64 },

    #[error("Challenge period expired at {expired_at}, current time: {current_time}")]
    ChallengePeriodExpired { expired_at: i64, current_time: i64 },

    #[error("Challenge period not expired, {remaining_seconds} seconds remaining")]
    ChallengePeriodNotExpiredWithRemaining { expires_at: i64, remaining_seconds: u64 },

    #[error("Rate limit exceeded for operation '{operation}', retry after {retry_after_sec} seconds")]
    RateLimitExceeded { operation: String, retry_after_sec: u64 },

    #[error("Signature replay detected: signature hash {signature_hash} already used")]
    SignatureReplay { signature_hash: String },

    #[error("Missing signature: {0}")]
    MissingSignature(String),

    #[error("Invalid signature format: {0}")]
    InvalidSignatureFormat(String),

    #[error("Invalid timestamp: provided {provided}, expected {expected}, max drift: {max_drift_ms}ms")]
    InvalidTimestamp { provided: i64, expected: i64, max_drift_ms: i64 },

    #[error("Unauthorized operation '{operation}': {reason}")]
    UnauthorizedOperation { operation: String, reason: String },

    #[error("Storage error: {0}")]
    StorageError(#[from] StorageError),

    #[error("Validation error: {0}")]
    ValidationError(#[from] ValidationError),

    #[error("Crypto error: {0}")]
    CryptoError(#[from] CryptoError),

    #[error("Solana RPC error: {0}")]
    SolanaError(String),

    #[error("Serialization error: {0}")]
    SerializationError(String),

    #[error("Configuration error: {0}")]
    ConfigError(String),

    #[error("Internal error: {0}")]
    InternalError(String),
}

/// Storage-related errors
#[derive(Error, Debug)]
pub enum StorageError {
    #[error("Database error: {0}")]
    DatabaseError(String),

    #[error("Failed to encode data: {0}")]
    EncodeError(String),

    #[error("Failed to decode data: {0}")]
    DecodeError(String),

    #[error("Key not found: {0}")]
    KeyNotFound(String),

    #[error("Transaction conflict: {0}")]
    TransactionConflict(String),

    #[error("Storage unavailable: {0}")]
    Unavailable(String),
}

/// Validation errors
#[derive(Error, Debug)]
pub enum ValidationError {
    #[error("Invalid public key: {0}")]
    InvalidPublicKey(String),

    #[error("Invalid signature: {0}")]
    InvalidSignature(String),

    #[error("Timestamp drift too large: {drift_ms}ms exceeds max {max_drift_ms}ms")]
    TimestampDriftTooLarge { drift_ms: i64, max_drift_ms: i64 },

    #[error("Missing required field: {0}")]
    MissingField(String),

    #[error("Invalid amount: {0}")]
    InvalidAmount(String),

    #[error("Negative balance not allowed")]
    NegativeBalance,

    #[error("Channel expired: expired at {expired_at}")]
    ChannelExpired { expired_at: i64 },

    #[error("Invalid challenge period: {0}")]
    InvalidChallengePeriod(String),

    #[error("Invalid state update: {0}")]
    InvalidStateUpdate(String),

    #[error("Invalid nonce: {0}")]
    InvalidNonce(String),
}

/// Cryptographic errors
#[derive(Error, Debug)]
pub enum CryptoError {
    #[error("Invalid signature format: {0}")]
    InvalidSignatureFormat(String),

    #[error("Signature verification failed: {0}")]
    VerificationFailed(String),

    #[error("Invalid DER encoding: {0}")]
    InvalidDerEncoding(String),

    #[error("Failed to convert DER to RS: {0}")]
    DerConversionError(String),

    #[error("Key generation failed: {0}")]
    KeyGenerationFailed(String),

    #[error("Signing failed: {0}")]
    SigningFailed(String),

    #[error("Invalid keypair: {0}")]
    InvalidKeypair(String),

    #[error("Invalid public key: {0}")]
    InvalidPublicKey(String),

    #[error("Base64 decode error: {0}")]
    Base64Error(String),

    #[error("Public key mismatch: expected {expected}, got {actual}")]
    PublicKeyMismatch { expected: String, actual: String },
}

impl AggregatorError {
    /// Create a channel not found error
    pub fn channel_not_found(channel_id: impl Into<String>) -> Self {
        AggregatorError::ChannelNotFound(channel_id.into())
    }

    /// Create a balance invariant violation error
    pub fn balance_invariant_violation(user_balance: u64, aggregator_balance: u64, total: u64) -> Self {
        AggregatorError::BalanceInvariantViolation {
            user_balance,
            aggregator_balance,
            total,
        }
    }

    /// Create an invalid nonce error
    pub fn invalid_nonce(current: u64, received: u64) -> Self {
        AggregatorError::InvalidNonce { current, received }
    }

    /// Create an insufficient balance error
    pub fn insufficient_balance(required: u64, available: u64) -> Self {
        AggregatorError::InsufficientBalance { required, available }
    }

    /// Check if this is a retryable error
    pub fn is_retryable(&self) -> bool {
        matches!(
            self,
            AggregatorError::StorageError(StorageError::TransactionConflict(_))
                | AggregatorError::SolanaError(_)
        )
    }

    /// Check if this error should be logged as a warning vs error
    pub fn log_level(&self) -> tracing::Level {
        match self {
            AggregatorError::ChannelNotFound(_) => tracing::Level::WARN,
            AggregatorError::ValidationError(_) => tracing::Level::WARN,
            _ => tracing::Level::ERROR,
        }
    }
}

impl From<serde_json::Error> for AggregatorError {
    fn from(err: serde_json::Error) -> Self {
        AggregatorError::SerializationError(err.to_string())
    }
}

impl From<bincode::Error> for AggregatorError {
    fn from(err: bincode::Error) -> Self {
        AggregatorError::SerializationError(err.to_string())
    }
}

impl From<solana_client::client_error::ClientError> for AggregatorError {
    fn from(err: solana_client::client_error::ClientError) -> Self {
        AggregatorError::SolanaError(err.to_string())
    }
}

// Forward ChannelError as AggregatorError with InternalError
impl From<crate::channel::ChannelError> for AggregatorError {
    fn from(err: crate::channel::ChannelError) -> Self {
        AggregatorError::InternalError(err.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_error_messages() {
        let err = AggregatorError::channel_not_found("test-channel");
        assert_eq!(err.to_string(), "Channel not found: test-channel");

        let err = AggregatorError::balance_invariant_violation(100, 200, 300);
        assert!(err.to_string().contains("Balance invariant violated"));
    }

    #[test]
    fn test_retryable_errors() {
        let err = AggregatorError::StorageError(StorageError::TransactionConflict("test".into()));
        assert!(err.is_retryable());

        let err = AggregatorError::ChannelNotFound("test".into());
        assert!(!err.is_retryable());
    }

    #[test]
    fn test_error_conversions() {
        let json_err = serde_json::from_str::<serde_json::Value>("invalid json").unwrap_err();
        let agg_err: AggregatorError = json_err.into();
        assert!(matches!(agg_err, AggregatorError::SerializationError(_)));
    }
}
