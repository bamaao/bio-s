use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use base64::Engine;

/// Application configuration
///
/// Loaded from environment variables and .env file
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    /// Aggregator's Ed25519 keypair (base64 encoded)
    pub aggregator_keypair_base64: String,

    /// Aggregator's public key (for reference)
    pub aggregator_pubkey: String,

    /// Solana RPC URL
    pub solana_rpc_url: String,

    /// Optional Solana WebSocket URL
    pub solana_wss_url: Option<String>,

    /// State channel program ID
    pub state_channel_program_id: String,

    /// HTTP server port
    pub http_port: u16,

    /// WebSocket server port
    pub ws_port: u16,

    /// Server host
    pub host: String,

    /// Database path
    pub db_path: PathBuf,

    /// Maximum channel amount in lamports
    pub max_channel_amount_lamports: u64,

    /// Default challenge period in seconds
    pub default_challenge_period_sec: u64,

    /// Maximum nonce jump
    pub max_nonce_jump: u64,

    /// Maximum time drift in milliseconds
    pub max_time_drift_ms: i64,

    /// Enable signature verification
    pub enable_signature_verification: bool,

    /// Validate merchant signatures
    pub validate_merchant_signatures: bool,

    /// RUST_LOG level
    pub log_level: String,

    /// Log format (json or text)
    pub log_format: String,

    /// Log directory
    pub log_dir: PathBuf,

    /// Enable metrics
    pub metrics_enabled: bool,

    /// Metrics port
    pub metrics_port: u16,

    /// Health check port
    pub health_check_port: u16,

    /// WebSocket heartbeat interval (seconds)
    pub ws_heartbeat_interval_sec: u64,

    /// Maximum WebSocket connections
    pub ws_max_connections: usize,
}

impl AppConfig {
    /// Load configuration from environment
    ///
    /// Reads from .env file and environment variables
    pub fn from_env() -> Result<Self, config::ConfigError> {
        let mut settings = config::Config::default();

        // Load .env file first
        if let Ok(path) = std::env::var("ENV_FILE") {
            settings.merge(config::File::with_name(&path))?;
        } else {
            settings.merge(config::File::with_name(".env").required(false))?;
        }

        // Override with environment variables
        settings.merge(config::Environment::default())?;

        // Try to convert to AppConfig, but provide defaults if missing
        let config = AppConfig::from_config_helper(&settings)?;

        Ok(config)
    }

    /// Helper to build config with defaults
    fn from_config_helper(settings: &config::Config) -> Result<Self, config::ConfigError> {
        Ok(Self {
            aggregator_keypair_base64: settings
                .get("AGGREGATOR_KEYPAIR_BASE64")
                .unwrap_or_else(|_| {
                    // Generate a test keypair for development
                    let keypair = solana_sdk::signature::Keypair::new();
                    base64::engine::general_purpose::STANDARD.encode(&keypair.to_bytes())
                }),

            aggregator_pubkey: settings
                .get("AGGREGATOR_PUBKEY")
                .unwrap_or_else(|_| String::new()),

            solana_rpc_url: settings
                .get("SOLANA_RPC_URL")
                .unwrap_or("https://api.devnet.solana.com".to_string()),

            solana_wss_url: settings.get("SOLANA_WSS_URL").ok(),

            state_channel_program_id: settings
                .get("STATE_CHANNEL_PROGRAM_ID")
                .unwrap_or_else(|_| {
                    "StateCh1nProgram111111111111111111111111111".to_string()
                }),

            http_port: settings.get("PORT").unwrap_or(3001),

            ws_port: settings.get("WS_PORT").unwrap_or(3002),

            host: settings.get("HOST").unwrap_or("0.0.0.0".to_string()),

            db_path: settings
                .get("DB_PATH")
                .unwrap_or(PathBuf::from("./data/aggregator.db")),

            max_channel_amount_lamports: settings
                .get("MAX_CHANNEL_AMOUNT_LAMPORTS")
                .unwrap_or(10_000_000_000), // 10 SOL

            default_challenge_period_sec: settings
                .get("DEFAULT_CHALLENGE_PERIOD_SEC")
                .unwrap_or(86400), // 24 hours

            max_nonce_jump: settings.get("MAX_NONCE_JUMP").unwrap_or(100),

            max_time_drift_ms: settings.get("MAX_TIME_DRIFT_MS").unwrap_or(60000), // 1 minute

            enable_signature_verification: settings
                .get("ENABLE_SIGNATURE_VERIFICATION")
                .unwrap_or(true),

            validate_merchant_signatures: settings
                .get("VALIDATE_MERCHANT_SIGNATURES")
                .unwrap_or(true),

            log_level: settings.get("RUST_LOG").unwrap_or("info".to_string()),

            log_format: settings.get("LOG_FORMAT").unwrap_or("json".to_string()),

            log_dir: settings.get("LOG_DIR").unwrap_or(PathBuf::from("./logs")),

            metrics_enabled: settings.get("METRICS_ENABLED").unwrap_or(true),

            metrics_port: settings.get("METRICS_PORT").unwrap_or(9090),

            health_check_port: settings.get("HEALTH_CHECK_PORT").unwrap_or(9091),

            ws_heartbeat_interval_sec: settings
                .get("WS_HEARTBEAT_INTERVAL_SEC")
                .unwrap_or(30),

            ws_max_connections: settings.get("WS_MAX_CONNECTIONS").unwrap_or(10000),
        })
    }

