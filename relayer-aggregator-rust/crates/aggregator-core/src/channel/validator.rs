use crate::api::{StateUpdateRequest, ValidationError};
use crate::channel::Channel;
use std::time::Duration;

/// State validation configuration
#[derive(Debug, Clone)]
pub struct ValidatorConfig {
    /// Maximum allowed nonce jump (prevents replay attacks with skipped states)
    pub max_nonce_jump: u64,
    /// Maximum allowed timestamp drift in milliseconds (prevents timing attacks)
    pub max_time_drift_ms: i64,
    /// Maximum channel age in seconds before forcing closure
    pub max_channel_age_sec: u64,
    /// Minimum time between state updates (prevents spam)
    pub min_update_interval_ms: u64,
}

impl Default for ValidatorConfig {
    fn default() -> Self {
        Self {
            max_nonce_jump: 100,           // Prevent nonce jumps > 100
            max_time_drift_ms: 60_000,     // 1 minute tolerance
            max_channel_age_sec: 86400 * 7, // 7 days max lifetime
            min_update_interval_ms: 100,    // 100ms between updates
        }
    }
}

/// State validator for channel updates
///
/// Validates all incoming state updates to ensure they comply with protocol rules
/// and security requirements.
#[derive(Debug, Clone)]
pub struct StateValidator {
    config: ValidatorConfig,
}

impl StateValidator {
    /// Create a new validator with default configuration
    pub fn new() -> Self {
        Self {
            config: ValidatorConfig::default(),
        }
    }

    /// Create a new validator with custom configuration
    pub fn with_config(config: ValidatorConfig) -> Self {
        Self { config }
    }

    /// Validate a state update request against the current channel state
    ///
    /// # Arguments
    /// * `channel` - Current channel state
    /// * `update` - Proposed state update
    ///
    /// # Returns
    /// Ok(()) if valid, Err(ValidationError) if invalid
    pub fn validate_state_update(
        &self,
        channel: &Channel,
        update: &StateUpdateRequest,
    ) -> Result<(), ValidationError> {
        // Validate nonce
        self.validate_nonce(channel, update)?;

        // Validate balance invariant
        self.validate_balance_invariant(channel, update)?;

        // Validate timestamp
        self.validate_timestamp(channel, update)?;

        // Validate non-negative balances
        self.validate_non_negative_balances(channel, update)?;

        // Validate update interval
        self.validate_update_interval(channel, update)?;

        Ok(())
    }

    /// Validate that nonce increases and is within acceptable jump range
    fn validate_nonce(
        &self,
        channel: &Channel,
        update: &StateUpdateRequest,
    ) -> Result<(), ValidationError> {
        // Nonce must strictly increase
        if update.nonce <= channel.nonce {
            return Err(ValidationError::InvalidNonce(format!(
                "Nonce must increase: current {}, received {}",
                channel.nonce, update.nonce
            )));
        }

        // Check nonce jump
        let nonce_jump = update.nonce.saturating_sub(channel.nonce);
        if nonce_jump > self.config.max_nonce_jump {
            return Err(ValidationError::InvalidNonce(format!(
                "Nonce jump too large: current {}, received {}, max jump {}",
                channel.nonce, update.nonce, self.config.max_nonce_jump
            )));
        }

        Ok(())
    }

    /// Validate that the balance invariant is maintained
    fn validate_balance_invariant(
        &self,
        channel: &Channel,
        update: &StateUpdateRequest,
    ) -> Result<(), ValidationError> {
        let total = update
            .user_balance
            .saturating_add(update.aggregator_balance);

        let total = if let Some(merchant_bal) = update.merchant_balance {
            total.saturating_add(merchant_bal)
        } else {
            total
        };

        if total != channel.balance_lamports {
            return Err(ValidationError::InvalidStateUpdate(format!(
                "Balance invariant violation: expected {}, got {}",
                channel.balance_lamports, total
            )));
        }

        Ok(())
    }

    /// Validate timestamp is within acceptable drift
    fn validate_timestamp(
        &self,
        channel: &Channel,
        update: &StateUpdateRequest,
    ) -> Result<(), ValidationError> {
        let now = chrono::Utc::now().timestamp_millis();
        let update_time = update.timestamp * 1000; // Convert seconds to milliseconds

        let drift = (now - update_time).abs();

        if drift > self.config.max_time_drift_ms {
            return Err(ValidationError::TimestampDriftTooLarge {
                drift_ms: drift,
                max_drift_ms: self.config.max_time_drift_ms,
            });
        }

        // Ensure timestamp is monotonically increasing
        let last_update_ms = channel.last_updated * 1000;
        if update_time < last_update_ms {
            return Err(ValidationError::InvalidStateUpdate(
                "Timestamp must be greater than last update".to_string(),
            ));
        }

        Ok(())
    }

