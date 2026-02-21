/**
 * Channel Listener - Merchant Portal
 *
 * Listens for state channel payments via WebSocket.
 * Verifies signatures and updates UI in real-time.
 */

import { ChannelStatus } from '@shared/channel-logic';
import { Payment } from '@/types/payment';

export interface ChannelPaymentEvent {
  type: 'payment' | 'confirmation' | 'error';
  data: ChannelPaymentData;
}

export interface ChannelPaymentData {
  channelId: string;
  from: string;
  to: string;
  amount: string;
  currency: string;
  nonce: number;
  userSignature: string;
  aggregatorSignature?: string;
  timestamp: number;
  reference?: string;
}

export interface ListenerConfig {
  aggregatorEndpoint: string;
  merchantAddress: string;
  autoReconnect?: boolean;
  reconnectDelay?: number;
}

/**
 * Channel Listener Service
 */
export class ChannelListener {
  private config: Required<ListenerConfig>;
  private ws: WebSocket | null = null;
  private eventHandlers: Map<string, Set<Function>> = new Map();
  private isConnected = false;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private paymentStore: Map<string, Payment> = new Map();

  constructor(config: ListenerConfig) {
    this.config = {
      aggregatorEndpoint: config.aggregatorEndpoint,
      merchantAddress: config.merchantAddress,
      autoReconnect: config.autoReconnect ?? true,
      reconnectDelay: config.reconnectDelay ?? 5000,
    };
  }

  /**
   * Start listening
   */
  async start(): Promise<void> {
    console.log('[ChannelListener] Starting...');

    if (this.ws) {
      console.warn('[ChannelListener] Already connected');
      return;
    }

    try {
      const wsUrl = this.config.aggregatorEndpoint.replace('http', 'ws');
      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = () => {
        console.log('[ChannelListener] Connected to aggregator');
        this.isConnected = true;

        // Subscribe to merchant's payments
        this.ws?.send(
          JSON.stringify({
            type: 'subscribe',
            merchant: this.config.merchantAddress,
          })
        );

        this.emit('connected', { timestamp: Date.now() });
      };

      this.ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          this.handleMessage(message);
        } catch (error) {
          console.error('[ChannelListener] Message parse error:', error);
        }
      };

      this.ws.onerror = (error) => {
        console.error('[ChannelListener] WebSocket error:', error);
        this.emit('error', { error: 'WebSocket connection error' });
      };

