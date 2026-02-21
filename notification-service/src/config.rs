use serde::{Deserialize, Serialize};
use std::time::Duration;

/// Configuration errors
#[derive(Debug, thiserror::Error)]
pub enum ConfigError {
    #[error("Environment variable error: {0}")]
    EnvVarError(String),

    #[error("Parse error: {0}")]
    ParseError(String),
}

/// Notification service configuration
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotificationConfig {
    /// WebSocket server port
    pub ws_port: u16,

    /// Server host
    pub host: String,

    /// Solana RPC URL
    pub solana_rpc_url: String,

    /// Helius Webhook URL (optional)
    pub helius_webhook_url: Option<String>,

    /// Helius API Key (optional)
    pub helius_api_key: Option<String>,

    /// Webhook max retries
    pub webhook_max_retries: u32,

    /// Webhook timeout (seconds)
    pub webhook_timeout_sec: u64,
}

impl Default for NotificationConfig {
    fn default() -> Self {
        Self {
            ws_port: 4000,
            host: "0.0.0.0".to_string(),
            solana_rpc_url: "https://api.devnet.solana.com".to_string(),
            helius_webhook_url: None,
            helius_api_key: None,
            webhook_max_retries: 3,
            webhook_timeout_sec: 10,
        }
    }
}

impl NotificationConfig {
    /// Load from environment
    pub fn from_env() -> Result<Self, ConfigError> {
        dotenvy::dotenv().ok();

        let port = std::env::var("WS_PORT").unwrap_or_else(|_| String::from("4000"));

        let ws_port = port
            .parse::<u16>()
            .map_err(|e| ConfigError::ParseError(format!("Invalid WS_PORT: {}", e)))?;

        Ok(Self {
            ws_port,
            host: std::env::var("HOST").unwrap_or("0.0.0.0".to_string()),
            solana_rpc_url: std::env::var("SOLANA_RPC_URL")
                .unwrap_or("https://api.devnet.solana.com".to_string()),
            helius_webhook_url: std::env::var("HELIUS_WEBHOOK_URL").ok(),
            helius_api_key: std::env::var("HELIUS_API_KEY").ok(),
            webhook_max_retries: std::env::var("WEBHOOK_MAX_RETRIES")
                .unwrap_or_else(|_| String::from("3"))
                .parse()
                .map_err(|e| ConfigError::ParseError(format!("Invalid WEBHOOK_MAX_RETRIES: {}", e)))?,
            webhook_timeout_sec: std::env::var("WEBHOOK_TIMEOUT_SEC")
                .unwrap_or_else(|_| String::from("10"))
                .parse()
                .map_err(|e| ConfigError::ParseError(format!("Invalid WEBHOOK_TIMEOUT_SEC: {}", e)))?,
        })
    }

    pub fn webhook_timeout(&self) -> Duration {
        Duration::from_secs(self.webhook_timeout_sec)
    }
}