    /// Validate that all balances are non-negative
    fn validate_non_negative_balances(
        &self,
        channel: &Channel,
        update: &StateUpdateRequest,
    ) -> Result<(), ValidationError> {
        if update.user_balance > channel.balance_lamports {
            return Err(ValidationError::NegativeBalance);
        }

        if update.aggregator_balance > channel.balance_lamports {
            return Err(ValidationError::NegativeBalance);
        }

        if let Some(merchant_bal) = update.merchant_balance {
            if merchant_bal > channel.balance_lamports {
                return Err(ValidationError::NegativeBalance);
            }
        }

        Ok(())
    }

    /// Validate minimum interval between state updates
    fn validate_update_interval(
        &self,
        channel: &Channel,
        update: &StateUpdateRequest,
    ) -> Result<(), ValidationError> {
        let now_ms = chrono::Utc::now().timestamp_millis();
        let last_update_ms = channel.last_updated * 1000;

        let elapsed = now_ms.saturating_sub(last_update_ms);

        if elapsed < self.config.min_update_interval_ms as i64 {
            return Err(ValidationError::InvalidStateUpdate(format!(
                "Update interval too short: {}ms, minimum {}ms",
                elapsed, self.config.min_update_interval_ms
            )));
        }

        Ok(())
    }

    /// Validate channel opening request
    pub fn validate_channel_opening(
        &self,
        user: &str,
        deposit_amount: u64,
        challenge_period: u64,
    ) -> Result<(), ValidationError> {
        // Validate public key format
        self.validate_pubkey(user)?;

        // Validate deposit amount
        if deposit_amount == 0 {
            return Err(ValidationError::InvalidAmount(
                "Deposit amount must be greater than 0".to_string(),
            ));
        }

        // Validate challenge period (must be between 1 minute and 7 days)
        const MIN_CHALLENGE_PERIOD: u64 = 60;
        const MAX_CHALLENGE_PERIOD: u64 = 86400 * 7;

        if challenge_period < MIN_CHALLENGE_PERIOD || challenge_period > MAX_CHALLENGE_PERIOD {
            return Err(ValidationError::InvalidChallengePeriod(format!(
                "Challenge period must be between {} and {} seconds",
                MIN_CHALLENGE_PERIOD, MAX_CHALLENGE_PERIOD
            )));
        }

        Ok(())
    }

    /// Validate Solana public key format
    fn validate_pubkey(&self, pubkey_str: &str) -> Result<(), ValidationError> {
        // Try to decode as base58
        bs58::decode(pubkey_str)
            .into_vec()
            .map_err(|_| ValidationError::InvalidPublicKey(format!(
                "Invalid base58 public key: {}",
                pubkey_str
            )))?;

        // Verify length (Solana pubkeys are 32 bytes)
        let decoded = bs58::decode(pubkey_str).into_vec().unwrap();
        if decoded.len() != 32 {
            return Err(ValidationError::InvalidPublicKey(format!(
                "Invalid public key length: {} bytes, expected 32",
                decoded.len()
            )));
        }

        Ok(())
    }

    /// Validate channel closure request
    pub fn validate_channel_closure(
        &self,
        channel: &Channel,
        final_nonce: u64,
        force: bool,
    ) -> Result<(), ValidationError> {
        // Only active channels can be closed
        if !channel.is_active() && !channel.is_closing() {
            return Err(ValidationError::InvalidStateUpdate(
                "Channel is not in a closable state".to_string(),
            ));
        }

        // Final nonce must match current nonce
        if final_nonce != channel.nonce {
            return Err(ValidationError::InvalidNonce(format!(
                "Final nonce mismatch: expected {}, got {}",
                channel.nonce, final_nonce
            )));
        }

        // If not forcing close, check challenge period
        if !force && channel.is_closing() {
            if let Some(deadline) = channel.remaining_challenge_period() {
                if deadline > 0 {
                    return Err(ValidationError::InvalidStateUpdate(format!(
                        "Challenge period not expired: {} seconds remaining",
                        deadline
                    )));
                }
            }
        }

        Ok(())
    }

    /// Validate channel age
    pub fn validate_channel_age(&self, channel: &Channel) -> Result<(), ValidationError> {
        let age = channel.age();

        if age > self.config.max_channel_age_sec {
            return Err(ValidationError::ChannelExpired {
                expired_at: channel.created_at + self.config.max_channel_age_sec as i64,
            });
        }

        Ok(())
    }

