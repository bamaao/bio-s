// HTTP route handlers
// TODO: Implement REST API routes for aggregator

use axum::{
    extract::State,
    response::IntoResponse,
    Json,
};
use serde_json::json;
use std::sync::Arc;

// Placeholder for channel manager state
pub struct AppState {
    // TODO: Add actual state
}

/// Health check endpoint
pub async fn health_check() -> impl IntoResponse {
    Json(json!({
        "status": "healthy",
        "service": "aggregator-server",
    }))
}

/// Get channel info endpoint
pub async fn get_channel(
    State(_state): State<Arc<AppState>>,
    axum::extract::Path(channel_id): axum::extract::Path<String>,
) -> impl IntoResponse {
    Json(json!({
        "channel_id": channel_id,
        "status": "not_implemented",
    }))
}
