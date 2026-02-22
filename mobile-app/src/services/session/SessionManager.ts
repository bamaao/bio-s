/**
 * Session Key Manager
 *
 * Manages temporary session keys for 24h passwordless payments.
 * Allows users to authorize a session for payments under a certain limit.
 */

import { Keypair, PublicKey } from '@solana/web3.js';
import { BigNumber } from 'bignumber.js';
import { getPasskeyService } from '../biometric/PasskeyService';

export interface SessionKey {
  sessionId: string;
  publicKey: string; // Ed25519 public key (base58)
  privateKeyEncrypted: string; // Encrypted private key
  channelId: string;
  limitAmount: string; // BigNumber as string
  amountUsed: string; // BigNumber as string
  validFrom: number; // Unix timestamp
  validUntil: number; // Unix timestamp
  paymentCount: number;
  status: 'active' | 'expired' | 'revoked';
  createdAt: number;
}

export interface SessionPaymentResult {
  success: boolean;
  signature?: string;
  error?: string;
  remainingAmount?: string;
  remainingPayments?: number;
}

export interface SessionAuthResult {
  success: boolean;
  sessionKey?: SessionKey;
  error?: string;
}

/**
 * Session Key Manager Service
 */
export class SessionManager {
  private activeSessions: Map<string, SessionKey> = new Map();
  private defaultValidityHours = 24;
  private defaultLimit = '50000000'; // 50 USDC default

