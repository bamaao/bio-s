use serde::{Deserialize, Serialize};
use solana_sdk::signature::Signature;

/// Relay transaction request
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RelayRequest {
    /// Base64-encoded transaction (legacy or versioned)
    pub transaction: String,
}

/// Relay transaction response
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RelayResponse {
    /// Whether the relay was successful
    pub success: bool,

    /// Transaction signature (if successful)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub signature: Option<String>,

    /// Error message (if failed)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

impl RelayResponse {
    /// Create a successful response
    pub fn success(signature: Signature) -> Self {
        Self {
            success: true,
            signature: Some(signature.to_string()),
            error: None,
        }
    }

    /// Create a failed response
    pub fn failure(error: impl Into<String>) -> Self {
        Self {
            success: false,
            signature: None,
            error: Some(error.into()),
        }
    }
}

/// Simulate transaction request
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SimulateRequest {
    /// Base64-encoded transaction
    pub transaction: String,
}

/// Simulate transaction response
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SimulateResponse {
    /// Whether simulation was successful
    pub success: bool,

    /// Simulation result (if successful)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<SimulationResult>,

    /// Error message (if failed)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

impl SimulateResponse {
    /// Create a successful response
    pub fn success(result: SimulationResult) -> Self {
        Self {
            success: true,
            result: Some(result),
            error: None,
        }
    }

    /// Create a failed response
    pub fn failure(error: impl Into<String>) -> Self {
        Self {
            success: false,
            result: None,
            error: Some(error.into()),
        }
    }
}

/// Simulation result
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SimulationResult {
    /// Whether the transaction would succeed
    pub success: bool,

    /// Units consumed
    pub units_consumed: u64,

    /// Logs from simulation
    pub logs: Vec<String>,

    /// Return data (base64 encoded)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub return_data: Option<String>,

    /// Error if simulation failed
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// Fee information
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FeeInfo {
    /// Base fee in lamports
    pub lamports: u64,

    /// Priority fee in lamports
    pub priority_fee: u64,
}

impl FeeInfo {
    /// Create default fee info (5000 lamports, matching TS version)
    pub fn default() -> Self {
        Self {
            lamports: 5000,
            priority_fee: 0,
        }
    }

    /// Create custom fee info
    pub fn new(lamports: u64, priority_fee: u64) -> Self {
        Self {
            lamports,
            priority_fee,
        }
    }

    /// Calculate total fee
    pub fn total(&self) -> u64 {
        self.lamports + self.priority_fee
    }
}

/// Health check response
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HealthResponse {
    /// Service status
    pub status: String,

    /// Relayer address
    pub relayer: String,

    /// Version
    pub version: &'static str,
}

impl HealthResponse {
    /// Create health response
    pub fn new(relayer_address: String) -> Self {
        Self {
            status: "ok".to_string(),
            relayer: relayer_address,
            version: env!("CARGO_PKG_VERSION"),
        }
    }
}

/// Metrics response
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MetricsResponse {
    /// Total transactions relayed
    pub total_relayed: u64,

    /// Successful transactions
    pub successful: u64,

    /// Failed transactions
    pub failed: u64,

    /// Average relay time (ms)
    pub avg_relay_time_ms: f64,

    /// Current fee
    pub current_fee: FeeInfo,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_relay_response() {
        let success = RelayResponse::success(Signature::default());
        assert!(success.success);
        assert!(success.signature.is_some());
        assert!(success.error.is_none());

        let failure = RelayResponse::failure("test error");
        assert!(!failure.success);
        assert!(failure.error.is_some());
    }

    #[test]
    fn test_fee_info() {
        let fee = FeeInfo::default();
        assert_eq!(fee.lamports, 5000);
        assert_eq!(fee.priority_fee, 0);
        assert_eq!(fee.total(), 5000);

        let custom = FeeInfo::new(10000, 2000);
        assert_eq!(custom.total(), 12000);
    }
}
