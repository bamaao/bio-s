/**
 * Channel Logic Tests
 *
 * Tests for state channel validation and invariant checking.
 */

import {
  ChannelStatus,
  validateStateUpdate,
  isWithinChallengePeriod,
  calculateChallengeDeadline,
  shouldAutoSettle,
  updateChannelAfterPayment,
  createStateUpdate,
  encodeStateUpdateForSigning,
  decodeStateUpdateFromSigning,
  calculatePaymentDelta,
  validatePaymentAmount,
  generateNextNonce,
  createInitialChannelState,
  detectStateRollback,
  getChannelUtilization,
  needsChannelRefill,
} from './channel-logic';
import { BigNumber } from 'bignumber.js';
import { describe, it, expect, beforeEach } from '@jest/globals';

describe('Channel Logic', () => {
  let mockChannel: any;

  beforeEach(() => {
    mockChannel = {
      channelId: 'test-channel-1',
      user: 'user1',
      aggregator: 'agg1',
      balanceLamports: '1000000',
      userBalance: '800000',
      aggregatorBalance: '200000',
      nonce: 5,
      status: ChannelStatus.OPEN,
      challengeDeadline: 0,
      createdAt: Date.now() - 3600000,
      lastUpdated: Date.now() - 60000,
    };
  });

  describe('state update validation', () => {
    it('should validate correct state update', async () => {
      const newStateUpdate = {
        channelId: mockChannel.channelId,
        nonce: 6, // Higher than current
        userBalance: '700000',
        aggregatorBalance: '300000',
        timestamp: Date.now(),
        signatures: {
          user: 'mock-user-sig',
          aggregator: 'mock-agg-sig',
        },
      };

      const result = await validateStateUpdate(mockChannel, newStateUpdate);

      expect(result.valid).toBe(true);
    });

    it('should reject lower nonce', async () => {
      const newStateUpdate = {
        channelId: mockChannel.channelId,
        nonce: 4, // Lower than current
        userBalance: '900000',
        aggregatorBalance: '100000',
        timestamp: Date.now(),
        signatures: {
          user: 'mock-user-sig',
          aggregator: 'mock-agg-sig',
        },
      };

      const result = await validateStateUpdate(mockChannel, newStateUpdate);

      expect(result.valid).toBe(false);
      expect(result.error).toContain('Nonce must increase');
    });

    it('should reject broken balance invariant', async () => {
      const newStateUpdate = {
        channelId: mockChannel.channelId,
        nonce: 6,
        userBalance: '700000',
        aggregatorBalance: '200000', // Sum != total
        timestamp: Date.now(),
        signatures: {
          user: 'mock-user-sig',
          aggregator: 'mock-agg-sig',
        },
      };

      const result = await validateStateUpdate(mockChannel, newStateUpdate);

      expect(result.valid).toBe(false);
      expect(result.error).toContain('Balance invariant broken');
    });

    it('should reject negative user balance', async () => {
      const newStateUpdate = {
        channelId: mockChannel.channelId,
        nonce: 6,
        userBalance: '-100000', // Negative!
        aggregatorBalance: '1100000',
        timestamp: Date.now(),
        signatures: {
          user: 'mock-user-sig',
          aggregator: 'mock-agg-sig',
        },
      };

      const result = await validateStateUpdate(mockChannel, newStateUpdate);

      expect(result.valid).toBe(false);
      expect(result.error).toContain('non-negative');
    });
  });

  describe('challenge period', () => {
    it('should detect within challenge period', () => {
      const channelInChallenge = {
        ...mockChannel,
        status: ChannelStatus.CLOSING,
        challengeDeadline: Date.now() + 3600000, // 1 hour from now
      };

      const isInChallenge = isWithinChallengePeriod(channelInChallenge);

      expect(isInChallenge).toBe(true);
    });

    it('should detect expired challenge period', () => {
      const channelInChallenge = {
        ...mockChannel,
        status: ChannelStatus.CLOSING,
        challengeDeadline: Date.now() - 3600000, // 1 hour ago
      };

      const isInChallenge = isWithinChallengePeriod(channelInChallenge);

      expect(isInChallenge).toBe(false);
    });

    it('should return false for non-challenge status', () => {
      const isInChallenge = isWithinChallengePeriod(mockChannel);

      expect(isInChallenge).toBe(false);
    });

    it('should calculate challenge deadline', () => {
      const deadline = calculateChallengeDeadline(3600000); // 1 hour
      const now = Date.now();

      expect(deadline).toBeGreaterThan(now);
      expect(deadline).toBeLessThanOrEqual(now + 3600000 + 1000);
    });
  });

  describe('auto-settle logic', () => {
    it('should trigger auto-settle after max age', () => {
      const oldChannel = {
        ...mockChannel,
        createdAt: Date.now() - (8 * 24 * 60 * 60 * 1000), // 8 days ago
      };

      const shouldSettle = shouldAutoSettle(oldChannel);

      expect(shouldSettle).toBe(true);
    });

    it('should not auto-settle recent channel', () => {
      const shouldSettle = shouldAutoSettle(mockChannel);

      expect(shouldSettle).toBe(false);
    });
  });

  describe('payment operations', () => {
    it('should update channel after payment to aggregator', () => {
      const paymentAmount = new BigNumber('100000');

      const updatedChannel = updateChannelAfterPayment(
        mockChannel,
        paymentAmount,
        'aggregator'
      );

      expect(updatedChannel.userBalance).toBe('700000'); // 800k - 100k
      expect(updatedChannel.aggregatorBalance).toBe('300000'); // 200k + 100k
      expect(updatedChannel.nonce).toBe(6);
    });

    it('should update channel after payment to user', () => {
      const paymentAmount = new BigNumber('100000');

      const updatedChannel = updateChannelAfterPayment(
        mockChannel,
        paymentAmount,
        'user'
      );

      expect(updatedChannel.userBalance).toBe('900000'); // 800k + 100k
      expect(updatedChannel.aggregatorBalance).toBe('100000'); // 200k - 100k
      expect(updatedChannel.nonce).toBe(6);
    });

    it('should calculate payment delta correctly', () => {
      const previousState = {
        ...mockChannel,
        nonce: 5,
        userBalance: '800000',
        aggregatorBalance: '200000',
      };

      const newState = {
        channelId: mockChannel.channelId,
        nonce: 6,
        userBalance: '700000',
        aggregatorBalance: '300000',
        timestamp: Date.now(),
        signatures: {
          user: 'sig',
          aggregator: 'sig',
        },
      };

      const delta = calculatePaymentDelta(previousState, newState);

      expect(delta.toFixed()).toBe('100000'); // User paid 100k
    });
  });

  describe('payment validation', () => {
    it('should validate sufficient balance', () => {
      const channel = { ...mockChannel };
      const paymentAmount = new BigNumber('100000');

      const result = validatePaymentAmount(channel, paymentAmount);

      expect(result.valid).toBe(true);
    });

    it('should reject payment exceeding balance', () => {
      const channel = { ...mockChannel };
      const paymentAmount = new BigNumber('900000'); // More than user balance

      const result = validatePaymentAmount(channel, paymentAmount);

      expect(result.valid).toBe(false);
      expect(result.error).toContain('Insufficient balance');
    });

    it('should reject zero amount payment', () => {
      const channel = { ...mockChannel };
      const paymentAmount = new BigNumber('0');

      const result = validatePaymentAmount(channel, paymentAmount);

      expect(result.valid).toBe(false);
    });

    it('should reject negative amount payment', () => {
      const channel = { ...mockChannel };
      const paymentAmount = new BigNumber('-100');

      const result = validatePaymentAmount(channel, paymentAmount);

      expect(result.valid).toBe(false);
    });
  });

  describe('nonce management', () => {
    it('should increment nonce', () => {
      const currentNonce = 5;
      const nextNonce = generateNextNonce(currentNonce);

      expect(nextNonce).toBe(6);
    });

    it('should create initial channel with nonce 0', () => {
      const channel = createInitialChannelState(
        'test-channel',
        'user1',
        'agg1',
        '1000000',
        100
      );

      expect(channel.nonce).toBe(0);
      expect(channel.status).toBe(ChannelStatus.OPEN);
    });
  });

  describe('rollback detection', () => {
    it('should detect state rollback', () => {
      const knownStates = new Map([
        [5, { channelId: 'test', nonce: 5, userBalance: '100', aggregatorBalance: '100', timestamp: Date.now(), signatures: { user: 'sig', aggregator: 'sig' } }],
        [6, { channelId: 'test', nonce: 6, userBalance: '100', aggregatorBalance: '100', timestamp: Date.now(), signatures: { user: 'sig', aggregator: 'sig' } }],
        [7, { channelId: 'test', nonce: 7, userBalance: '100', aggregatorBalance: '100', timestamp: Date.now(), signatures: { user: 'sig', aggregator: 'sig' } }],
      ]);

      const proposedState = {
        channelId: 'test',
        nonce: 5, // Old nonce!
        userBalance: '100',
        aggregatorBalance: '100',
        timestamp: Date.now(),
        signatures: { user: 'sig', aggregator: 'sig' },
      };

      const isRollback = detectStateRollback(proposedState, knownStates);

      expect(isRollback).toBe(true);
    });

    it('should not detect rollback for higher nonce', () => {
      const knownStates = new Map([
        [5, { channelId: 'test', nonce: 5, userBalance: '100', aggregatorBalance: '100', timestamp: Date.now(), signatures: { user: 'sig', aggregator: 'sig' } }],
      ]);

      const proposedState = {
        channelId: 'test',
        nonce: 6, // Higher nonce
        userBalance: '100',
        aggregatorBalance: '100',
        timestamp: Date.now(),
        signatures: { user: 'sig', aggregator: 'sig' },
      };

      const isRollback = detectStateRollback(proposedState, knownStates);

      expect(isRollback).toBe(false);
    });
  });

  describe('channel metrics', () => {
    it('should calculate channel utilization', () => {
      const utilization = getChannelUtilization(mockChannel);

      expect(utilization).toBe(80); // 800k / 1000k * 100
    });

    it('should detect channel needs refill', () => {
      const lowBalanceChannel = {
        ...mockChannel,
        userBalance: '100000', // 10%
        balanceLamports: '1000000',
      };

      const needsRefill = needsChannelRefill(lowBalanceChannel, 20);

      expect(needsRefill).toBe(true);
    });

    it('should not need refill when healthy', () => {
      const needsRefill = needsChannelRefill(mockChannel, 20);

      expect(needsRefill).toBe(false);
    });
  });

  describe('state encoding/decoding', () => {
    it('should encode state update for signing', () => {
      const stateUpdate = {
        channelId: 'test-channel',
        nonce: 5,
        userBalance: '800000',
        aggregatorBalance: '200000',
        timestamp: Date.now(),
      };

      const encoded = encodeStateUpdateForSigning(stateUpdate);

      expect(encoded).toBeInstanceOf(Uint8Array);
      expect(encoded.length).toBeGreaterThan(0);
    });

    it('should decode state update correctly', () => {
      const originalState = {
        channelId: 'test-channel',
        nonce: 5,
        userBalance: '800000',
        aggregatorBalance: '200000',
        timestamp: Date.now(),
      };

      const encoded = encodeStateUpdateForSigning(originalState);
      const decoded = decodeStateUpdateFromSigning(encoded);

      expect(decoded.channelId).toBe(originalState.channelId);
      expect(decoded.nonce).toBe(originalState.nonce);
      expect(decoded.userBalance).toBe(originalState.userBalance);
      expect(decoded.aggregatorBalance).toBe(originalState.aggregatorBalance);
    });
  });
});
