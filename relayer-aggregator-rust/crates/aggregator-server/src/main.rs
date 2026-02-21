// Module declarations
mod config;
mod websocket;
mod http;
mod monitoring;

use axum::{
    extract::{Request, State, Path},
    response::IntoResponse,
    Json,
    Router,
    http::StatusCode,
};
use aggregator_core::channel::{Channel, ChannelManager};
use aggregator_core::channel::validator::{StateValidator, ValidatorConfig};
use aggregator_core::crypto::Ed25519Signer;
use aggregator_core::solana::client::SolanaClient;
use aggregator_core::storage::{SledStorage, StorageBackend};
use crate::config::AppConfig;
use crate::websocket::WSServer;
use crate::websocket::WSServerConfig;
use serde_json::json;
use std::sync::Arc;
use tracing::{error, info};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Load configuration
    dotenvy::dotenv().ok();
    let config = AppConfig::from_env()?;

    // Initialize logging
    init_logging(&config);

    info!("Starting Biø Relayer-Aggregator (Rust)");
    info!("Configuration loaded: {}", config.solana_rpc_url);

    // Validate configuration
    config.validate()?;

    // Initialize storage
    info!("Initializing storage at: {:?}", config.db_path);
    std::fs::create_dir_all(config.db_path.parent().unwrap_or_else(|| std::path::Path::new(".")))?;
    let storage = Arc::new(SledStorage::open(&config.db_path)?) as Arc<dyn StorageBackend>;

    // Initialize channel manager
    info!("Initializing channel manager");
    let channel_manager = Arc::new(ChannelManager::new(
        storage.clone(),
        &config.aggregator_keypair_base64,
        config.default_challenge_period_sec,
    )?);

    // Start WebSocket server
    let ws_config = WSServerConfig {
        port: config.ws_port,
        host: config.host.clone(),
        max_connections: config.ws_max_connections,
        heartbeat_interval_sec: config.ws_heartbeat_interval_sec,
        max_message_size: 1024 * 1024, // 1MB
    };

    let ws_server = WSServer::new(ws_config, channel_manager.clone());

    info!("Starting WebSocket server on {}:{}", config.host, config.ws_port);
    tokio::spawn(async move {
        if let Err(e) = ws_server.start().await {
            error!("WebSocket server error: {}", e);
        }
    });

    // Start HTTP server (for REST endpoints)
    info!("Starting HTTP server on {}:{}", config.host, config.http_port);
    start_http_server(config, channel_manager).await?;

    Ok(())
}

/// Initialize tracing/logging
fn init_logging(config: &AppConfig) {
    let filter = tracing_subscriber::EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new(&config.log_level));

    if config.log_format == "json" {
        tracing_subscriber::registry()
            .with(filter)
            .with(tracing_subscriber::fmt::layer().json())
            .init();
    } else {
        tracing_subscriber::registry()
            .with(filter)
            .with(tracing_subscriber::fmt::layer())
            .init();
    }
}

/// Start HTTP server with REST endpoints
async fn start_http_server(
    config: AppConfig,
    channel_manager: Arc<ChannelManager>,
) -> Result<(), Box<dyn std::error::Error>> {
    use axum::{
        extract::Path,
        http::StatusCode,
        response::{IntoResponse, Json},
        routing::{get, post},
        Router,
    };
    use serde_json::json;

    // Build router
    let app = Router::new()
        // Health check
        .route("/health", get(health_check))
        // Metrics
        .route("/metrics", get(metrics_handler))
        // Channel endpoints
        .route("/channels/:id", get(get_channel))
        .route("/channels/user/:pubkey", get(get_user_channels))
        .route("/channels/open", post(open_channel))
        .route("/channels/:id/close", post(close_channel))
        .with_state(channel_manager);

    // Bind HTTP server
    let addr = format!("{}:{}", config.host, config.http_port);
    let listener = tokio::net::TcpListener::bind(&addr).await?;
    info!("HTTP server listening on {}", addr);

    axum::serve(listener, app).await?;

    Ok(())
}

/// Health check handler
async fn health_check() -> impl IntoResponse {
    Json(json!({
        "status": "healthy",
        "timestamp": chrono::Utc::now().to_rfc3339(),
        "version": env!("CARGO_PKG_VERSION")
    }))
}

/// Metrics handler (Prometheus format)
async fn metrics_handler() -> impl IntoResponse {
    // Basic metrics - in production, use proper Prometheus client
    let metrics = format!(
        "# HELP aggregator_up Service availability\n\
         # TYPE aggregator_up gauge\n\
         aggregator_up 1\n\
         # HELP aggregator_channels_total Total number of channels\n\
         # TYPE aggregator_channels_total gauge\n\
         aggregator_channels_total {}\n",
        0 // Would be populated from actual channel count
    );

    metrics
}

/// Get channel by ID
async fn get_channel(
    Path(id): Path<String>,
    State(channel_manager): State<Arc<ChannelManager>>,
) -> impl IntoResponse {
    match channel_manager.get_channel(&id).await {
        Ok(Some(channel)) => Ok(Json(channel.to_state())),
        Ok(None) => Err(StatusCode::NOT_FOUND),
        Err(e) => {
            error!("Error getting channel: {}", e);
            Err(StatusCode::INTERNAL_SERVER_ERROR)
        }
    }
}

/// Get all channels for a user
async fn get_user_channels(
    Path(pubkey): Path<String>,
    State(channel_manager): State<Arc<ChannelManager>>,
) -> impl IntoResponse {
    use solana_sdk::pubkey::Pubkey;
    use std::str::FromStr;

    let pubkey = match Pubkey::from_str(&pubkey) {
        Ok(p) => p,
        Err(_) => return Err(StatusCode::BAD_REQUEST),
    };

    match channel_manager.get_user_channels(&pubkey).await {
        Ok(channels) => {
            let states: Vec<_> = channels.iter().map(|c| c.to_state()).collect();
            Ok(Json(states))
        }
        Err(e) => {
            error!("Error getting user channels: {}", e);
            Err(StatusCode::INTERNAL_SERVER_ERROR)
        }
    }
}

/// Open a new channel
async fn open_channel(
    State(channel_manager): State<Arc<ChannelManager>>,
    Json(request): Json<serde_json::Value>,
) -> impl IntoResponse {
    use aggregator_core::api::OpenChannelRequest;

    let request: OpenChannelRequest = match serde_json::from_value(request) {
        Ok(r) => r,
        Err(e) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({"error": format!("Invalid request: {}", e)})),
            )
                .into_response();
        }
    };

    match channel_manager.open_channel(request).await {
        Ok(response) => Json(response).into_response(),
        Err(e) => {
            error!("Error opening channel: {}", e);
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({"error": e.to_string()})),
            )
                .into_response()
        }
    }
}

/// Close a channel
async fn close_channel(
    Path(id): Path<String>,
    State(channel_manager): State<Arc<ChannelManager>>,
) -> impl IntoResponse {
    match channel_manager.close_channel(&id).await {
        Ok(channel) => Ok(Json(channel.to_state())),
        Err(e) => {
            error!("Error closing channel: {}", e);
            match e {
                aggregator_core::api::AggregatorError::ChannelNotFound(_) => {
                    Err(StatusCode::NOT_FOUND)
                }
                _ => Err(StatusCode::INTERNAL_SERVER_ERROR),
            }
        }
    }
}
