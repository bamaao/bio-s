/**
 * Aggregator WebSocket Client
 *
 * Manages WebSocket connection to the Rust aggregator for state channel operations.
 * Handles state updates, channel lifecycle events, and real-time notifications.
 */

import { EventEmitter } from 'events';

// WebSocket message types matching the Rust protocol
enum WSMessageType {
  SUBSCRIBE = 'subscribe',
  UNSUBSCRIBE = 'unsubscribe',
  STATE_UPDATE = 'state_update',
  STATE_UPDATE_RESULT = 'state_update_result',
  CHANNEL_OPENED = 'channel_opened',
  CHANNEL_CLOSED = 'channel_closed',
  ERROR = 'error',
  PING = 'ping',
  PONG = 'pong',
}

interface WSMessage {
  msg_type: WSMessageType | string;
  merchant?: string;
  data?: any;
  channel_id?: string;
  state?: any;
}

interface StateUpdateRequest {
  channel_id: string;
  nonce: number;
  // SPEC: 金额必须使用 string 存储 BigNumber，严禁使用 number
  user_balance: string;
  aggregator_balance: string;
  merchant_balance?: string;
  user_signature: string;
  merchant_signature?: string;
  timestamp: number;
  reference?: string;
}

interface StateUpdateResponse {
  success: boolean;
  channel?: any;
  aggregator_signature?: string;
  error?: string;
}

interface AggregatorClientConfig {
  url: string; // WebSocket URL (e.g., ws://localhost:3002)
  reconnectInterval?: number; // Milliseconds
  maxReconnectAttempts?: number;
  pingInterval?: number; // Milliseconds
}

/**
 * Aggregator WebSocket Client
 *
 * Connects to the Rust aggregator for state channel operations.
 */
export class AggregatorClient extends EventEmitter {
  private ws: WebSocket | null = null;
  private config: AggregatorClientConfig;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempts = 0;
  private pingTimer: NodeJS.Timeout | null = null;
  private isManualClose = false;

  constructor(config: AggregatorClientConfig) {
    super();
    this.config = {
      reconnectInterval: config.reconnectInterval || 3000,
      maxReconnectAttempts: config.maxReconnectAttempts || 10,
      pingInterval: config.pingInterval || 30000,
      ...config,
    };
  }

  /**
   * Connect to the aggregator WebSocket server
   */
  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        console.log(`[AggregatorClient] Connecting to ${this.config.url}`);

        this.ws = new WebSocket(this.config.url);
        this.isManualClose = false;

        this.ws.onopen = () => {
          console.log('[AggregatorClient] Connected');
          this.reconnectAttempts = 0;
          this.startPing();
          this.emit('connected');
          resolve();
        };

        this.ws.onmessage = (event) => {
          this.handleMessage(event.data);
        };

        this.ws.onerror = (error) => {
          console.error('[AggregatorClient] WebSocket error:', error);
          this.emit('error', error);
          reject(error);
        };

