use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::{IntoResponse, Json},
    routing::{get, post},
    Router,
};
use octane_core::api::{
    FeeInfo, HealthResponse, RelayRequest, RelayResponse, SimulateRequest, SimulateResponse,
};
use octane_core::relayer::OctaneRelayer;
use std::sync::Arc;
use tokio::net::TcpListener;
use tracing::{error, info, Level};
use tracing_subscriber::fmt::format::FmtSpan;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Initialize tracing
    tracing_subscriber::fmt()
        .with_max_level(Level::INFO)
        .with_span_events(FmtSpan::CLOSE)
        .init();

    // Load environment variables
    dotenvy::dotenv().ok();

    let port = std::env::var("PORT")
        .unwrap_or_else(|_| "3000".to_string())
        .parse::<u16>()
        .unwrap_or(3000);

    let rpc_url = std::env::var("SOLANA_RPC_URL")
        .unwrap_or_else(|_| "https://api.devnet.solana.com".to_string());

    let relayer_key = std::env::var("RELAYER_PRIVATE_KEY")
        .expect("RELAYER_PRIVATE_KEY must be set");

    // Initialize relayer
    let relayer = Arc::new(OctaneRelayer::new(
        rpc_url,
        &relayer_key,
        FeeInfo::default(),
    )?);

    // Build router
    let app = Router::new()
        .route("/health", get(health_check))
        .route("/api/v1/fees", get(get_fees))
        .route("/api/v1/relay", post(relay_transaction))
        .route("/api/v1/simulate", post(simulate_transaction))
        .with_state(relayer);

    // Start server
    let addr = format!("0.0.0.0:{}", port);
    info!("========================================");
    info!("  Biø Octane Relayer (Rust)");
    info!("========================================");
    info!("Server listening on {}", addr);
    info!("========================================\n");

    let listener = TcpListener::bind(&addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}

/// Health check endpoint
async fn health_check(
    State(relayer): State<Arc<OctaneRelayer>>,
) -> impl IntoResponse {
    Json(HealthResponse::new(relayer.pubkey()))
}

/// Get fees endpoint
async fn get_fees(State(relayer): State<Arc<OctaneRelayer>>) -> impl IntoResponse {
    Json(relayer.fee_info())
}

/// Relay transaction endpoint
async fn relay_transaction(
    State(relayer): State<Arc<OctaneRelayer>>,
    Json(request): Json<RelayRequest>,
) -> impl IntoResponse {
    match relayer.relay_transaction(request).await {
        Ok(response) => (StatusCode::OK, Json(response)).into_response(),
        Err(e) => {
            error!("Relay error: {}", e);
            let response = RelayResponse::failure(e.to_string());
            (StatusCode::INTERNAL_SERVER_ERROR, Json(response)).into_response()
        }
    }
}

/// Simulate transaction endpoint
async fn simulate_transaction(
    State(relayer): State<Arc<OctaneRelayer>>,
    Json(request): Json<SimulateRequest>,
) -> impl IntoResponse {
    match relayer.simulate_transaction(request).await {
        Ok(response) => (StatusCode::OK, Json(response)).into_response(),
        Err(e) => {
            error!("Simulation error: {}", e);
            let response = SimulateResponse::failure(e.to_string());
            (StatusCode::INTERNAL_SERVER_ERROR, Json(response)).into_response()
        }
    }
}
