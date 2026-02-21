use crate::websocket::protocol::{WSClientInfo, WSMessage};
use aggregator_core::channel::ChannelManager;
use futures_util::{stream::StreamExt, SinkExt};
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::{broadcast, RwLock};
use tokio_tungstenite::tungstenite::protocol::Message;
use tracing::{debug, error, info, warn};

/// WebSocket server configuration
#[derive(Debug, Clone)]
pub struct WSServerConfig {
    /// WebSocket port
    pub port: u16,

    /// Host to bind to
    pub host: String,

    /// Maximum number of connections
    pub max_connections: usize,

    /// Heartbeat interval in seconds
    pub heartbeat_interval_sec: u64,

    /// Message size limit (bytes)
    pub max_message_size: usize,
}

impl Default for WSServerConfig {
    fn default() -> Self {
        Self {
            port: 3002,
            host: "0.0.0.0".to_string(),
            max_connections: 10000,
            heartbeat_interval_sec: 30,
            max_message_size: 1024 * 1024, // 1MB
        }
    }
}

/// WebSocket server
pub struct WSServer {
    config: WSServerConfig,
    channel_manager: Arc<ChannelManager>,
    clients: Arc<RwLock<HashMap<String, WSClientInfo>>>,
    broadcast_tx: broadcast::Sender<WSMessage>,
}

impl WSServer {
    /// Create a new WebSocket server
    pub fn new(
        config: WSServerConfig,
        channel_manager: Arc<ChannelManager>,
    ) -> Self {
        let (broadcast_tx, _) = broadcast::channel(1000);

        Self {
            config,
            channel_manager,
            clients: Arc::new(RwLock::new(HashMap::new())),
            broadcast_tx,
        }
    }

    /// Start the WebSocket server
    pub async fn start(&self) -> Result<(), Box<dyn std::error::Error>> {
        let addr = format!("{}:{}", self.config.host, self.config.port);
        info!("Starting WebSocket server on {}", addr);

        let listener = tokio::net::TcpListener::bind(&addr).await?;
        info!("WebSocket server listening on {}", addr);

        // Spawn heartbeat task
        self.start_heartbeat_loop().await;

        // Accept connections
        while let Ok((stream, addr)) = listener.accept().await {
            info!("New connection from {}", addr);

            // Check connection limit
            let client_count = self.clients.read().await.len();
            if client_count >= self.config.max_connections {
                warn!("Connection limit reached, rejecting connection from {}", addr);
                continue;
            }

            let ws_stream = tokio_tungstenite::accept_async(stream).await?;

            // Handle connection
            let client_id = uuid::Uuid::new_v4().to_string();
            self.handle_connection(client_id, ws_stream, addr.to_string()).await;
        }

        Ok(())
    }

    /// Handle a WebSocket connection
    async fn handle_connection(
        &self,
        client_id: String,
        ws_stream: tokio_tungstenite::WebSocketStream<tokio::net::TcpStream>,
        remote_addr: String,
    ) {
        // Register client
        {
            let mut clients = self.clients.write().await;
            let mut client_info = WSClientInfo::new(client_id.clone());
            client_info.remote_addr = Some(remote_addr);
            clients.insert(client_id.clone(), client_info);
        }

        let (mut ws_sender, mut ws_receiver) = ws_stream.split();
        let mut broadcast_rx = self.broadcast_tx.subscribe();

        // Clone Arcs for the task
        let clients = self.clients.clone();
        let channel_manager = self.channel_manager.clone();
        let broadcast_tx = self.broadcast_tx.clone();
        let client_id_clone = client_id.clone();

        // Spawn receive task
        let mut recv_task = tokio::spawn(async move {
            while let Some(msg_result) = ws_receiver.next().await {
                match msg_result {
                    Ok(msg) => {
                        if let Err(e) = Self::handle_message(
                            &client_id_clone,
                            msg,
                            &channel_manager,
                            &broadcast_tx,
                            &clients,
                        )
                        .await
                        {
                            error!("Error handling message from {}: {}", client_id_clone, e);
                        }
                    }
                    Err(e) => {
                        error!("WebSocket error from {}: {}", client_id_clone, e);
                        break;
                    }
                }
            }

            // Cleanup on disconnect
            clients.write().await.remove(&client_id_clone);
            info!("Client {} disconnected", client_id_clone);
        });

        // Spawn send task (for broadcasting)
        let mut send_task = tokio::spawn(async move {
            while let Ok(msg) = broadcast_rx.recv().await {
                let json = match msg.to_json() {
                    Ok(j) => j,
                    Err(e) => {
                        error!("Failed to serialize message: {}", e);
                        continue;
                    }
                };

                if ws_sender.send(Message::Text(json)).await.is_err() {
                    break;
                }
            }
        });

        // Wait for either task to complete
        // When one completes, the other will be dropped and cancelled automatically
        tokio::select! {
            _ = &mut recv_task => {
                // recv_task completed, send_task will be dropped
            }
            _ = &mut send_task => {
                // send_task completed, recv_task will be dropped
            }
        }
    }

