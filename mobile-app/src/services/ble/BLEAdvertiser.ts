/**
 * BLE Advertiser - Payment Intent Broadcasting
 *
 * Advertises payment intent over Bluetooth Low Energy.
 * Complements WebSocket with fallback for offline/nearby payments.
 */

import { BigNumber } from 'bignumber.js';

export interface BLEPaymentIntent {
  id: string;
  recipient: string;
  amount: string; // BigNumber as string
  currency: string;
  timestamp: number;
}

export interface BLEAdvertisementData {
  serviceUuid: string;
  data: Uint8Array;
}

export interface BLEScanResult {
  deviceId: string;
  name?: string;
  rssi: number;
  data: BLEPaymentIntent;
}

/**
 * BLE Advertiser Service
 */
export class BLEAdvertiser {
  private isAdvertising = false;
  private isScanning = false;
  private currentIntent: BLEPaymentIntent | null = null;
  private scanResults: Map<string, BLEScanResult> = new Map();

  // BLE configuration
  private readonly SERVICE_UUID = '0000FFE0-0000-1000-8000-00805F9B34FB';
  private readonly CHARACTERISTIC_UUID = '0000FFE1-0000-1000-8000-00805F9B34FB';
  private readonly ADVERTISEMENT_INTERVAL = 100; // ms
  private readonly SCAN_TIMEOUT = 5000; // ms
  private readonly MAX_PACKET_SIZE = 1000; // bytes

  /**
   * Start advertising payment intent
   */
  async startAdvertising(intent: BLEPaymentIntent): Promise<void> {
    try {
      console.log('[BLEAdvertiser] Starting advertising:', intent);

      if (this.isAdvertising) {
        await this.stopAdvertising();
      }

      this.currentIntent = intent;

      // Check BLE availability
      const isAvailable = await this.checkBLEAvailability();
      if (!isAvailable) {
        throw new Error('BLE not available on this device');
      }

      // Request permissions
      const hasPermission = await this.requestPermissions();
      if (!hasPermission) {
        throw new Error('BLE permission denied');
      }

      // Encode payment intent
      const data = this.encodePaymentIntent(intent);

      // Start advertising (platform-specific implementation)
      if (typeof window !== 'undefined' && (window as any).navigator?.bluetooth) {
        // Web Bluetooth API (limited support)
        await this.startWebBluetoothAdvertising(data);
      } else {
        // React Native BLE implementation
        await this.startNativeBLEAdvertising(data);
      }

      this.isAdvertising = true;
      console.log('[BLEAdvertiser] Advertising started');

      // Auto-stop after timeout
      setTimeout(() => {
        if (this.isAdvertising) {
          this.stopAdvertising();
        }
      }, 30000); // 30 seconds
    } catch (error) {
      console.error('[BLEAdvertiser] Failed to start advertising:', error);
      throw error;
    }
  }

  /**
   * Stop advertising
   */
  async stopAdvertising(): Promise<void> {
    try {
      if (!this.isAdvertising) {
        return;
      }

      console.log('[BLEAdvertiser] Stopping advertising');

      // Platform-specific stop implementation
      if (typeof window !== 'undefined' && (window as any).navigator?.bluetooth) {
        await this.stopWebBluetoothAdvertising();
      } else {
        await this.stopNativeBLEAdvertising();
      }

      this.isAdvertising = false;
      this.currentIntent = null;

      console.log('[BLEAdvertiser] Advertising stopped');
    } catch (error) {
      console.error('[BLEAdvertiser] Failed to stop advertising:', error);
    }
  }

