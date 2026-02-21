/**
 * Channel Manager Tests
 *
 * Tests for payment channel management operations.
 */

import { ChannelManager, findBestChannelForPayment } from './ChannelManager';
import { Channel, ChannelStatus } from '@shared/channel-logic';
import { BigNumber } from 'bignumber.js';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';

describe('Channel Manager', () => {
  let channelManager: ChannelManager;

  beforeEach(() => {
    channelManager = new ChannelManager();
  });

  afterEach(() => {
    channelManager.clearAll();
  });

  describe('opening channels', () => {
    it('should open a new channel successfully', async () => {
      const config = {
        userAddress: 'user1',
        aggregatorAddress: 'agg1',
        initialBalance: '1000000',
        userPercentage: 100,
      };

      const result = await channelManager.openChannel(config);

      expect(result.channelAddress).toBeTruthy();
      expect(result.channel.user).toBe('user1');
      expect(result.channel.aggregator).toBe('agg1');
      expect(result.channel.status).toBe(ChannelStatus.OPEN);
      expect(result.channel.nonce).toBe(0);
    });

    it('should split balance correctly', async () => {
      const config = {
        userAddress: 'user1',
        aggregatorAddress: 'agg1',
        initialBalance: '1000000',
        userPercentage: 80,
      };

      const result = await channelManager.openChannel(config);

      expect(result.channel.userBalance).toBe('800000');
      expect(result.channel.aggregatorBalance).toBe('200000');
    });

    it('should validate balance invariant after opening', async () => {
      const config = {
        userAddress: 'user1',
        aggregatorAddress: 'agg1',
        initialBalance: '1000000',
        userPercentage: 100,
      };

      const result = await channelManager.openChannel(config);
      const channel = result.channel;

      const userBalance = new BigNumber(channel.userBalance);
      const aggregatorBalance = new BigNumber(channel.aggregatorBalance);
      const totalBalance = new BigNumber(channel.balanceLamports);

      expect(userBalance.plus(aggregatorBalance).isEqualTo(totalBalance)).toBe(true);
    });

    it('should reject invalid percentage', async () => {
      const config = {
        userAddress: 'user1',
        aggregatorAddress: 'agg1',
        initialBalance: '1000000',
        userPercentage: 150, // > 100
      };

      await expect(channelManager.openChannel(config)).rejects.toThrow();
    });

    it('should reject zero balance', async () => {
      const config = {
        userAddress: 'user1',
        aggregatorAddress: 'agg1',
        initialBalance: '0',
        userPercentage: 100,
      };

      await expect(channelManager.openChannel(config)).rejects.toThrow();
    });
  });

  describe('updating channels', () => {
    let testChannel: Channel;

    beforeEach(async () => {
      const config = {
        userAddress: 'user1',
        aggregatorAddress: 'agg1',
        initialBalance: '1000000',
        userPercentage: 100,
      };

      const result = await channelManager.openChannel(config);
      testChannel = result.channel;
    });

    it('should update channel state after payment', async () => {
      const paymentAmount = new BigNumber('100000');

      const result = await channelManager.updateChannel(
        testChannel.channelId,
        paymentAmount,
        'aggregator'
      );

      expect(result.newNonce).toBe(1);
      expect(result.userBalance).toBe('900000');
      expect(result.aggregatorBalance).toBe('100000');
    });

    it('should increment nonce on update', async () => {
      const paymentAmount = new BigNumber('100000');

      await channelManager.updateChannel(
        testChannel.channelId,
        paymentAmount,
        'aggregator'
      );

      const updatedChannel = channelManager.getChannel(testChannel.channelId);
      expect(updatedChannel?.nonce).toBe(1);
    });

    it('should maintain invariant after update', async () => {
      const paymentAmount = new BigNumber('100000');

      await channelManager.updateChannel(
        testChannel.channelId,
        paymentAmount,
        'aggregator'
      );

      const updatedChannel = channelManager.getChannel(testChannel.channelId);
      const userBalance = new BigNumber(updatedChannel!.userBalance);
      const aggregatorBalance = new BigNumber(updatedChannel!.aggregatorBalance);
      const totalBalance = new BigNumber(updatedChannel!.balanceLamports);

      expect(userBalance.plus(aggregatorBalance).isEqualTo(totalBalance)).toBe(true);
    });

    it('should reject payment exceeding balance', async () => {
      const largeAmount = new BigNumber('2000000'); // More than total

      await expect(
        channelManager.updateChannel(testChannel.channelId, largeAmount, 'aggregator')
      ).rejects.toThrow();
    });
  });

  describe('closing channels', () => {
    it('should close channel successfully', async () => {
      const config = {
        userAddress: 'user1',
        aggregatorAddress: 'agg1',
        initialBalance: '1000000',
        userPercentage: 100,
      };

      const result = await channelManager.openChannel(config);
      const channelId = result.channelAddress;

      await channelManager.closeChannel(channelId);

      const channel = channelManager.getChannel(channelId);
      expect(channel?.status).toBe(ChannelStatus.CLOSING);
    });

    it('should settle channel after challenge period', async () => {
      const config = {
        userAddress: 'user1',
        aggregatorAddress: 'agg1',
        initialBalance: '1000000',
        userPercentage: 100,
      };

      const result = await channelManager.openChannel(config);
      const channelId = result.channelAddress;

      await channelManager.closeChannel(channelId);
      await channelManager.settleChannel(channelId);

      const channel = channelManager.getChannel(channelId);
      expect(channel).toBeUndefined(); // Should be removed
    });
  });

  describe('channel queries', () => {
    beforeEach(async () => {
      // Open multiple channels
      await channelManager.openChannel({
        userAddress: 'user1',
        aggregatorAddress: 'agg1',
        initialBalance: '1000000',
        userPercentage: 100,
      });

      await channelManager.openChannel({
        userAddress: 'user1',
        aggregatorAddress: 'agg2',
        initialBalance: '500000',
        userPercentage: 80,
      });
    });

    it('should get active channels', () => {
      const activeChannels = channelManager.getActiveChannels();

      expect(activeChannels.length).toBe(2);
      expect(activeChannels.every(ch => ch.status === ChannelStatus.OPEN)).toBe(true);
    });

    it('should get channels for specific aggregator', () => {
      const agg1Channels = channelManager.getChannelsForAggregator('agg1');

      expect(agg1Channels.length).toBe(1);
      expect(agg1Channels[0].aggregator).toBe('agg1');
    });

    it('should get channel by ID', () => {
      const channels = channelManager.getActiveChannels();
      const channelId = channels[0].channelId;

      const channel = channelManager.getChannel(channelId);

      expect(channel).toBeTruthy();
      expect(channel?.channelId).toBe(channelId);
    });
  });

  describe('channel metrics', () => {
    it('should calculate utilization percentage', () => {
      const config = {
        userAddress: 'user1',
        aggregatorAddress: 'agg1',
        initialBalance: '1000000',
        userPercentage: 80,
      };

      return channelManager.openChannel(config).then((result) => {
        const utilization = channelManager.getUtilization(result.channelAddress);

        expect(utilization).toBe(80);
      });
    });

    it('should detect when channel needs refill', () => {
      const config = {
        userAddress: 'user1',
        aggregatorAddress: 'agg1',
        initialBalance: '1000000',
        userPercentage: 10, // Only 10%
      };

      return channelManager.openChannel(config).then((result) => {
        const needsRefill = channelManager.needsRefill(result.channelAddress, 20);

        expect(needsRefill).toBe(true);
      });
    });
  });

  describe('finding best channel', () => {
    let channels: Channel[];

    beforeEach(async () => {
      // Channel 1: 500k balance
      const result1 = await channelManager.openChannel({
        userAddress: 'user1',
        aggregatorAddress: 'agg1',
        initialBalance: '1000000',
        userPercentage: 50,
      });

      // Channel 2: 300k balance
      const result2 = await channelManager.openChannel({
        userAddress: 'user1',
        aggregatorAddress: 'agg2',
        initialBalance: '500000',
        userPercentage: 60,
      });

      channels = channelManager.getActiveChannels();
    });

    it('should find best channel for payment', () => {
      const amount = new BigNumber('100000'); // 100k

      const bestChannel = findBestChannelForPayment(amount, channels);

      expect(bestChannel).toBeTruthy();
      expect(new BigNumber(bestChannel!.userBalance).isGreaterThanOrEqualTo(amount)).toBe(true);
    });

    it('should prefer channel with lowest sufficient balance', () => {
      const amount = new BigNumber('100000');

      const bestChannel = findBestChannelForPayment(amount, channels);

      // Should pick channel 2 with 300k over channel 1 with 500k
      expect(bestChannel!.aggregator).toBe('agg2');
    });

    it('should return null if no channel has sufficient balance', () => {
      const largeAmount = new BigNumber('1000000');

      const bestChannel = findBestChannelForPayment(largeAmount, channels);

      expect(bestChannel).toBeNull();
    });
  });
});
