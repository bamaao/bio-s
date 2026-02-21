/**
 * Biø Merchant SDK
 *
 * Easy integration for merchants to accept biometric payments.
 * Supports WebSocket, BLE, and Solana Pay QR codes.
 */

import { PublicKey, Connection } from '@solana/web3.js';
import { BigNumber } from 'bignumber.js';
import WebSocket from 'ws';
import { EventEmitter } from 'events';

export interface MerchantConfig {
  merchantWallet: string | PublicKey;
  aggregatorEndpoint: string;
  solanaRpcUrl?: string;
  enableWebSocket?: boolean;
  enableBLE?: boolean;
  autoStartListeners?: boolean;
}

export interface PaymentRequest {
  amount: BigNumber | number | string;
  currency: string;
  reference?: string;
  memo?: string;
}

export interface PaymentEvent {
  type: 'payment' | 'confirmation' | 'error';
  data: PaymentData;
}

export interface PaymentData {
  from: string;
  amount: string;
  currency: string;
  reference?: string;
  timestamp: number;
  signature?: string;
  status: 'pending' | 'confirmed' | 'failed';
}

export interface QRCodeResult {
  qrCodeData: string;
  reference: string;
  amount?: BigNumber;
  imageUrl?: string;
}

/**
 * Biø Merchant Client
 *
 * Main entry point for merchant payment integration.
 */
export class BioPayClient extends EventEmitter {
  private config: Required<MerchantConfig>;
  private merchantWallet: PublicKey;
  private connection: Connection;
  private wsClient: WebSocket | null = null;
  private isConnected = false;

  constructor(config: MerchantConfig) {
    super();

    this.merchantWallet =
      config.merchantWallet instanceof PublicKey
        ? config.merchantWallet
        : new PublicKey(config.merchantWallet);

    this.config = {
      merchantWallet: this.merchantWallet.toBase58(),
      aggregatorEndpoint: config.aggregatorEndpoint,
      solanaRpcUrl: config.solanaRpcUrl || 'https://api.devnet.solana.com',
      enableWebSocket: config.enableWebSocket !== false,
      enableBLE: config.enableBLE || false,
      autoStartListeners: config.autoStartListeners !== false,
    };

    this.connection = new Connection(this.config.solanaRpcUrl);

    if (this.config.autoStartListeners) {
      this.start();
    }
  }

  /**
   * Create a payment request (Solana Pay QR code)
   *
   * @param request - Payment request details
   * @returns QR code data and reference
   */
  createPaymentRequest(request: PaymentRequest): QRCodeResult {
    const amount = new BigNumber(request.amount);
    const reference = request.reference || this.generateReference();

    // Build Solana Pay URL
    const params = new URLSearchParams({
      amount: amount.toFixed(),
      reference: reference,
      currency: request.currency,
    });

    if (request.memo) {
      params.set('memo', request.memo);
    }

    const solanaPayUrl = `solana:${this.merchantWallet.toBase58()}?${params.toString()}`;

    console.log('[BioPayClient] Created payment request:', {
      amount: amount.toFixed(),
      reference,
      url: solanaPayUrl,
    });

    return {
      qrCodeData: solanaPayUrl,
      reference,
      amount,
    };
  }

  /**
   * Start listening for payments
   */
  async start(): Promise<void> {
    console.log('[BioPayClient] Starting payment listeners...');

    if (this.config.enableWebSocket) {
      await this.startWebSocketListener();
    }

    if (this.config.enableBLE) {
      // BLE listener would be started here
      console.log('[BioPayClient] BLE listener not yet implemented');
    }

    this.isConnected = true;
  }

  /**
   * Stop listening for payments
   */
  async stop(): Promise<void> {
    console.log('[BioPayClient] Stopping payment listeners...');

    if (this.wsClient) {
      this.wsClient.close();
      this.wsClient = null;
    }

    this.isConnected = false;
  }