    /// Handle an incoming WebSocket message
    async fn handle_message(
        client_id: &str,
        msg: Message,
        channel_manager: &Arc<ChannelManager>,
        broadcast_tx: &broadcast::Sender<WSMessage>,
        clients: &Arc<RwLock<HashMap<String, WSClientInfo>>>,
    ) -> Result<(), Box<dyn std::error::Error>> {
        match msg {
            Message::Text(text) => {
                let ws_msg = WSMessage::from_json(&text)?;

                debug!("Received message from client {}: {:?}", client_id, ws_msg.msg_type);

                match ws_msg.msg_type {
                    crate::websocket::protocol::WSMessageType::Subscribe => {
                        Self::handle_subscribe(client_id, ws_msg, broadcast_tx, clients).await?;
                    }
                    crate::websocket::protocol::WSMessageType::Unsubscribe => {
                        Self::handle_unsubscribe(client_id, ws_msg, broadcast_tx, clients).await?;
                    }
                    crate::websocket::protocol::WSMessageType::StateUpdate => {
                        Self::handle_state_update(client_id, ws_msg, channel_manager, broadcast_tx)
                            .await?;
                    }
                    crate::websocket::protocol::WSMessageType::Ping => {
                        let pong = WSMessage::pong();
                        let _ = broadcast_tx.send(pong);
                    }
                    _ => {
                        warn!("Unhandled message type: {:?}", ws_msg.msg_type);
                    }
                }

                Ok(())
            }
            Message::Ping(_) => {
                // Respond with pong
                Ok(())
            }
            Message::Close(_) => {
                info!("Client {} requested close", client_id);
                Err("Connection closed by client".into())
            }
            _ => Ok(()),
        }
    }

    /// Handle subscribe message
    async fn handle_subscribe(
        client_id: &str,
        msg: WSMessage,
        broadcast_tx: &broadcast::Sender<WSMessage>,
        clients: &Arc<RwLock<HashMap<String, WSClientInfo>>>,
    ) -> Result<(), Box<dyn std::error::Error>> {
        let channel_id = msg.channel_id.ok_or("Missing channel_id")?;

        // Update client subscription
        let mut clients = clients.write().await;
        if let Some(client) = clients.get_mut(client_id) {
            client.subscribe(channel_id.clone());
        }

        info!("Client {} subscribed to channel {}", client_id, channel_id);

        // Send confirmation
        let response = WSMessage::subscribe(channel_id.clone(), msg.merchant);
        let _ = broadcast_tx.send(response);

        Ok(())
    }

    /// Handle unsubscribe message
    async fn handle_unsubscribe(
        client_id: &str,
        msg: WSMessage,
        broadcast_tx: &broadcast::Sender<WSMessage>,
        clients: &Arc<RwLock<HashMap<String, WSClientInfo>>>,
    ) -> Result<(), Box<dyn std::error::Error>> {
        let channel_id = msg.channel_id.ok_or("Missing channel_id")?;

        // Update client subscription
        let mut clients = clients.write().await;
        if let Some(client) = clients.get_mut(client_id) {
            client.unsubscribe(&channel_id);
        }

        info!("Client {} unsubscribed from channel {}", client_id, channel_id);

        // Send confirmation
        let response = WSMessage::unsubscribe(channel_id);
        let _ = broadcast_tx.send(response);

        Ok(())
    }

    /// Handle state update message
    async fn handle_state_update(
        client_id: &str,
        msg: WSMessage,
        channel_manager: &Arc<ChannelManager>,
        broadcast_tx: &broadcast::Sender<WSMessage>,
    ) -> Result<(), Box<dyn std::error::Error>> {
        let update = msg
            .as_state_update()
            .ok_or("Invalid state update message")?;

        match channel_manager.process_state_update(update).await {
            Ok(response) => {
                let ws_response = WSMessage::state_update_result(
                    true,
                    Some(response.channel),
                    Some(response.aggregator_signature),
                    None,
                );

                let _ = broadcast_tx.send(ws_response);
            }
            Err(e) => {
                let ws_response = WSMessage::state_update_result(false, None, None, Some(e.to_string()));
                let _ = broadcast_tx.send(ws_response);
            }
        }

        Ok(())
    }

    /// Start heartbeat loop
    async fn start_heartbeat_loop(&self) {
        let broadcast_tx = self.broadcast_tx.clone();
        let interval_sec = self.config.heartbeat_interval_sec;

        tokio::spawn(async move {
            let mut interval = tokio::time::interval(tokio::time::Duration::from_secs(interval_sec));

            loop {
                interval.tick().await;
                let ping = WSMessage::ping();
                let _ = broadcast_tx.send(ping);
            }
        });
    }

    /// Broadcast a message to all subscribed clients
    pub async fn broadcast(&self, msg: WSMessage) {
        let _ = self.broadcast_tx.send(msg);
    }

    /// Get number of connected clients
    pub async fn client_count(&self) -> usize {
        self.clients.read().await.len()
    }

    /// Get client info
    pub async fn get_client(&self, client_id: &str) -> Option<WSClientInfo> {
        self.clients.read().await.get(client_id).cloned()
    }
}