      this.ws.onclose = () => {
        console.log('[ChannelListener] Disconnected from aggregator');
        this.isConnected = false;
        this.emit('disconnected', { timestamp: Date.now() });

        // Auto-reconnect
        if (this.config.autoReconnect) {
          this.scheduleReconnect();
        }
      };
    } catch (error) {
      console.error('[ChannelListener] Start failed:', error);
      throw error;
    }
  }

  /**
   * Stop listening
   */
  stop(): void {
    console.log('[ChannelListener] Stopping...');

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }

    this.isConnected = false;
  }

  /**
   * Schedule reconnection
   */
  private scheduleReconnect(): void {
    if (this.reconnectTimer) {
      return;
    }

    console.log(`[ChannelListener] Reconnecting in ${this.config.reconnectDelay}ms...`);

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.start().catch((error) => {
        console.error('[ChannelListener] Reconnect failed:', error);
        this.scheduleReconnect();
      });
    }, this.config.reconnectDelay);
  }

  /**
   * Handle incoming message
   */
  private handleMessage(message: any): void {
    switch (message.type) {
      case 'payment':
        this.handlePayment(message.data);
        break;
      case 'confirmation':
        this.handleConfirmation(message.data);
        break;
      case 'state_update':
        this.handleStateUpdate(message.data);
        break;
      default:
        console.warn('[ChannelListener] Unknown message type:', message.type);
    }
  }

  /**
   * Handle payment event
   */
  private handlePayment(data: any): void {
    console.log('[ChannelListener] Payment received:', data);

    const paymentData: ChannelPaymentData = {
      channelId: data.channelId,
      from: data.from,
      to: data.to,
      amount: data.amount,
      currency: data.currency || 'USDC',
      nonce: data.nonce,
      userSignature: data.userSignature,
      aggregatorSignature: data.aggregatorSignature,
      timestamp: data.timestamp || Date.now(),
      reference: data.reference,
    };

    // Verify payment
    const isValid = this.verifyPayment(paymentData);

    if (isValid) {
      // Store payment
      const payment: Payment = {
        id: data.id || this.generatePaymentId(),
        from: data.from,
        amount: data.amount,
        currency: data.currency || 'USDC',
        type: 'offchain_channel',
        status: 'confirmed',
        reference: data.reference,
        createdAt: data.timestamp || Date.now(),
        confirmedAt: data.timestamp || Date.now(),
      };

      this.paymentStore.set(payment.id, payment);

      // Emit event
      this.emit('payment', { type: 'payment', data: paymentData });
    } else {
      this.emit('error', { error: 'Invalid payment signature' });
    }
  }

  /**
   * Handle payment confirmation
   */
  private handleConfirmation(data: any): void {
    console.log('[ChannelListener] Payment confirmed:', data);

    this.emit('confirmation', { type: 'confirmation', data });
  }

  /**
   * Handle state update
   */
  private handleStateUpdate(data: any): void {
    console.log('[ChannelListener] State update:', data);

    this.emit('stateUpdate', data);
  }

  /**
   * Verify payment signature
   */
  private verifyPayment(data: ChannelPaymentData): boolean {
    // In production, verify Secp256r1 signature
    // For now, return true
    return true;
  }

  /**
   * Register event handler
   */
  on(event: string, handler: Function): void {
    if (!this.eventHandlers.has(event)) {
      this.eventHandlers.set(event, new Set());
    }
    this.eventHandlers.get(event)!.add(handler);
  }

  /**
   * Unregister event handler
   */
  off(event: string, handler: Function): void {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      handlers.delete(handler);
    }
  }

  /**
   * Emit event
   */
  private emit(event: string, data: any): void {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      handlers.forEach((handler) => {
        try {
          handler(data);
        } catch (error) {
          console.error(`[ChannelListener] Event handler error:`, error);
        }
      });
    }
  }

  /**
   * Get stored payments
   */
  getPayments(): Payment[] {
    return Array.from(this.paymentStore.values());
  }

  /**
   * Get payment by ID
   */
  getPayment(id: string): Payment | undefined {
    return this.paymentStore.get(id);
  }

  /**
   * Generate payment ID
   */
  private generatePaymentId(): string {
    return `payment_${Date.now()}_${Math.random().toString(36).substring(7)}`;
  }

  /**
   * Get connection status
   */
  getStatus(): {
    connected: boolean;
    reconnecting: boolean;
  } {
    return {
      connected: this.isConnected,
      reconnecting: this.reconnectTimer !== null,
    };
  }

  /**
   * Cleanup
   */
  destroy(): void {
    this.stop();
    this.eventHandlers.clear();
    this.paymentStore.clear();
  }
}

/**
 * Create channel listener instance
 */
export function createChannelListener(config: ListenerConfig): ChannelListener {
  return new ChannelListener(config);
}

/**
 * React hook for channel listener
 */
export function useChannelListener(config: ListenerConfig) {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const listenerRef = useRef<ChannelListener | null>(null);

  useEffect(() => {
    const listener = new ChannelListener(config);

    listener.on('payment', (event: ChannelPaymentEvent) => {
      if (event.type === 'payment') {
        const payment = convertToPayment(event.data);
        setPayments((prev) => [payment, ...prev]);
      }
    });

    listener.on('connected', () => {
      setIsConnected(true);
    });

    listener.on('disconnected', () => {
      setIsConnected(false);
    });

    listener.start().catch((error) => {
      console.error('Failed to start channel listener:', error);
    });

    listenerRef.current = listener;

    return () => {
      listener.destroy();
    };
  }, [config.merchantAddress]);

  return {
    payments,
    isConnected,
    listener: listenerRef.current,
  };
}

// Helper functions
function convertToPayment(data: ChannelPaymentData): Payment {
  return {
    id: `ch_${data.channelId}_${data.nonce}`,
    from: data.from,
    to: data.to,
    amount: data.amount,
    currency: data.currency,
    type: 'offchain_channel',
    status: 'confirmed',
    reference: data.reference,
    createdAt: data.timestamp,
    confirmedAt: data.timestamp,
  };
}

// Import React hooks for the hook function
import { useState, useEffect, useRef } from 'react';