  /**
   * Start WebSocket listener for real-time payments
   */
  private async startWebSocketListener(): Promise<void> {
    try {
      console.log('[BioPayClient] Connecting to aggregator WebSocket...');

      const wsUrl = this.config.aggregatorEndpoint.replace('http', 'ws');
      this.wsClient = new WebSocket(wsUrl);

      this.wsClient.on('open', () => {
        console.log('[BioPayClient] WebSocket connected');

        // Subscribe to merchant's payments
        this.wsClient!.send(
          JSON.stringify({
            type: 'subscribe',
            merchant: this.merchantWallet.toBase58(),
          })
        );
      });

      this.wsClient.on('message', (data: WebSocket.Data) => {
        try {
          const message = JSON.parse(data.toString());

          if (message.type === 'payment') {
            this.handlePaymentMessage(message.data);
          } else if (message.type === 'confirmation') {
            this.handleConfirmationMessage(message.data);
          }
        } catch (error) {
          console.error('[BioPayClient] WebSocket message error:', error);
        }
      });

      this.wsClient.on('error', (error) => {
        console.error('[BioPayClient] WebSocket error:', error);
        this.emit('error', { error: 'WebSocket connection error' });
      });

      this.wsClient.on('close', () => {
        console.log('[BioPayClient] WebSocket closed');
        this.isConnected = false;

        // Auto-reconnect after 5 seconds
        setTimeout(() => {
          if (this.config.enableWebSocket) {
            this.startWebSocketListener();
          }
        }, 5000);
      });
    } catch (error) {
      console.error('[BioPayClient] Failed to start WebSocket listener:', error);
      throw error;
    }
  }

  /**
   * Handle incoming payment message
   */
  private handlePaymentMessage(data: any): void {
    console.log('[BioPayClient] Payment received:', data);

    const payment: PaymentData = {
      from: data.from,
      amount: data.amount,
      currency: data.currency || 'USDC',
      reference: data.reference,
      timestamp: data.timestamp || Date.now(),
      status: 'pending',
    };

    this.emit('payment', { type: 'payment', data: payment });
  }

  /**
   * Handle payment confirmation message
   */
  private handleConfirmationMessage(data: any): void {
    console.log('[BioPayClient] Payment confirmed:', data);

    const payment: PaymentData = {
      from: data.from,
      amount: data.amount,
      currency: data.currency || 'USDC',
      reference: data.reference,
      timestamp: data.timestamp || Date.now(),
      signature: data.signature,
      status: 'confirmed',
    };

    this.emit('confirmation', { type: 'confirmation', data: payment });
  }

  /**
   * Verify a payment on-chain
   */
  async verifyPayment(signature: string): Promise<boolean> {
    try {
      const transaction = await this.connection.getTransaction(signature, {
        maxSupportedTransactionVersion: 0,
      });

      return transaction !== null;
    } catch (error) {
      console.error('[BioPayClient] Verification failed:', error);
      return false;
    }
  }

  /**
   * Get payment history
   */
  async getPaymentHistory(limit: number = 50): Promise<PaymentData[]> {
    // In production, fetch from your backend
    return [];
  }

  /**
   * Get merchant balance
   */
  async getBalance(): Promise<BigNumber> {
    try {
      const balance = await this.connection.getBalance(this.merchantWallet);
      return new BigNumber(balance);
    } catch (error) {
      console.error('[BioPayClient] Failed to get balance:', error);
      return new BigNumber(0);
    }
  }

  /**
   * Generate unique reference
   */
  private generateReference(): string {
    return `ref_${Date.now()}_${Math.random().toString(36).substring(7)}`;
  }

  /**
   * Check connection status
   */
  getStatus(): {
    connected: boolean;
    websocketConnected: boolean;
  } {
    return {
      connected: this.isConnected,
      websocketConnected: this.wsClient?.readyState === WebSocket.OPEN,
    };
  }

  /**
   * Cleanup and close connections
   */
  async destroy(): Promise<void> {
    await this.stop();
    this.removeAllListeners();
  }
}

/**
 * Create a merchant client instance
 */
export function createMerchantClient(config: MerchantConfig): BioPayClient {
  return new BioPayClient(config);
}

/**
 * Quick TTS payment announcement
 */
export function announcePayment(amount: string, currency: string): void {
  const message = `收款成功，${amount} ${currency}`;

  // In production, use react-native-tts or Web Speech API
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    const utterance = new SpeechSynthesisUtterance(message);
    utterance.lang = 'zh-CN';
    window.speechSynthesis.speak(utterance);
  }

  console.log('[TTS]', message);
}

/**
 * React Hook for merchant payments
 */
export function useBioPay(config: MerchantConfig) {
  const [client] = useState(() => new BioPayClient(config));
  const [payments, setPayments] = useState<PaymentData[]>([]);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    client.on('payment', (event: PaymentEvent) => {
      setPayments((prev) => [event.data, ...prev]);
    });

    client.on('confirmation', (event: PaymentEvent) => {
      setPayments((prev) =>
        prev.map((p) =>
          p.reference === event.data.reference ? event.data : p
        )
      );
    });

    client.start();

    setIsConnected(true);

    return () => {
      client.destroy();
    };
  }, [client]);

  return {
    client,
    payments,
    isConnected,
  };
}

// Import useState and useEffect for React integration
import { useState, useEffect } from 'react';