  /**
   * Start scanning for payment intents
   */
  async startScanning(
    onResult: (result: BLEScanResult) => void,
    timeout: number = this.SCAN_TIMEOUT
  ): Promise<void> {
    try {
      console.log('[BLEAdvertiser] Starting scan');

      if (this.isScanning) {
        await this.stopScanning();
      }

      // Check BLE availability
      const isAvailable = await this.checkBLEAvailability();
      if (!isAvailable) {
        throw new Error('BLE not available on this device');
      }

      // Request permissions
      const hasPermission = await this.requestPermissions();
      if (!hasPermission) {
        throw new Error('BLE permission denied');
      }

      this.isScanning = true;
      this.scanResults.clear();

      // Start scanning (platform-specific)
      if (typeof window !== 'undefined' && (window as any).navigator?.bluetooth) {
        await this.startWebBluetoothScanning(onResult, timeout);
      } else {
        await this.startNativeBLEScanning(onResult, timeout);
      }

      console.log('[BLEAdvertiser] Scan started');

      // Auto-stop after timeout
      setTimeout(() => {
        if (this.isScanning) {
          this.stopScanning();
        }
      }, timeout);
    } catch (error) {
      console.error('[BLEAdvertiser] Failed to start scanning:', error);
      this.isScanning = false;
      throw error;
    }
  }

  /**
   * Stop scanning
   */
  async stopScanning(): Promise<void> {
    try {
      if (!this.isScanning) {
        return;
      }

      console.log('[BLEAdvertiser] Stopping scan');

      if (typeof window !== 'undefined' && (window as any).navigator?.bluetooth) {
        await this.stopWebBluetoothScanning();
      } else {
        await this.stopNativeBLEScanning();
      }

      this.isScanning = false;

      console.log('[BLEAdvertiser] Scan stopped');
    } catch (error) {
      console.error('[BLEAdvertiser] Failed to stop scanning:', error);
    }
  }

  /**
   * Encode payment intent to bytes (compressed to <1KB)
   */
  private encodePaymentIntent(intent: BLEPaymentIntent): Uint8Array {
    // Create compact binary format
    // Format: [version(1)] [id_len(1)] [id...] [recipient_len(1)] [recipient...] [amount...] [currency_len(1)] [currency...] [timestamp(8)]

    const idBytes = new TextEncoder().encode(intent.id);
    const recipientBytes = new TextEncoder().encode(intent.recipient);
    const amountBytes = new TextEncoder().encode(intent.amount);
    const currencyBytes = new TextEncoder().encode(intent.currency);

    const totalLength =
      1 + // version
      1 +
      idBytes.length + // id
      1 +
      recipientBytes.length + // recipient
      1 +
      amountBytes.length + // amount
      1 +
      currencyBytes.length + // currency
      8; // timestamp (8 bytes)

    if (totalLength > this.MAX_PACKET_SIZE) {
      throw new Error(`Encoded intent exceeds ${this.MAX_PACKET_SIZE} bytes`);
    }

    const data = new Uint8Array(totalLength);
    let offset = 0;

    // Version
    data[offset++] = 1;

    // ID
    data[offset++] = idBytes.length;
    data.set(idBytes, offset);
    offset += idBytes.length;

    // Recipient
    data[offset++] = recipientBytes.length;
    data.set(recipientBytes, offset);
    offset += recipientBytes.length;

    // Amount
    data[offset++] = amountBytes.length;
    data.set(amountBytes, offset);
    offset += amountBytes.length;

    // Currency
    data[offset++] = currencyBytes.length;
    data.set(currencyBytes, offset);
    offset += currencyBytes.length;

    // Timestamp (8 bytes, little-endian)
    const view = new DataView(data.buffer, offset, 8);
    view.setBigUint64(0, BigInt(intent.timestamp), true);

    return data;
  }

  /**
   * Decode payment intent from bytes
   */
  decodePaymentIntent(data: Uint8Array): BLEPaymentIntent | null {
    try {
      let offset = 0;

      // Version
      const version = data[offset++];
      if (version !== 1) {
        console.warn('[BLEAdvertiser] Unknown version:', version);
        return null;
      }

      // ID
      const idLength = data[offset++];
      const idBytes = data.slice(offset, offset + idLength);
      const id = new TextDecoder().decode(idBytes);
      offset += idLength;

      // Recipient
      const recipientLength = data[offset++];
      const recipientBytes = data.slice(offset, offset + recipientLength);
      const recipient = new TextDecoder().decode(recipientBytes);
      offset += recipientLength;

      // Amount
      const amountLength = data[offset++];
      const amountBytes = data.slice(offset, offset + amountLength);
      const amount = new TextDecoder().decode(amountBytes);
      offset += amountLength;

      // Currency
      const currencyLength = data[offset++];
      const currencyBytes = data.slice(offset, offset + currencyLength);
      const currency = new TextDecoder().decode(currencyBytes);
      offset += currencyLength;

      // Timestamp
      const view = new DataView(data.buffer, offset, 8);
      const timestamp = Number(view.getBigUint64(0, true));

      return {
        id,
        recipient,
        amount,
        currency,
        timestamp,
      };
    } catch (error) {
      console.error('[BLEAdvertiser] Failed to decode intent:', error);
      return null;
    }
  }