    /// Check if channel is stale (no updates for extended period)
    pub fn is_channel_stale(&self, channel: &Channel, stale_threshold_sec: u64) -> bool {
        channel.time_since_last_update() > stale_threshold_sec
    }
}

impl Default for StateValidator {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::channel::Channel;
    use solana_sdk::pubkey::Pubkey;

    fn create_test_validator() -> StateValidator {
        // Use relaxed config for testing to avoid timing issues
        StateValidator::with_config(ValidatorConfig {
            max_nonce_jump: 100,
            max_time_drift_ms: 60_000,
            max_channel_age_sec: 86400 * 7,
            min_update_interval_ms: 0, // Disable interval check in tests
        })
    }

    fn create_test_channel() -> Channel {
        let user = Pubkey::new_unique();
        let aggregator = Pubkey::new_unique();
        Channel::new(user, aggregator, 1_000_000, 86400)
    }

    fn create_test_update(channel: &Channel) -> StateUpdateRequest {
        StateUpdateRequest {
            channel_id: channel.channel_id.clone(),
            nonce: channel.nonce + 1,
            user_balance: 900_000,
            merchant_balance: None,
            aggregator_balance: 100_000,
            user_signature: "dummy_signature".to_string(),
            merchant_signature: None,
            timestamp: chrono::Utc::now().timestamp(),
            reference: None,
        }
    }

    #[test]
    fn test_valid_state_update() {
        let validator = create_test_validator();
        let channel = create_test_channel();
        let update = create_test_update(&channel);

        let result = validator.validate_state_update(&channel, &update);
        assert!(result.is_ok());
    }

    #[test]
    fn test_nonce_must_increase() {
        let validator = create_test_validator();
        let channel = create_test_channel();
        let mut update = create_test_update(&channel);

        update.nonce = channel.nonce; // Same nonce

        let result = validator.validate_state_update(&channel, &update);
        assert!(result.is_err());
    }

    #[test]
    fn test_nonce_jump_too_large() {
        let validator = create_test_validator();
        let channel = create_test_channel();
        let mut update = create_test_update(&channel);

        update.nonce = channel.nonce + 200; // Jump of 200 exceeds max of 100

        let result = validator.validate_state_update(&channel, &update);
        assert!(result.is_err());
    }

    #[test]
    fn test_balance_invariant_violation() {
        let validator = create_test_validator();
        let channel = create_test_channel();
        let mut update = create_test_update(&channel);

        // Break the invariant: 900k + 200k != 1M
        update.aggregator_balance = 200_000;

        let result = validator.validate_state_update(&channel, &update);
        assert!(result.is_err());
    }

    #[test]
    fn test_timestamp_drift() {
        let validator = create_test_validator();
        let channel = create_test_channel();
        let mut update = create_test_update(&channel);

        // Set timestamp in the far future
        update.timestamp = chrono::Utc::now().timestamp() + 3600; // 1 hour in future

        let result = validator.validate_state_update(&channel, &update);
        assert!(result.is_err());
    }

    #[test]
    fn test_validate_pubkey() {
        let validator = create_test_validator();

        // Valid Solana pubkey
        let result = validator.validate_pubkey("9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM");
        assert!(result.is_ok());

        // Invalid base58
        let result = validator.validate_pubkey("invalid!@#$%");
        assert!(result.is_err());
    }

    #[test]
    fn test_channel_opening_validation() {
        let validator = create_test_validator();

        // Valid opening
        let result = validator.validate_channel_opening(
            "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM",
            1_000_000,
            86400,
        );
        assert!(result.is_ok());

        // Invalid: zero deposit
        let result = validator.validate_channel_opening(
            "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM",
            0,
            86400,
        );
        assert!(result.is_err());

        // Invalid: challenge period too short
        let result = validator.validate_channel_opening(
            "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM",
            1_000_000,
            30,
        );
        assert!(result.is_err());
    }

    #[test]
    fn test_channel_closure_validation() {
        let validator = create_test_validator();
        let channel = create_test_channel();

        // Valid closure
        let result = validator.validate_channel_closure(&channel, channel.nonce, true);
        assert!(result.is_ok());

        // Invalid: wrong nonce
        let result = validator.validate_channel_closure(&channel, channel.nonce + 1, true);
        assert!(result.is_err());
    }

    #[test]
    fn test_stale_channel_detection() {
        let validator = create_test_validator();
        let mut channel = create_test_channel();

        // Recent update - not stale
        assert!(!validator.is_channel_stale(&channel, 3600));

        // Old update - stale
        channel.last_updated = chrono::Utc::now().timestamp() - 7200; // 2 hours ago
        assert!(validator.is_channel_stale(&channel, 3600)); // 1 hour threshold
    }
}
