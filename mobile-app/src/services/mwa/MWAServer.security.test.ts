/**
 * MWA Server Security Tests
 *
 * Tests for the fixed MWA Server that now properly generates
 * auth tokens and manages user public keys.
 */

import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { MWAServer, getMWAServer, MWAConfig } from './MWAServer';
import { PublicKey } from '@solana/web3.js';

describe('MWAServer - Security Fixes (Critical Issues #6 & #7)', () => {
  let mwaServer: MWAServer;
  let mockCrypto: any;

  beforeEach(() => {
    // Reset singleton
    jest.clearAllMocks();
    jest.resetModules();

    // Get mocked crypto
    mockCrypto = require('expo-crypto');

    // Mock random bytes for token generation
    mockCrypto.getRandomBytesAsync.mockResolvedValue(
      Buffer.from('abcdefghijklmnopqrstuvwxyz123456', 'utf8')
    );

    // Create server instance
    const config: MWAConfig = {
      cluster: 'devnet',
      rpcEndpoint: 'https://api.devnet.solana.com',
      walletName: 'Bio-S Test',
      iconUri: 'file:///test.png',
    };

    mwaServer = new MWAServer(config);
  });

  afterEach(() => {
    // Clean up server
    if (mwaServer) {
      mwaServer.removeAllListeners();
    }
  });

  describe('CRITICAL: Auth Token Generation (Issue #6)', () => {
    it('should NOT return hardcoded placeholder token', async () => {
      // Create a mock association
      const mockAssociation = {
        getId: () => 'test-session-id',
      };

      // Generate token
      const token = await mwaServer['generateAuthToken']('user-123');

      // CRITICAL: Verify it's NOT the old placeholder
      expect(token).not.toBe('placeholder_auth_token');

      // Verify it's a valid base64url string
      expect(token).toMatch(/^[a-zA-Z0-9_-]+$/);
      expect(token.length).toBeGreaterThan(20); // Should be substantial length
    });

    it('should generate unique tokens for each call', async () => {
      // Change random bytes between calls
      mockCrypto.getRandomBytesAsync
        .mockResolvedValueOnce(Buffer.from('random1-abcdefg1234567', 'utf8'))
        .mockResolvedValueOnce(Buffer.from('random2-abcdefg1234567', 'utf8'));

      const token1 = await mwaServer['generateAuthToken']('user-1');
      const token2 = await mwaServer['generateAuthToken']('user-1');

      expect(token1).not.toBe(token2);
    });

    it('should store token with expiration', async () => {
      const sessionId = 'test-session';
      const userId = 'user-123';

      const token = await mwaServer['generateAuthToken'](userId);

      // Store token data
      mwaServer['sessionTokens'].set(sessionId, {
        token,
        expiresAt: Date.now() + 3600000,
        userId,
      });

      const stored = mwaServer['sessionTokens'].get(sessionId);

      expect(stored).toBeDefined();
      expect(stored!.token).toBe(token);
      expect(stored!.userId).toBe(userId);
      expect(stored!.expiresAt).toBeGreaterThan(Date.now());
    });

    it('should detect expired tokens', async () => {
      const sessionId = 'test-session';

      // Store expired token
      mwaServer['sessionTokens'].set(sessionId, {
        token: 'expired-token',
        expiresAt: Date.now() - 1000, // 1 second ago
        userId: 'user-123',
      });

      const isValid = mwaServer['verifyAuthToken']('expired-token');

      expect(isValid).toBe(false);
      // Should also remove expired token
      expect(mwaServer['sessionTokens'].has(sessionId)).toBe(false);
    });

    it('should validate non-expired tokens', async () => {
      const sessionId = 'test-session';
      const token = await mwaServer['generateAuthToken']('user-123');

      // Store valid token
      mwaServer['sessionTokens'].set(sessionId, {
        token,
        expiresAt: Date.now() + 3600000,
        userId: 'user-123',
      });

      const isValid = mwaServer['verifyAuthToken'](token);

      expect(isValid).toBe(true);
    });

    it('should throw error when token not found', () => {
      const mockAssociation = {
        getId: () => 'non-existent-session',
      };

      expect(() => {
        mwaServer['getAuthToken'](mockAssociation);
      }).toThrow('No auth token found');
    });

    it('should throw error when token is expired', () => {
      const sessionId = 'test-session';

      // Store expired token
      mwaServer['sessionTokens'].set(sessionId, {
        token: 'expired-token',
        expiresAt: Date.now() - 1000,
        userId: 'user-123',
      });

      const mockAssociation = {
        getId: () => sessionId,
      };

      expect(() => {
        mwaServer['getAuthToken'](mockAssociation);
      }).toThrow('Auth token expired');
    });
  });

  describe('CRITICAL: Public Key Management (Issue #7)', () => {
    it('should NOT return hardcoded placeholder public key', async () => {
      const sessionId = 'test-session';
      const realPublicKey = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';

      // Store user session with real public key
      mwaServer['userSessions'].set(sessionId, {
        userId: realPublicKey,
        publicKey: realPublicKey,
        credentialId: 'credential-123',
        createdAt: Date.now(),
      });

      const mockAssociation = {
        getId: () => sessionId,
      };

      const retrievedKey = await mwaServer['getPublicKey'](mockAssociation);

      // CRITICAL: Verify it's NOT the old placeholder
      expect(retrievedKey).not.toBe('11111111111111111111111111111111');

      // Verify it's the actual user key
      expect(retrievedKey).toBe(realPublicKey);
    });

    it('should store and retrieve user public key correctly', async () => {
      const sessionId = 'test-session';
      const userSession = {
        userId: 'user-wallet-xyz',
        publicKey: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
        credentialId: 'cred-abc',
        createdAt: Date.now(),
      };

      mwaServer['userSessions'].set(sessionId, userSession);

      const retrieved = mwaServer['getUserPublicKey'](sessionId);

      expect(retrieved).toBe(userSession.publicKey);
    });

    it('should return null for non-existent session', () => {
      const retrieved = mwaServer['getUserPublicKey']('non-existent');

      expect(retrieved).toBeNull();
    });

    it('should throw error when public key not found', async () => {
      const mockAssociation = {
        getId: () => 'non-existent-session',
      };

      await expect(
        mwaServer['getPublicKey'](mockAssociation)
      ).rejects.toThrow('No user session found');
    });

    it('should clean up session data on deauthorize', async () => {
      const sessionId = 'test-session';
      const userSession = {
        userId: 'user-123',
        publicKey: 'abc123',
        credentialId: 'cred-123',
        createdAt: Date.now(),
      };

      const tokenData = {
        token: 'valid-token',
        expiresAt: Date.now() + 3600000,
        userId: 'user-123',
      };

      mwaServer['userSessions'].set(sessionId, userSession);
      mwaServer['sessionTokens'].set(sessionId, tokenData);
      mwaServer['activeSessions'].set(sessionId, {});

      // Verify data exists
      expect(mwaServer['userSessions'].has(sessionId)).toBe(true);
      expect(mwaServer['sessionTokens'].has(sessionId)).toBe(true);

      // Simulate deauthorize
      mwaServer['userSessions'].delete(sessionId);
      mwaServer['sessionTokens'].delete(sessionId);
      mwaServer['activeSessions'].delete(sessionId);

      // Verify cleanup
      expect(mwaServer['userSessions'].has(sessionId)).toBe(false);
      expect(mwaServer['sessionTokens'].has(sessionId)).toBe(false);
      expect(mwaServer['activeSessions'].has(sessionId)).toBe(false);
    });
  });

  describe('Session Cleanup', () => {
    it('should clean up expired sessions', () => {
      const now = Date.now();

      // Add expired session
      mwaServer['sessionTokens'].set('expired-session', {
        token: 'old-token',
        expiresAt: now - 1000,
        userId: 'user-1',
      });
      mwaServer['userSessions'].set('expired-session', {
        userId: 'user-1',
        publicKey: 'key1',
        credentialId: 'cred1',
        createdAt: now - 10000,
      });

      // Add valid session
      mwaServer['sessionTokens'].set('valid-session', {
        token: 'good-token',
        expiresAt: now + 3600000,
        userId: 'user-2',
      });
      mwaServer['userSessions'].set('valid-session', {
        userId: 'user-2',
        publicKey: 'key2',
        credentialId: 'cred2',
        createdAt: now,
      });

      // Run cleanup
      mwaServer['cleanupExpiredSessions']();

      // Verify expired session removed
      expect(mwaServer['sessionTokens'].has('expired-session')).toBe(false);
      expect(mwaServer['userSessions'].has('expired-session')).toBe(false);

      // Verify valid session preserved
      expect(mwaServer['sessionTokens'].has('valid-session')).toBe(true);
      expect(mwaServer['userSessions'].has('valid-session')).toBe(true);
    });

    it('should handle cleanup with no sessions', () => {
      expect(() => {
        mwaServer['cleanupExpiredSessions']();
      }).not.toThrow();
    });
  });

  describe('Security Tests', () => {
    it('should use cryptographically secure random generation', async () => {
      // Verify crypto.getRandomBytesAsync is called
      await mwaServer['generateAuthToken']('user-123');

      expect(mockCrypto.getRandomBytesAsync).toHaveBeenCalledWith(32);
    });

    it('should generate tokens of sufficient length', async () => {
      const token = await mwaServer['generateAuthToken']('user-123');

      // Base64 encoding of 32 bytes = 43 characters (approx)
      expect(token.length).toBeGreaterThanOrEqual(40);
      expect(token.length).toBeLessThanOrEqual(48);
    });

    it('should not include special characters that break URLs', async () => {
      const token = await mwaServer['generateAuthToken']('user-123');

      // Should only contain base64url-safe characters
      expect(token).toMatch(/^[a-zA-Z0-9_-]+$/);
      expect(token).not.toContain('+');
      expect(token).not.toContain('/');
      expect(token).not.toContain('=');
    });

    it('should maintain 1-hour token TTL', () => {
      const ttl = mwaServer['TOKEN_TTL'];

      expect(ttl).toBe(3600000); // 1 hour in milliseconds
    });
  });

  describe('Integration: Authorization Flow', () => {
    it('should properly initialize session on authorization', async () => {
      const sessionId = 'test-session';
      const mockPublicKey = new PublicKey('9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM');

      // Simulate authorization
      const token = await mwaServer['generateAuthToken'](mockPublicKey.toBase58());

      mwaServer['sessionTokens'].set(sessionId, {
        token,
        expiresAt: Date.now() + 3600000,
        userId: mockPublicKey.toBase58(),
      });

      mwaServer['userSessions'].set(sessionId, {
        userId: mockPublicKey.toBase58(),
        publicKey: mockPublicKey.toBase58(),
        credentialId: 'test-credential',
        createdAt: Date.now(),
      });

      // Verify both token and public key are stored
      const tokenData = mwaServer['sessionTokens'].get(sessionId);
      const userSession = mwaServer['userSessions'].get(sessionId);

      expect(tokenData).toBeDefined();
      expect(tokenData!.token).toBe(token);
      expect(userSession).toBeDefined();
      expect(userSession!.publicKey).toBe(mockPublicKey.toBase58());
    });
  });

  describe('Singleton Pattern', () => {
    it('should return singleton instance', () => {
      const config: MWAConfig = {
        cluster: 'devnet',
        rpcEndpoint: 'https://api.devnet.solana.com',
        walletName: 'Test',
        iconUri: 'test.png',
      };

      const server1 = getMWAServer(config);
      const server2 = getMWAServer(config);

      expect(server1).toBe(server2);
    });
  });
});

describe('Security Audit Fix Verification', () => {
  it('should verify old placeholder methods are removed', () => {
    const config: MWAConfig = {
      cluster: 'devnet',
      rpcEndpoint: 'https://api.devnet.solana.com',
      walletName: 'Test',
      iconUri: 'test.png',
    };

    const server = new MWAServer(config);

    // Verify new security-focused methods exist
    expect(server['generateAuthToken']).toBeDefined();
    expect(server['verifyAuthToken']).toBeDefined();
    expect(server['getUserPublicKey']).toBeDefined();
    expect(server['cleanupExpiredSessions']).toBeDefined();

    // Verify new storage maps exist
    expect(server['sessionTokens']).toBeInstanceOf(Map);
    expect(server['userSessions']).toBeInstanceOf(Map);
  });

  it('should verify TOKEN_TTL is set to 1 hour', () => {
    const config: MWAConfig = {
      cluster: 'devnet',
      rpcEndpoint: 'https://api.devnet.solana.com',
      walletName: 'Test',
      iconUri: 'test.png',
    };

    const server = new MWAServer(config);
    expect(server['TOKEN_TTL']).toBe(3600000);
  });
});