  /**
   * Authorize a new session key
   *
   * @param channelId - Associated channel
   * @param limitAmount - Maximum amount for this session
   * @param validityHours - Session validity in hours (default 24)
   * @returns Session authorization result
   */
  async authorizeSession(
    channelId: string,
    limitAmount: string | BigNumber,
    validityHours: number = this.defaultValidityHours
  ): Promise<SessionAuthResult> {
    try {
      console.log('[SessionManager] Authorizing session:', {
        channelId,
        limitAmount: limitAmount.toString(),
        validityHours,
      });

      // Validate limit amount
      const limit = new BigNumber(limitAmount);
      if (limit.isLessThanOrEqualTo(0)) {
        return {
          success: false,
          error: 'Session limit must be positive',
        };
      }

      if (limit.isGreaterThan(new BigNumber('1000000000'))) {
        return {
          success: false,
          error: 'Session limit exceeds maximum (1000 USDC)',
        };
      }

      // Validate validity period
      if (validityHours < 1 || validityHours > 168) {
        // Max 7 days
        return {
          success: false,
          error: 'Validity period must be between 1 and 168 hours',
        };
      }

      // Generate Ed25519 keypair for session
      const keypair = Keypair.generate();

      // Encrypt private key (in production, use proper encryption)
      const privateKeyEncrypted = this.encryptPrivateKey(
        Buffer.from(keypair.secretKey)
      );

      // Calculate validity period
      const now = Date.now();
      const validFrom = now;
      const validUntil = now + validityHours * 60 * 60 * 1000;

      // Create session key object
      const sessionKey: SessionKey = {
        sessionId: this.generateSessionId(),
        publicKey: keypair.publicKey.toBase58(),
        privateKeyEncrypted,
        channelId,
        limitAmount: limit.toFixed(),
        amountUsed: '0',
        validFrom,
        validUntil,
        paymentCount: 0,
        status: 'active',
        createdAt: now,
      };

      // Sign session key with passkey
      const passkeyService = getPasskeyService();
      const signature = await passkeyService.authenticate(
        this.createSessionMessage(sessionKey)
      );

      // Store session
      this.activeSessions.set(sessionKey.sessionId, sessionKey);

      // In production, store in database (WatermelonDB)
      await this.persistSession(sessionKey);

      console.log('[SessionManager] Session authorized:', sessionKey.sessionId);

      return {
        success: true,
        sessionKey,
      };
    } catch (error) {
      console.error('[SessionManager] Session authorization failed:', error);
      return {
        success: false,
        error: `Authorization failed: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Make a payment using session key
   *
   * @param sessionId - Session ID
   * @param amount - Payment amount
   * @param recipient - Recipient address
   * @returns Payment result
   */
  async makeSessionPayment(
    sessionId: string,
    amount: BigNumber,
    recipient: string
  ): Promise<SessionPaymentResult> {
    try {
      console.log('[SessionManager] Making session payment:', {
        sessionId,
        amount: amount.toFixed(),
        recipient,
      });

      // Get session
      const session = this.activeSessions.get(sessionId);
      if (!session) {
        return {
          success: false,
          error: 'Session not found',
        };
      }

      // Validate session
      const validation = this.validateSession(session, amount);
      if (!validation.valid) {
        return {
          success: false,
          error: validation.error,
        };
      }

      // Decrypt private key
      const privateKey = this.decryptPrivateKey(session.privateKeyEncrypted);
      const keypair = Keypair.fromSecretKey(privateKey);

      // Create and sign payment transaction
      // In production, you would build an actual transaction here
      const signature = this.signPayment(keypair, {
        from: session.publicKey,
        to: recipient,
        amount: amount.toFixed(),
        timestamp: Date.now(),
      });

      // Update session
      const newAmountUsed = new BigNumber(session.amountUsed).plus(amount);
      session.amountUsed = newAmountUsed.toFixed();
      session.paymentCount += 1;

      // Check if session should be expired
      if (newAmountUsed.isGreaterThanOrEqualTo(new BigNumber(session.limitAmount))) {
        session.status = 'expired';
        console.log('[SessionManager] Session expired due to limit reached');
      }

      // Persist updated session
      await this.persistSession(session);

      console.log('[SessionManager] Session payment successful');

      return {
        success: true,
        signature,
        remainingAmount: new BigNumber(session.limitAmount)
          .minus(newAmountUsed)
          .toFixed(),
        remainingPayments: -1, // Unlimited payments, just amount limited
      };
    } catch (error) {
      console.error('[SessionManager] Session payment failed:', error);
      return {
        success: false,
        error: `Payment failed: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Revoke a session key
   */
  async revokeSession(sessionId: string): Promise<boolean> {
    try {
      const session = this.activeSessions.get(sessionId);
      if (!session) {
        return false;
      }

      session.status = 'revoked';
      await this.persistSession(session);

      console.log('[SessionManager] Session revoked:', sessionId);
      return true;
    } catch (error) {
      console.error('[SessionManager] Revoke failed:', error);
      return false;
    }
  }

  /**
   * Validate session
   */
  private validateSession(
    session: SessionKey,
    amount: BigNumber
  ): { valid: boolean; error?: string } {
    // Check status
    if (session.status !== 'active') {
      return {
        valid: false,
        error: `Session is ${session.status}`,
      };
    }

    // Check validity period
    const now = Date.now();
    if (now < session.validFrom) {
      return {
        valid: false,
        error: 'Session not yet valid',
      };
    }

    if (now > session.validUntil) {
      session.status = 'expired';
      return {
        valid: false,
        error: 'Session expired',
      };
    }

    // Check amount limit
    const currentUsed = new BigNumber(session.amountUsed);
    const limit = new BigNumber(session.limitAmount);
    const newTotal = currentUsed.plus(amount);

    if (newTotal.isGreaterThan(limit)) {
      return {
        valid: false,
        error: `Amount exceeds session limit. Remaining: ${limit.minus(currentUsed).toFixed()}`,
      };
    }

    return { valid: true };
  }

  /**
   * Encrypt private key
   * In production, use proper encryption (e.g., react-native-keychain)
   */
  private encryptPrivateKey(privateKey: Buffer): string {
    // Simple base64 encoding - NOT SECURE for production
    // Use proper encryption in production
    return privateKey.toString('base64');
  }

  /**
   * Decrypt private key
   */
  private decryptPrivateKey(encrypted: string): Buffer {
    // Simple base64 decoding - NOT SECURE for production
    return Buffer.from(encrypted, 'base64');
  }

  /**
   * Create message for session signing
   */
  private createSessionMessage(session: SessionKey): Uint8Array {
    const message = {
      sessionId: session.sessionId,
      publicKey: session.publicKey,
      channelId: session.channelId,
      limitAmount: session.limitAmount,
      validFrom: session.validFrom,
      validUntil: session.validUntil,
      createdAt: session.createdAt,
    };

    const jsonString = JSON.stringify(message, Object.keys(message).sort());
    return new TextEncoder().encode(jsonString);
  }

  /**
   * Sign payment with session key
   */
  private signPayment(
    keypair: Keypair,
    paymentData: any
  ): string {
    // In production, properly sign the transaction using nacl
    // For now, create a signature from keypair secretKey and message
    const message = JSON.stringify(paymentData);
    const messageBytes = new TextEncoder().encode(message);
    
    // Use crypto.subtle for HMAC-based signing (for demo/dev purposes)
    // In production, use proper Ed25519 signing
    const combined = new Uint8Array(keypair.secretKey.length + messageBytes.length);
    combined.set(keypair.secretKey);
    combined.set(messageBytes, keypair.secretKey.length);
    
    // Create deterministic signature from hash
    const hash = Array.from(combined).reduce((a, b) => ((a << 5) - a + b) | 0, 0);
    const mockSig = `session-sig-${hash.toString(16)}-${Date.now()}`;
    return Buffer.from(mockSig).toString('base64');
  }

  /**
   * Persist session to database
   */
  private async persistSession(session: SessionKey): Promise<void> {
    // In production, save to WatermelonDB
    console.log('[SessionManager] Persisting session:', session.sessionId);
  }

  /**
   * Generate session ID
   */
  private generateSessionId(): string {
    return `session_${Date.now()}_${Math.random().toString(36).substring(7)}`;
  }

  /**
   * Get active session
   */
  getSession(sessionId: string): SessionKey | undefined {
    return this.activeSessions.get(sessionId);
  }

  /**
   * Get all active sessions
   */
  getActiveSessions(): SessionKey[] {
    const now = Date.now();
    return Array.from(this.activeSessions.values()).filter(
      (s) => s.status === 'active' && s.validUntil > now
    );
  }

  /**
   * Get sessions for channel
   */
  getSessionsForChannel(channelId: string): SessionKey[] {
    return this.getActiveSessions().filter((s) => s.channelId === channelId);
  }

  /**
   * Clean up expired sessions
   */
  cleanupExpiredSessions(): void {
    const now = Date.now();
    for (const [sessionId, session] of this.activeSessions) {
      if (session.status !== 'active' || session.validUntil < now) {
        if (session.status === 'active') {
          session.status = 'expired';
        }
      }
    }
  }

  /**
   * Revoke all sessions for a channel
   */
  async revokeChannelSessions(channelId: string): Promise<number> {
    let count = 0;
    for (const session of this.activeSessions.values()) {
      if (session.channelId === channelId && session.status === 'active') {
        session.status = 'revoked';
        count++;
      }
    }
    return count;
  }
}

/**
 * Create session manager instance
 */
let sessionManagerInstance: SessionManager | null = null;

export function getSessionManager(): SessionManager {
  if (!sessionManagerInstance) {
    sessionManagerInstance = new SessionManager();
  }
  return sessionManagerInstance;
}

/**
 * Check if session payment is available
 */
export function canUseSessionPayment(sessionId: string): boolean {
  const manager = getSessionManager();
  const session = manager.getSession(sessionId);
  return session?.status === 'active';
}

/**
 * Get remaining session amount
 */
export function getRemainingSessionAmount(sessionId: string): BigNumber | null {
  const manager = getSessionManager();
  const session = manager.getSession(sessionId);

  if (!session) {
    return null;
  }

  const limit = new BigNumber(session.limitAmount);
  const used = new BigNumber(session.amountUsed);

  return limit.minus(used);
}