        this.ws.onclose = () => {
          console.log('[AggregatorClient] Connection closed');
          this.stopPing();
          this.emit('disconnected');

          // Auto-reconnect if not manual close
          if (!this.isManualClose) {
            this.scheduleReconnect();
          }
        };
      } catch (error) {
        console.error('[AggregatorClient] Connection failed:', error);
        reject(error);
      }
    });
  }

  /**
   * Disconnect from the aggregator
   */
  disconnect(): void {
    this.isManualClose = true;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.stopPing();

    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }

    console.log('[AggregatorClient] Disconnected');
  }

  /**
   * Subscribe to channel updates
   *
   * @param channelId - Channel ID to subscribe to
   * @param merchant - Optional merchant identifier
   */
  async subscribe(channelId: string, merchant?: string): Promise<void> {
    const message: WSMessage = {
      msg_type: WSMessageType.SUBSCRIBE,
      channel_id: channelId,
      merchant,
    };

    this.send(message);
    console.log(`[AggregatorClient] Subscribed to channel ${channelId}`);
  }

  /**
   * Unsubscribe from channel updates
   *
   * @param channelId - Channel ID to unsubscribe from
   */
  async unsubscribe(channelId: string): Promise<void> {
    const message: WSMessage = {
      msg_type: WSMessageType.UNSUBSCRIBE,
      channel_id: channelId,
    };

    this.send(message);
    console.log(`[AggregatorClient] Unsubscribed from channel ${channelId}`);
  }

  /**
   * Send state update to aggregator
   *
   * @param request - State update request
   * @returns Promise resolving to state update response
   */
  async sendStateUpdate(request: StateUpdateRequest): Promise<StateUpdateResponse> {
    return new Promise((resolve, reject) => {
      // Set up one-time listener for response
      const timeout = setTimeout(() => {
        this.removeListener('stateUpdateResult', handler);
        reject(new Error('State update timeout'));
      }, 10000); // 10 second timeout

      const handler = (response: StateUpdateResponse) => {
        clearTimeout(timeout);
        if (response.channel?.channel_id === request.channel_id) {
          if (response.success) {
            resolve(response);
          } else {
            reject(new Error(response.error || 'State update failed'));
          }
        }
      };

      this.once('stateUpdateResult', handler);

      // Send the state update
      const message: WSMessage = {
        msg_type: WSMessageType.STATE_UPDATE,
        data: request,
      };

      this.send(message);

      console.log(
        `[AggregatorClient] Sent state update for channel ${request.channel_id}, nonce ${request.nonce}`
      );
    });
  }

  /**
   * Send a WebSocket message
   */
  private send(message: WSMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      const json = JSON.stringify(message);
      this.ws.send(json);
    } else {
      console.error('[AggregatorClient] Cannot send message: WebSocket not connected');
    }
  }

  /**
   * Handle incoming WebSocket message
   */
  private handleMessage(data: string): void {
    try {
      const message: WSMessage = JSON.parse(data);

      console.log('[AggregatorClient] Received message:', message.msg_type);

      switch (message.msg_type) {
        case WSMessageType.STATE_UPDATE_RESULT:
          this.emit('stateUpdateResult', message.data);
          break;

        case WSMessageType.CHANNEL_OPENED:
          this.emit('channelOpened', message.state);
          break;

        case WSMessageType.CHANNEL_CLOSED:
          this.emit('channelClosed', {
            channelId: message.channel_id,
            finalState: message.state,
          });
          break;

        case WSMessageType.ERROR:
          this.emit('aggregatorError', message.data);
          break;

        case WSMessageType.PING:
          // Respond with pong
          this.send({ msg_type: WSMessageType.PONG });
          break;

        case WSMessageType.PONG:
          // Ping received, connection is alive
          break;

        default:
          console.warn('[AggregatorClient] Unknown message type:', message.msg_type);
      }
    } catch (error) {
      console.error('[AggregatorClient] Failed to parse message:', error);
    }
  }

  /**
   * Schedule reconnection attempt
   */
  private scheduleReconnect(): void {
    if (this.reconnectAttempts >= this.config.maxReconnectAttempts!) {
      console.error('[AggregatorClient] Max reconnection attempts reached');
      this.emit('maxReconnectAttemptsReached');
      return;
    }

    this.reconnectAttempts++;

    console.log(
      `[AggregatorClient] Scheduling reconnect in ${this.config.reconnectInterval}ms (attempt ${this.reconnectAttempts})`
    );

    this.reconnectTimer = setTimeout(() => {
      console.log('[AggregatorClient] Reconnecting...');
      this.connect().catch((error) => {
        console.error('[AggregatorClient] Reconnection failed:', error);
      });
    }, this.config.reconnectInterval!);
  }

  /**
   * Start ping/pong heartbeat
   */
  private startPing(): void {
    this.stopPing();

    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.send({ msg_type: WSMessageType.PING });
      }
    }, this.config.pingInterval!);
  }

  /**
   * Stop ping/pong heartbeat
   */
  private stopPing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  /**
   * Check if client is connected
   */
  isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  /**
   * Get connection state
   */
  getConnectionState(): string {
    if (!this.ws) return 'DISCONNECTED';

    switch (this.ws.readyState) {
      case WebSocket.CONNECTING:
        return 'CONNECTING';
      case WebSocket.OPEN:
        return 'CONNECTED';
      case WebSocket.CLOSING:
        return 'CLOSING';
      case WebSocket.CLOSED:
        return 'CLOSED';
      default:
        return 'UNKNOWN';
    }
  }
}

/**
 * Singleton instance manager for aggregator client
 */
class AggregatorClientManager {
  private static instance: AggregatorClient | null = null;

  static getClient(config?: AggregatorClientConfig): AggregatorClient {
    if (!this.instance) {
      if (!config) {
        throw new Error('AggregatorClient config required for first initialization');
      }
      this.instance = new AggregatorClient(config);
    }
    return this.instance;
  }

  static reset(): void {
    if (this.instance) {
      this.instance.disconnect();
      this.instance = null;
    }
  }
}

export default AggregatorClientManager;