  /**
   * Check BLE availability
   */
  private async checkBLEAvailability(): Promise<boolean> {
    // Platform-specific implementation
    if (typeof window !== 'undefined' && (window as any).navigator?.bluetooth) {
      return true;
    }

    // React Native BLE check
    return false;
  }

  /**
   * Request BLE permissions
   */
  private async requestPermissions(): Promise<boolean> {
    // Platform-specific implementation
    // In production, use react-native-permissions
    return true;
  }

  /**
   * Start Web Bluetooth advertising (limited support)
   */
  private async startWebBluetoothAdvertising(_data: Uint8Array): Promise<void> {
    // Web Bluetooth API doesn't support advertising
    // This would be implemented in React Native
    console.warn('[BLEAdvertiser] Web Bluetooth advertising not supported');
  }

  /**
   * Stop Web Bluetooth advertising
   */
  private async stopWebBluetoothAdvertising(): Promise<void> {
    // No-op for Web Bluetooth
  }

  /**
   * Start Web Bluetooth scanning
   */
  private async startWebBluetoothScanning(
    _onResult: (result: BLEScanResult) => void,
    _timeout: number
  ): Promise<void> {
    // Web Bluetooth scanning implementation
    console.warn('[BLEAdvertiser] Web Bluetooth scanning limited');
  }

  /**
   * Stop Web Bluetooth scanning
   */
  private async stopWebBluetoothScanning(): Promise<void> {
    // No-op for Web Bluetooth
  }

  /**
   * Start native BLE advertising (React Native)
   */
  private async startNativeBLEAdvertising(_data: Uint8Array): Promise<void> {
    // React Native BLE PLX implementation
    console.log('[BLEAdvertiser] Native BLE advertising (to be implemented)');
  }

  /**
   * Stop native BLE advertising
   */
  private async stopNativeBLEAdvertising(): Promise<void> {
    console.log('[BLEAdvertiser] Stop native BLE advertising');
  }

  /**
   * Start native BLE scanning
   */
  private async startNativeBLEScanning(
    _onResult: (result: BLEScanResult) => void,
    _timeout: number
  ): Promise<void> {
    console.log('[BLEAdvertiser] Native BLE scanning (to be implemented)');
  }

  /**
   * Stop native BLE scanning
   */
  private async stopNativeBLEScanning(): Promise<void> {
    console.log('[BLEAdvertiser] Stop native BLE scanning');
  }

  /**
   * Get scan results
   */
  getScanResults(): BLEScanResult[] {
    return Array.from(this.scanResults.values());
  }

  /**
   * Clear scan results
   */
  clearScanResults(): void {
    this.scanResults.clear();
  }

  /**
   * Get current advertising status
   */
  getStatus(): {
    isAdvertising: boolean;
    isScanning: boolean;
    currentIntent: BLEPaymentIntent | null;
  } {
    return {
      isAdvertising: this.isAdvertising,
      isScanning: this.isScanning,
      currentIntent: this.currentIntent,
    };
  }
}

/**
 * Create BLE advertiser instance
 */
let bleAdvertiserInstance: BLEAdvertiser | null = null;

export function getBLEAdvertiser(): BLEAdvertiser {
  if (!bleAdvertiserInstance) {
    bleAdvertiserInstance = new BLEAdvertiser();
  }
  return bleAdvertiserInstance;
}

/**
 * Generate payment intent ID
 */
export function generatePaymentIntentId(): string {
  return `payment_${Date.now()}_${Math.random().toString(36).substring(7)}`;
}

/**
 * Check if BLE is available
 */
export async function isBLEAvailable(): Promise<boolean> {
  const advertiser = getBLEAdvertiser();
  return await advertiser.checkBLEAvailability();
}
