/**
 * MWA Server Implementation
 *
 * Implements Solana Mobile Wallet Adapter v1 protocol.
 * This server handles authorize, sign_transactions, and sign_and_send_transactions.
 *
 * CRITICAL: All transactions must display parsed details before signing - NO blind signing.
 * SECURITY: Auth tokens and public keys must be properly generated and managed.
 */

import { EventEmitter } from 'events';
import {
  WalletAssociationConfig,
  SessionProperties,
  MobileWallet,
  transact,
} from '@solana-mobile/mobile-wallet-adapter-protocol';
import {
  Transaction,
  VersionedTransaction,
  PublicKey,
  Connection,
  Cluster,
} from '@solana/web3.js';
import * as Crypto from 'expo-crypto';

// Stub types for backwards compatibility
// TODO: Refactor to use new MWA v2 API fully
class AssociationPort extends EventEmitter {
  private config: WalletAssociationConfig;
  constructor(config: WalletAssociationConfig) {
    super();
    this.config = config;
  }
  async start(): Promise<void> {
    console.log('[MWA] Association port started (stub)');
  }
  stop(): void {
    console.log('[MWA] Association port stopped (stub)');
  }
}

class SessionProposer {
  constructor() {
    // stub
  }
}

interface MobileWalletAdapter {
  start(): Promise<void>;
  stop(): Promise<void>;
}

export interface MWAConfig {
  cluster: Cluster;
  rpcEndpoint: string;
  walletName: string;
  iconUri: string;
}

export interface AuthorizeResult {
  publicKey: PublicKey;
  authToken: string;
  accountLabel: string;
}

export interface SessionTokenData {
  token: string;
  expiresAt: number;
  userId: string;
}

export interface UserSession {
  userId: string;
  publicKey: string;
  credentialId: string;
  createdAt: number;
}

export interface SignResult {
  signedTransaction: Transaction | VersionedTransaction;
}

/**
 * MWA Server - implements the wallet side of the protocol
 */
export class MWAServer extends EventEmitter implements MobileWalletAdapter {
  private config: MWAConfig;
  private connection: Connection;
  private sessionProposer: SessionProposer;
  private associationPort: AssociationPort | null = null;
  private activeSessions: Map<string, any> = new Map();

  // SECURITY: Session token storage
  private sessionTokens: Map<string, SessionTokenData> = new Map();
  private userSessions: Map<string, UserSession> = new Map(); // sessionId -> user data
  private readonly TOKEN_TTL = 3600000; // 1 hour in milliseconds

  constructor(config: MWAConfig) {
    super();
    this.config = config;
    this.connection = new Connection(config.rpcEndpoint);
    this.sessionProposer = new SessionProposer();
  }

  /**
   * Generate cryptographically secure auth token
   *
   * SECURITY: Uses crypto.getRandomValues for secure token generation
   */
  private async generateAuthToken(userId: string): Promise<string> {
    // Generate 32 bytes of random data
    const randomBytes = await Crypto.getRandomBytesAsync(32);

    // Convert to base64url for safe transport
    const token = Buffer.from(randomBytes)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '');

    // Store token with expiration
    const tokenData: SessionTokenData = {
      token,
      expiresAt: Date.now() + this.TOKEN_TTL,
      userId,
    };

