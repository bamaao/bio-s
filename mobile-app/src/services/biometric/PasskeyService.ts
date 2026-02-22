/**
 * Passkey Service
 *
 * Handles WebAuthn API for biometric authentication (fingerprint, face).
 * Uses Secp256r1 curve for compatibility with hardware secure enclaves.
 *
 * CRITICAL: All private keys remain in hardware - they are NEVER exposed.
 */

import { convertDERtoRS } from '@shared/utils/sigConverter';
import { ethers } from 'ethers';

export interface PasskeyCredential {
  id: string;
  publicKey: Uint8Array; // 64 bytes: x + y coordinates
  counter: number;
}

export interface PasskeyAuthResult {
  credentialId: string;
  signature: Uint8Array; // 64 bytes RS format
  authData: Uint8Array;
  clientDataJSON: string;
  userHandle?: string;
}

export interface PasskeyRegistrationResult {
  credentialId: string;
  publicKey: Uint8Array;
  counter: number;
}

/**
 * Generate a cryptographic challenge for WebAuthn
 */
function generateChallenge(): Uint8Array {
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  return challenge;
}

/**
 * Convert buffer to base64 URL string
 */
function bufferToBase64URL(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

/**
 * Convert base64 URL string to buffer
 */
function base64URLToBuffer(base64url: string): Uint8Array {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Extract public key from credential response
 */
function extractPublicKey(authenticatorData: ArrayBuffer): Uint8Array {
  // Parse authenticator data
  const data = new DataView(authenticatorData);

  // Skip: RP ID hash (32 bytes) + flags (1 byte) + counter (4 bytes)
  let offset = 32 + 1 + 4;

  // Check if attested credential data is present (bit 6 of flags)
  const flags = data.getUint8(32);
  const hasAttestedCredentialData = (flags & 0x40) !== 0;

  if (!hasAttestedCredentialData) {
    throw new Error('No attested credential data in authenticator data');
  }

  // Skip: attested credential data (credential ID length + ID)
  const credentialIdLength = data.getUint16(offset);
  offset += 2 + credentialIdLength;

  // Extract public key (starting with COSE key format)
  const coseKey = new Uint8Array(authenticatorData, offset);

  // Parse COSE key to extract x and y coordinates
  // COSE key format for EC2 (P-256):
  // - 0xA1: key type (2 = EC2)
  // - 0x3: curve (1 = P-256)
  // - 0x20: x coordinate (32 bytes)
  // - 0x21: y coordinate (32 bytes)

  let x: Uint8Array | null = null;
  let y: Uint8Array | null = null;

  let i = 0;
  while (i < coseKey.length) {
    const key = coseKey[i];
    const len = coseKey[i + 1];

    if (key === 0x20 && len === 32) {
      x = coseKey.slice(i + 2, i + 2 + len);
    } else if (key === 0x21 && len === 32) {
      y = coseKey.slice(i + 2, i + 2 + len);
    }

    i += 2 + len;
  }

  if (!x || !y) {
    throw new Error('Could not extract public key from COSE data');
  }

  // Concatenate x and y to get 64-byte public key
  const publicKey = new Uint8Array(64);
  publicKey.set(x, 0);
  publicKey.set(y, 32);

  return publicKey;
}

/**
 * Parse DER signature from authenticator response
 */
function extractSignature(response: ArrayBuffer): Uint8Array {
  const data = new DataView(response);

  let offset = 0;

  // Skip: RP ID hash (32 bytes) + flags (1 byte) + counter (4 bytes)
  offset = 32 + 1 + 4;

  // Check if attested credential data is present
  const flags = data.getUint8(32);
  const hasAttestedCredentialData = (flags & 0x40) !== 0;

  if (hasAttestedCredentialData) {
    // Skip credential ID length and credential ID
    const credentialIdLength = data.getUint16(offset);
    offset += 2 + credentialIdLength;
  }

  // Skip extensions (if any)
  const hasExtensions = (flags & 0x80) !== 0;

  if (hasExtensions) {
    // Skip extension data (we'd need to parse length, but for now assume no extensions)
    offset = response.byteLength;
  }

  // The signature starts after authenticator data
  const signatureLength = response.byteLength - offset;
  const signature = new Uint8Array(response, offset, signatureLength);

  return signature;
}

/**
 * Passkey Service Class
 */
export class PasskeyService {
  private credentials: Map<string, PasskeyCredential> = new Map();

  /**
   * Register a new passkey (create credentials)
   *
   * @param username - User's display name
   * @returns Registration result with public key
   */
  async register(username: string): Promise<PasskeyRegistrationResult> {
    try {
      const challenge = generateChallenge();

      const publicKeyCredentialCreationOptions: PublicKeyCredentialCreationOptions = {
        rp: {
          name: 'Biø',
          id: window.location.hostname || 'localhost',
        },
        user: {
          id: new Uint8Array([1, 2, 3, 4]) as BufferSource, // Unique user ID
          name: username,
          displayName: username,
        },
        challenge: challenge as BufferSource,
        pubKeyCredParams: [
          {
            type: 'public-key',
            alg: -7, // ES256 (Secp256r1)
          },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          requireResidentKey: false,
        },
        attestation: 'direct',
      };

      // Trigger biometric enrollment
      const credential = (await navigator.credentials.create({
        publicKey: publicKeyCredentialCreationOptions,
      })) as PublicKeyCredential;

      if (!credential) {
        throw new Error('Passkey creation failed - no credential returned');
      }

      const response = credential.response as AuthenticatorAttestationResponse;

      // Extract public key - use getAuthenticatorData() method
      const authenticatorData = response.getAuthenticatorData();
      const publicKey = extractPublicKey(authenticatorData);

      const result: PasskeyRegistrationResult = {
        credentialId: credential.id,
        publicKey,
        counter: 0,
      };

      // Store credential locally
      this.credentials.set(credential.id, {
        id: credential.id,
        publicKey,
        counter: 0,
      });

      console.log('[Passkey] Registration successful');
      return result;
    } catch (error) {
      console.error('[Passkey] Registration failed:', error);
      throw new Error(`Passkey registration failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Authenticate using passkey (sign a challenge)
   *
   * @param message - Message to sign (e.g., payment details)
   * @param credentialId - Optional credential ID to use
   * @returns Authentication result with signature
   */
  async authenticate(
    message: Uint8Array,
    credentialId?: string
  ): Promise<PasskeyAuthResult> {
    try {
      const challenge = generateChallenge();

      // If message provided, use it as challenge
      // Otherwise use random challenge
      const effectiveChallenge = message.length > 0 ? message : challenge;

      const publicKeyCredentialRequestOptions: PublicKeyCredentialRequestOptions = {
        challenge: effectiveChallenge as BufferSource,
        allowCredentials: credentialId
          ? [
              {
                id: base64URLToBuffer(credentialId) as BufferSource,
                type: 'public-key',
              },
            ]
          : undefined,
        userVerification: 'required',
        timeout: 60000, // 60 seconds
      };

      // Trigger biometric authentication
      const credential = (await navigator.credentials.get({
        publicKey: publicKeyCredentialRequestOptions,
      })) as PublicKeyCredential;

      if (!credential) {
        throw new Error('Passkey authentication failed - no credential returned');
      }

      const response = credential.response as AuthenticatorAssertionResponse;

      // Extract DER signature from authenticator response
      const derSignature = new Uint8Array(response.signature);

      // CRITICAL: Convert DER to 64-byte RS format
      const rsSignature = convertDERtoRS(derSignature);

      const result: PasskeyAuthResult = {
        credentialId: credential.id,
        signature: rsSignature, // 64-byte RS format
        authData: new Uint8Array(response.authenticatorData),
        clientDataJSON: new TextDecoder().decode(response.clientDataJSON),
        userHandle: response.userHandle
          ? bufferToBase64URL(response.userHandle)
          : undefined,
      };

      // Update counter (for replay protection)
      const storedCred = this.credentials.get(credential.id);
      if (storedCred) {
        // In production, extract and verify counter from authenticator data
        storedCred.counter++;
      }

      console.log('[Passkey] Authentication successful');
      return result;
    } catch (error) {
      console.error('[Passkey] Authentication failed:', error);

      // Handle common errors
      if (error instanceof Error) {
        if (error.name === 'NotAllowedError') {
          throw new Error('Biometric authentication cancelled or failed');
        } else if (error.name === 'NotFoundError') {
          throw new Error('No passkey found');
        } else if (error.name === 'SecurityError') {
          throw new Error('Security error - check HTTPS and origin');
        } else if (error.name === 'TimeoutError') {
          throw new Error('Biometric prompt timed out');
        }
      }

      throw new Error(`Passkey authentication failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Check if passkey is available on this device
   */
  static isAvailable(): boolean {
    return (
      typeof window !== 'undefined' &&
      window.PublicKeyCredential !== undefined &&
      typeof window.PublicKeyCredential === 'function' &&
      // Check if user-verifying platform authenticator is available
      window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== undefined
    );
  }

  /**
   * Check if biometric authentication can be used
   */
  static async canAuthenticate(): Promise<boolean> {
    if (!this.isAvailable()) {
      return false;
    }

    try {
      const available = await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      return available;
    } catch {
      return false;
    }
  }

  /**
   * Get stored credential by ID
   */
  getCredential(credentialId: string): PasskeyCredential | undefined {
    return this.credentials.get(credentialId);
  }

  /**
   * Store credential
   */
  setCredential(credential: PasskeyCredential): void {
    this.credentials.set(credential.id, credential);
  }

  /**
   * Remove credential
   */
  removeCredential(credentialId: string): void {
    this.credentials.delete(credentialId);
  }

  /**
   * Clear all stored credentials
   */
  clearCredentials(): void {
    this.credentials.clear();
  }

  /**
   * Sign a message using Secp256r1 curve via passkey
   * 
   * @param message - Message to sign (string or Uint8Array)
   * @returns Base64 encoded signature
   */
  async signSecp256r1(message: string | Uint8Array): Promise<string> {
    const messageBytes = typeof message === 'string'
      ? new TextEncoder().encode(message)
      : message;
    
    const result = await this.authenticate(messageBytes);
    
    // Convert signature to base64
    let binary = '';
    for (const byte of result.signature) {
      binary += String.fromCharCode(byte);
    }
    return btoa(binary);
  }
}

/**
 * Singleton instance
 */
let passkeyServiceInstance: PasskeyService | null = null;

export function getPasskeyService(): PasskeyService {
  if (!passkeyServiceInstance) {
    passkeyServiceInstance = new PasskeyService();
  }
  return passkeyServiceInstance;
}

/**
 * Check if passkey is available (convenience function)
 */
export async function isPasskeyAvailable(): Promise<boolean> {
  return PasskeyService.canAuthenticate();
}
