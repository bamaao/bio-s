use aggregator_core::channel::{Channel, ChannelError};
use aggregator_core::channel::validator::StateValidator;
use aggregator_core::api::{StateUpdateRequest, ChannelStatus};
use solana_sdk::pubkey::Pubkey;

#[test]
fn test_channel_creation() {
    let user = Pubkey::new_unique();
    let aggregator = Pubkey::new_unique();
    let channel = Channel::new(user, aggregator, 1_000_000, 86400);

    assert!(channel.verify_invariant());
    assert_eq!(channel.user_balance, 1_000_000);
    assert_eq!(channel.aggregator_balance, 0);
    assert_eq!(channel.nonce, 0);
    assert!(channel.is_active());
}

#[test]
fn test_channel_state_update() {
    let user = Pubkey::new_unique();
    let aggregator = Pubkey::new_unique();
    let mut channel = Channel::new(user, aggregator, 1_000_000, 86400);

    let result = channel.apply_update(
        900_000,
        100_000,
        None,
        1,
        chrono::Utc::now().timestamp(),
    );

    assert!(result.is_ok());
    assert_eq!(channel.nonce, 1);
    assert!(channel.verify_invariant());
}

#[test]
fn test_nonce_must_increase() {
    let user = Pubkey::new_unique();
    let aggregator = Pubkey::new_unique();
    let channel = Channel::new(user, aggregator, 1_000_000, 86400);

    let result = channel.apply_update(
        900_000,
        100_000,
        None,
        0, // Same nonce
        chrono::Utc::now().timestamp(),
    );

    assert!(matches!(result, Err(ChannelError::NonceNotIncreasing { .. })));
}

#[test]
fn test_balance_invariant_violation() {
    let user = Pubkey::new_unique();
    let aggregator = Pubkey::new_unique();
    let mut channel = Channel::new(user, aggregator, 1_000_000, 86400);

    // Try to set balances that don't sum to total
    let result = channel.apply_update(
        900_000,
        200_000, // 900k + 200k != 1M
        None,
        1,
        chrono::Utc::now().timestamp(),
    );

    assert!(matches!(result, Err(ChannelError::BalanceInvariantViolation { .. })));
}

#[test]
fn test_channel_close_flow() {
    let user = Pubkey::new_unique();
    let aggregator = Pubkey::new_unique();
    let mut channel = Channel::new(user, aggregator, 1_000_000, 86400);

    // Initiate close
    let result = channel.initiate_close(86400);
    assert!(result.is_ok());
    assert!(channel.is_closing());

    // Try to close before challenge period expires
    let result = channel.close();
    assert!(matches!(result, Err(ChannelError::ChallengePeriodNotExpired { .. })));

    // Force close
    let result = channel.force_close();
    assert!(result.is_ok());
    assert!(channel.is_closed());
}

#[test]
fn test_validator_accepts_valid_update() {
    let validator = StateValidator::new();
    let user = Pubkey::new_unique();
    let aggregator = Pubkey::new_unique();
    let channel = Channel::new(user, aggregator, 1_000_000, 86400);

    let update = StateUpdateRequest {
        channel_id: channel.channel_id.clone(),
        nonce: channel.nonce + 1,
        user_balance: 900_000,
        merchant_balance: None,
        aggregator_balance: 100_000,
        user_signature: "dummy_signature".to_string(),
        merchant_signature: None,
        timestamp: chrono::Utc::now().timestamp(),
        reference: None,
    };

    // Note: Signature validation would fail with dummy signature,
    // but validation logic should pass
    assert!(validator.validate_nonce(&channel, &update).is_ok());
    assert!(validator.validate_balance_invariant(&channel, &update).is_ok());
}

#[test]
fn test_validator_rejects_invalid_nonce() {
    let validator = StateValidator::new();
    let user = Pubkey::new_unique();
    let aggregator = Pubkey::new_unique();
    let channel = Channel::new(user, aggregator, 1_000_000, 86400);

    let mut update = StateUpdateRequest {
        channel_id: channel.channel_id.clone(),
        nonce: channel.nonce, // Same nonce - not increasing
        user_balance: 900_000,
        merchant_balance: None,
        aggregator_balance: 100_000,
        user_signature: "dummy_signature".to_string(),
        merchant_signature: None,
        timestamp: chrono::Utc::now().timestamp(),
        reference: None,
    };

    assert!(validator.validate_state_update(&channel, &update).is_err());
}

#[test]
fn test_channel_with_merchant() {
    let user = Pubkey::new_unique();
    let aggregator = Pubkey::new_unique();
    let merchant = Pubkey::new_unique();

    let mut channel = Channel::new_with_merchant(user, aggregator, merchant, 1_000_000, 86400);

    assert!(channel.verify_invariant());

    let result = channel.apply_update(
        700_000,
        200_000,
        Some(100_000),
        1,
        chrono::Utc::now().timestamp(),
    );

    assert!(result.is_ok());
    assert!(channel.verify_invariant());
}

#[test]
fn test_channel_status_transitions() {
    let user = Pubkey::new_unique();
    let aggregator = Pubkey::new_unique();
    let mut channel = Channel::new(user, aggregator, 1_000_000, 86400);

    assert_eq!(channel.status, ChannelStatus::Open);

    channel.initiate_close(86400).unwrap();
    assert_eq!(channel.status, ChannelStatus::Closing);

    channel.force_close().unwrap();
    assert_eq!(channel.status, ChannelStatus::Closed);
}

#[test]
fn test_remaining_challenge_period() {
    let user = Pubkey::new_unique();
    let aggregator = Pubkey::new_unique();
    let mut channel = Channel::new(user, aggregator, 1_000_000, 86400);

    // No challenge period when not closing
    assert!(channel.remaining_challenge_period().is_none());

    channel.initiate_close(3600).unwrap();

    let remaining = channel.remaining_challenge_period();
    assert!(remaining.is_some());
    assert!(remaining.unwrap() > 0 && remaining.unwrap() <= 3600);
}
