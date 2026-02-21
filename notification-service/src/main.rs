//! Notification service binary entry point

use notification_service::NotificationService;
use tracing::{error, info, Level};
use tracing_subscriber::{fmt, prelude::*, EnvFilter};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Initialize tracing
    let env_filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("info"));

    tracing_subscriber::registry()
        .with(fmt::layer().with_writer(std::io::stdout))
        .with(env_filter)
        .init();

    info!("🔔 Starting Biø Notification Service");

    // Load configuration
    let config = notification_service::NotificationConfig::from_env()?;
    info!("Configuration loaded successfully");
    info!("WebSocket server will listen on {}:{}", config.host, config.ws_port);

    // Create notification service
    let service = NotificationService::new(config)?;
    info!("Notification service initialized");

    // Start WebSocket server
    info!("🚀 Starting WebSocket server...");
    if let Err(e) = service.start_server().await {
        error!("Server error: {}", e);
        return Err(e.into());
    }

    Ok(())
}