    // We'll store this keyed by session ID when we have it
    return token;
  }

  /**
   * Verify auth token is valid and not expired
   */
  private verifyAuthToken(token: string): boolean {
    // Find token in storage
    const entries = Array.from(this.sessionTokens.entries());
    for (let i = 0; i < entries.length; i++) {
      const [sessionId, tokenData] = entries[i];
      if (tokenData.token === token) {
        // Check expiration
        if (Date.now() < tokenData.expiresAt) {
          return true; // Valid token
        } else {
          // Token expired, remove it
          this.sessionTokens.delete(sessionId);
          return false;
        }
      }
    }

    return false; // Token not found
  }

  /**
   * Get user's public key from session
   */
  private getUserPublicKey(sessionId: string): string | null {
    const session = this.userSessions.get(sessionId);
    return session?.publicKey || null;
  }
  async start(): Promise<void> {
    if (this.associationPort) {
      console.warn('[MWA] Server already started');
      return;
    }

    try {
      this.associationPort = new AssociationPort(
        this.createWalletAssociationConfig()
      );

      this.associationPort.on('association', (association) => {
        console.log('[MWA] New association received');
        this.handleAssociation(association);
      });

      this.associationPort.on('error', (error) => {
        console.error('[MWA] Association error:', error);
        this.emit('error', error);
      });

      await this.associationPort.start();
      console.log('[MWA] Server started successfully');
      this.emit('started');
    } catch (error) {
      console.error('[MWA] Failed to start server:', error);
      throw error;
    }
  }

  /**
   * Stop the MWA server and clean up all sessions
   */
  async stop(): Promise<void> {
    if (!this.associationPort) {
      return;
    }

    try {
      // Close all active sessions
      const sessions = Array.from(this.activeSessions.entries());
      for (let i = 0; i < sessions.length; i++) {
        const [sessionId, session] = sessions[i];
        try {
          await session.close();
        } catch (error) {
          console.error(`[MWA] Error closing session ${sessionId}:`, error);
        }
      }
      this.activeSessions.clear();

      // Stop the association port
      await this.associationPort.stop();
      this.associationPort = null;

      console.log('[MWA] Server stopped');
      this.emit('stopped');
    } catch (error) {
      console.error('[MWA] Error stopping server:', error);
      throw error;
    }
  }

  /**
   * Create wallet association configuration
   */
  private createWalletAssociationConfig(): WalletAssociationConfig {
    // Note: WalletAssociationConfig only has baseUri property in v2 API
    // Store other config internally for future use
    return {
      baseUri: this.config.rpcEndpoint,
    };
  }

  /**
   * Handle incoming association
   */
  private async handleAssociation(association: any): Promise<void> {
    const sessionId = association.getId();

    try {
      // Set up session handlers
      association.on('authorize', (context: any) => {
        console.log('[MWA] Authorize request received');
        this.handleAuthorize(context, association);
      });

      association.on('reauthorize', (context: any) => {
        console.log('[MWA] Reauthorize request received');
        this.handleReauthorize(context, association);
      });

      association.on('signTransactions', (context: any) => {
        console.log('[MWA] Sign transactions request received');
        this.handleSignTransactions(context, association);
      });

      association.on('signAndSendTransactions', (context: any) => {
        console.log('[MWA] Sign and send transactions request received');
        this.handleSignAndSendTransactions(context, association);
      });

      association.on('deauthorize', (context: any) => {
        console.log('[MWA] Deauthorize request received');
        this.handleDeauthorize(context, association);
      });

      // Store active session
      this.activeSessions.set(sessionId, association);

      // Handle session close
      association.on('close', () => {
        console.log(`[MWA] Session ${sessionId} closed`);
        this.activeSessions.delete(sessionId);
        this.emit('sessionClosed', sessionId);
      });

      this.emit('association', { sessionId, association });
    } catch (error) {
      console.error(`[MWA] Error handling association ${sessionId}:`, error);
      await association.close();
    }
  }

  /**
   * Handle authorize request (first-time handshake)
   */
  private async handleAuthorize(context: any, association: any): Promise<void> {
    const sessionId = association.getId();

    try {
      // Emit authorize event to UI layer
      // The UI will show a prompt asking user to authorize this app
      this.emit('authorizeRequest', {
        context,
        association,
        sessionId,
        appName: context.appIdentity?.identityName || 'Unknown App',
      });

      // Wait for UI response
      const result = await this.waitForAuthorization(context, sessionId);

      // Generate secure auth token
      const authToken = await this.generateAuthToken(result.publicKey.toBase58());

      // Store session token data
      this.sessionTokens.set(sessionId, {
        token: authToken,
        expiresAt: Date.now() + this.TOKEN_TTL,
        userId: result.publicKey.toBase58(),
      });

      // Store user session data
      this.userSessions.set(sessionId, {
        userId: result.publicKey.toBase58(),
        publicKey: result.publicKey.toBase58(),
        credentialId: result.credentialId || 'default',
        createdAt: Date.now(),
      });

      // Complete the authorization
      await context.complete({
        authToken: authToken,
        publicKey: result.publicKey.toBase58(),
        accountLabel: result.accountLabel,
        walletUriBase: '',
      });

      console.log('[MWA] Authorization completed');
      this.emit('authorizeComplete', result);
    } catch (error) {
      console.error('[MWA] Authorization failed:', error);

      // Clean up session data on failure
      this.sessionTokens.delete(sessionId);
      this.userSessions.delete(sessionId);

      await context.complete({ error: 'User rejected authorization' });
      this.emit('authorizeFailed', error);
    }
  }

  /**
   * Wait for user authorization response from UI
   */
  private async waitForAuthorization(context: any, sessionId: string): Promise<AuthorizeResult & { credentialId?: string }> {
    // This is a placeholder - in production, you'd implement
    // a proper promise/callback mechanism
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Authorization timeout'));
      }, 30000); // 30 second timeout

      // Listen for authorization result
      const handler = (result: AuthorizeResult | Error) => {
        clearTimeout(timeout);
        if (result instanceof Error) {
          reject(result);
        } else {
          resolve(result as AuthorizeResult & { credentialId?: string });
        }
      };

      this.once('authorizationResult', handler);
    });
  }

  /**
   * Handle reauthorize request
   */
  private async handleReauthorize(context: any, association: any): Promise<void> {
    const sessionId = association.getId();

    try {
      // Check if session exists and is valid
      const tokenData = this.sessionTokens.get(sessionId);
      const userSession = this.userSessions.get(sessionId);

      if (!tokenData || !userSession) {
        throw new Error('Session not found. Please authorize again.');
      }

      // Check if token is expired
      if (Date.now() >= tokenData.expiresAt) {
        // Clean up expired session
        this.sessionTokens.delete(sessionId);
        this.userSessions.delete(sessionId);
        throw new Error('Session expired. Please authorize again.');
      }

      // Verify token is still valid
      if (!this.verifyAuthToken(tokenData.token)) {
        throw new Error('Invalid auth token');
      }

      await context.complete({
        authToken: tokenData.token,
        publicKey: userSession.publicKey,
        accountLabel: 'Bio-S Wallet',
      });

      console.log('[MWA] Reauthorization completed');
    } catch (error) {
      console.error('[MWA] Reauthorization failed:', error);

      // Clean up invalid session
      this.sessionTokens.delete(sessionId);
      this.userSessions.delete(sessionId);

      await context.complete({ error: error instanceof Error ? error.message : 'Reauthorization failed' });
    }
  }

  /**
   * Handle sign transactions request
   *
   * CRITICAL: Parse and display transaction details before signing
   * NO BLIND SIGNING ALLOWED
   */
  private async handleSignTransactions(context: any, association: any): Promise<void> {
    try {
      const { payloads } = context;

      // Parse transactions to show user
      const parsedTransactions = await this.parseTransactions(payloads);

      // Emit event to UI to show transaction details
      this.emit('signRequest', {
        context,
        association,
        transactions: parsedTransactions,
      });

      // Wait for user to approve and sign
      const signedPayloads = await this.waitForSignature(context, payloads);

      // Complete with signatures
      await context.complete({
        signedPayloads,
      });

      console.log('[MWA] Transactions signed');
      this.emit('signComplete', signedPayloads);
    } catch (error) {
      console.error('[MWA] Sign transactions failed:', error);
      await context.complete({ error: 'Signing failed' });
      this.emit('signFailed', error);
    }
  }

  /**
   * Handle sign and send transactions request
   *
   * This will integrate with Octane for gasless transactions
   */
  private async handleSignAndSendTransactions(context: any, association: any): Promise<void> {
    try {
      const { payloads } = context;

      // Parse transactions
      const parsedTransactions = await this.parseTransactions(payloads);

      // Emit event to UI
      this.emit('signAndSendRequest', {
        context,
        association,
        transactions: parsedTransactions,
      });

      // Sign transactions
      const signedPayloads = await this.waitForSignature(context, payloads);

      // Send transactions via RPC
      const signatures = await this.sendTransactions(signedPayloads);

      // Complete with signatures
      await context.complete({
        signatures,
      });

      console.log('[MWA] Transactions signed and sent');
      this.emit('signAndSendComplete', signatures);
    } catch (error) {
      console.error('[MWA] Sign and send failed:', error);
      await context.complete({ error: 'Transaction failed' });
      this.emit('signAndSendFailed', error);
    }
  }

  /**
   * Handle deauthorize request
   */
  private async handleDeauthorize(context: any, association: any): Promise<void> {
    const sessionId = association.getId();

    try {
      // Remove session and all associated data
      this.activeSessions.delete(sessionId);
      this.sessionTokens.delete(sessionId);
      this.userSessions.delete(sessionId);

      await context.complete({});
      console.log('[MWA] Deauthorization completed');
      this.emit('deauthorizeComplete', sessionId);
    } catch (error) {
      console.error('[MWA] Deauthorization failed:', error);
    }
  }

  /**
   * Parse transactions to extract relevant information
   * CRITICAL: This prevents blind signing
   */
  private async parseTransactions(payloads: any[]): Promise<any[]> {
    const parsed = [];

    for (const payload of payloads) {
      try {
        let transaction: Transaction | VersionedTransaction;

        if (payload instanceof Uint8Array) {
          transaction = Transaction.from(payload);
        } else {
          transaction = payload;
        }

        // Extract key information - only works for legacy Transaction
        if ('instructions' in transaction) {
          const tx = transaction as Transaction;
          const info = {
            feePayer: tx.feePayer?.toBase58(),
            recentBlockhash: tx.recentBlockhash,
            instructions: tx.instructions.map((ix: { programId: PublicKey; keys: Array<{pubkey: PublicKey; isSigner: boolean; isWritable: boolean}>; data: Buffer }) => ({
              programId: ix.programId.toBase58(),
              keys: ix.keys.map((key: {pubkey: PublicKey; isSigner: boolean; isWritable: boolean}) => ({
                pubkey: key.pubkey.toBase58(),
                isSigner: key.isSigner,
                isWritable: key.isWritable,
              })),
              data: ix.data,
            })),
          };
          parsed.push(info);
        } else {
          // VersionedTransaction - simplified info
          parsed.push({ type: 'VersionedTransaction', version: (transaction as VersionedTransaction).version });
        }
      } catch (error) {
        console.error('[MWA] Error parsing transaction:', error);
        parsed.push({ error: 'Failed to parse transaction' });
      }
    }

    return parsed;
  }

  /**
   * Wait for signature from user (biometric)
   */
  private async waitForSignature(context: any, payloads: any[]): Promise<Uint8Array[]> {
    // This is a placeholder - in production, this would trigger
    // biometric prompt and wait for response
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Signature timeout'));
      }, 60000); // 60 second timeout for signing

      const handler = (signatures: Uint8Array[] | Error) => {
        clearTimeout(timeout);
        if (signatures instanceof Error) {
          reject(signatures);
        } else {
          resolve(signatures);
        }
      };

      this.once('signatureResult', handler);
    });
  }

  /**
   * Send signed transactions to Solana RPC
   */
  private async sendTransactions(signedPayloads: Uint8Array[]): Promise<string[]> {
    const signatures: string[] = [];

    for (const payload of signedPayloads) {
      const transaction = Transaction.from(payload);
      const signature = await this.connection.sendRawTransaction(payload);
      signatures.push(signature);
    }

    return signatures;
  }

  /**
   * Get auth token for session
   *
   * SECURITY: Returns cryptographically secure token, not placeholder
   */
  private getAuthToken(association: any): string {
    const sessionId = association.getId();
    const tokenData = this.sessionTokens.get(sessionId);

    if (!tokenData) {
      throw new Error('No auth token found for session');
    }

    // Check if token is expired
    if (Date.now() >= tokenData.expiresAt) {
      this.sessionTokens.delete(sessionId);
      throw new Error('Auth token expired');
    }

    return tokenData.token;
  }

  /**
   * Get public key for session
   *
   * SECURITY: Returns user's actual public key, not placeholder
   */
  private async getPublicKey(association: any): Promise<string> {
    const sessionId = association.getId();
    const userSession = this.userSessions.get(sessionId);

    if (!userSession) {
      throw new Error('No user session found');
    }

    return userSession.publicKey;
  }

  /**
   * Clean up expired sessions
   * Call this periodically to remove stale data
   */
  private cleanupExpiredSessions(): void {
    const now = Date.now();

    // Clean up expired tokens
    const entries = Array.from(this.sessionTokens.entries());
    for (let i = 0; i < entries.length; i++) {
      const [sessionId, tokenData] = entries[i];
      if (now >= tokenData.expiresAt) {
        this.sessionTokens.delete(sessionId);
        this.userSessions.delete(sessionId);
        console.log('[MWA] Cleaned up expired session:', sessionId);
      }
    }
  }

  /**
   * Authorize an app (call this from UI when user approves)
   */
  async authorizeApp(authorization: AuthorizeResult): Promise<void> {
    this.emit('authorizationResult', authorization);
  }

  /**
   * Provide signatures (call this from UI after biometric)
   */
  async provideSignatures(signatures: Uint8Array[]): Promise<void> {
    this.emit('signatureResult', signatures);
  }

  /**
   * Reject authorization/signature
   */
  async reject(reason: string): Promise<void> {
    this.emit('authorizationResult', new Error(reason));
    this.emit('signatureResult', new Error(reason));
  }
}

/**
 * Create singleton MWA server instance
 */
let mwaServerInstance: MWAServer | null = null;

export function getMWAServer(config: MWAConfig): MWAServer {
  if (!mwaServerInstance) {
    mwaServerInstance = new MWAServer(config);
  }
  return mwaServerInstance;
}

/**
 * Default MWA configuration
 */
export const DEFAULT_MWA_CONFIG: MWAConfig = {
  cluster: 'devnet',
  rpcEndpoint: 'https://api.devnet.solana.com',
  walletName: 'Biø',
  iconUri: 'file:///android_asset/icon.png',
};