    /// Validate configuration
    pub fn validate(&self) -> Result<(), ConfigError> {
        // Check if aggregator keypair is valid base64
        let keypair_bytes = base64::engine::general_purpose::STANDARD
            .decode(&self.aggregator_keypair_base64)
            .map_err(|_| ConfigError::InvalidKeypair("Invalid base64 encoding".to_string()))?;

        if keypair_bytes.len() != 64 {
            return Err(ConfigError::InvalidKeypair(format!(
                "Invalid keypair length: {} bytes (expected 64)",
                keypair_bytes.len()
            )));
        }

        // Validate ports
        if self.http_port == self.ws_port {
            return Err(ConfigError::InvalidPort(
                "HTTP and WebSocket ports must be different".to_string(),
            ));
        }

        if self.http_port == self.metrics_port {
            return Err(ConfigError::InvalidPort(
                "HTTP and metrics ports must be different".to_string(),
            ));
        }

        // Validate Solana URL
        if !self.solana_rpc_url.starts_with("http://") && !self.solana_rpc_url.starts_with("https://") {
            return Err(ConfigError::InvalidUrl(format!(
                "Invalid Solana RPC URL: {}",
                self.solana_rpc_url
            )));
        }

        Ok(())
    }

    /// Get RPC URL with priority for WSS if available
    pub fn get_primary_rpc_url(&self) -> &str {
        &self.solana_rpc_url
    }

    /// Check if running in development mode
    pub fn is_dev(&self) -> bool {
        self.solana_rpc_url.contains("devnet") || self.solana_rpc_url.contains("localhost")
    }
}

/// Configuration errors
#[derive(Debug, thiserror::Error)]
pub enum ConfigError {
    #[error("Invalid keypair: {0}")]
    InvalidKeypair(String),

    #[error("Invalid port: {0}")]
    InvalidPort(String),

    #[error("Invalid URL: {0}")]
    InvalidUrl(String),

    #[error("Missing required configuration: {0}")]
    MissingConfig(String),
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_config_validation() {
        let config = AppConfig {
            aggregator_keypair_base64: "invalid".to_string(),
            aggregator_pubkey: String::new(),
            solana_rpc_url: "invalid_url".to_string(),
            solana_wss_url: None,
            state_channel_program_id: String::new(),
            http_port: 3001,
            ws_port: 3001, // Same as http_port
            host: "0.0.0.0".to_string(),
            db_path: PathBuf::new(),
            max_channel_amount_lamports: 0,
            default_challenge_period_sec: 0,
            max_nonce_jump: 0,
            max_time_drift_ms: 0,
            enable_signature_verification: true,
            validate_merchant_signatures: true,
            log_level: "info".to_string(),
            log_format: "json".to_string(),
            log_dir: PathBuf::new(),
            metrics_enabled: true,
            metrics_port: 9090,
            health_check_port: 9091,
            ws_heartbeat_interval_sec: 30,
            ws_max_connections: 10000,
        };

        assert!(config.validate().is_err());
    }
}
