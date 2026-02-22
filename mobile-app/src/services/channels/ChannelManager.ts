/**
 * Channel Manager
 *
 * Manages payment channels with aggregators.
 * Handles opening, updating, and closing channels.
 */

import { PublicKey } from '@solana/web3.js';
import { Channel, ChannelStatus } from '@shared/channel-logic';
import { BigNumber } from 'bignumber.js';

// Re-export for convenience  
export type { Channel };
export { ChannelStatus };

export interface ChannelConfig {
  userAddress: string;
  aggregatorAddress: string;
  initialBalance: string; // BigNumber as string
  userPercentage: number; // 0-100
}

export interface ChannelOpenResult {
  channelAddress: string;
  channel: Channel;
  signature: string;
}

export interface ChannelUpdateResult {
  newNonce: number;
  userBalance: string;
  aggregatorBalance: string;
  signature: string;
}

/**
 * Channel Manager Service
 */
export class ChannelManager {
  private activeChannels: Map<string, Channel> = new Map();
  private pendingUpdates: Map<string, number> = new Map();

  /**
   * Open a new payment channel
   *
   * @param config - Channel configuration
   * @returns Channel open result
   */
  async openChannel(config: ChannelConfig): Promise<ChannelOpenResult> {
    try {
      console.log('[ChannelManager] Opening channel:', config);

      // Validate configuration
      this.validateChannelConfig(config);

      // Calculate initial balances
      const totalBalance = new BigNumber(config.initialBalance);
      const userBalance = totalBalance.times(config.userPercentage).div(100);
      const aggregatorBalance = totalBalance.minus(userBalance);

      // Create channel object
      const channel: Channel = {
        channelId: this.deriveChannelAddress(
          config.userAddress,
          config.aggregatorAddress,
          0 // initial nonce
        ),
        user: config.userAddress,
        aggregator: config.aggregatorAddress,
        balanceLamports: totalBalance.toFixed(),
        userBalance: userBalance.toFixed(),
        aggregatorBalance: aggregatorBalance.toFixed(),
        nonce: 0,
        status: ChannelStatus.OPENING,
        createdAt: Date.now(),
        lastUpdated: Date.now(),
      };

      // In production, this would:
      // 1. Build and send Solana transaction to open channel on-chain
      // 2. Wait for confirmation
      // 3. Update channel status to OPEN

      // For now, simulate channel opening
      channel.status = ChannelStatus.OPEN;

      // Store active channel
      this.activeChannels.set(channel.channelId, channel);

      console.log('[ChannelManager] Channel opened successfully:', channel);

      return {
        channelAddress: channel.channelId,
        channel,
        signature: 'mock_signature',
      };
    } catch (error) {
      console.error('[ChannelManager] Failed to open channel:', error);
      throw new Error(`Channel opening failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Update channel state (off-chain)
   *
   * @param channelId - Channel address
   * @param amount - Payment amount
   * @param recipient - 'user' or 'aggregator'
   * @returns Update result with new signatures
   */
  async updateChannel(
    channelId: string,
    amount: BigNumber,
    recipient: 'user' | 'aggregator'
  ): Promise<ChannelUpdateResult> {
    try {
      const channel = this.activeChannels.get(channelId);

      if (!channel) {
        throw new Error('Channel not found');
      }

      if (!channelIsOperational(channel)) {
        throw new Error('Channel is not operational');
      }

      // Validate payment amount
      const currentUserBalance = new BigNumber(channel.userBalance);

      if (recipient === 'aggregator') {
        if (amount.isGreaterThan(currentUserBalance)) {
          throw new Error('Insufficient balance in channel');
        }
      }

      // Calculate new balances
      const newUserBalance = recipient === 'user'
        ? currentUserBalance.plus(amount)
        : currentUserBalance.minus(amount);

      const newAggregatorBalance = new BigNumber(channel.balanceLamports).minus(newUserBalance);

      // Verify invariant
      const totalBalance = new BigNumber(channel.balanceLamports);
      if (!newUserBalance.plus(newAggregatorBalance).isEqualTo(totalBalance)) {
        throw new Error('Balance invariant violation');
      }

      // Increment nonce
      const newNonce = channel.nonce + 1;

      // Update channel
      channel.userBalance = newUserBalance.toFixed();
      channel.aggregatorBalance = newAggregatorBalance.toFixed();
      channel.nonce = newNonce;
      channel.lastUpdated = Date.now();

      // In production, this would:
      // 1. Create state update object
      // 2. Sign with user's Secp256r1 key
      // 3. Send to aggregator for countersignature
      // 4. Store signed state update

      console.log('[ChannelManager] Channel updated:', {
        channelId,
        nonce: newNonce,
        userBalance: newUserBalance.toFixed(),
        aggregatorBalance: newAggregatorBalance.toFixed(),
      });

      return {
        newNonce,
        userBalance: newUserBalance.toFixed(),
        aggregatorBalance: newAggregatorBalance.toFixed(),
        signature: 'mock_signature',
      };
    } catch (error) {
      console.error('[ChannelManager] Failed to update channel:', error);
      throw new Error(`Channel update failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Save updated channel state locally
   *
   * @param channel - Updated channel data
   */
  saveChannelState(channel: Channel): void {
    this.activeChannels.set(channel.channelId, channel);
    console.log('[ChannelManager] Channel state saved:', channel.channelId);
  }

  /**
   * Close channel (initiate challenge period)
   *
   * @param channelId - Channel address
   * @returns Transaction signature
   */
  async closeChannel(channelId: string): Promise<string> {
    try {
      const channel = this.activeChannels.get(channelId);

      if (!channel) {
        throw new Error('Channel not found');
      }

      if (!channelIsOperational(channel)) {
        throw new Error('Channel is not operational');
      }

      // Update status
      channel.status = ChannelStatus.CLOSING;
      channel.lastUpdated = Date.now();

      // In production, this would send close transaction to Solana
      // starting the 24-hour challenge period

      console.log('[ChannelManager] Channel closing initiated:', channelId);

      return 'mock_close_signature';
    } catch (error) {
      console.error('[ChannelManager] Failed to close channel:', error);
      throw new Error(`Channel close failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Settle channel (after challenge period)
   *
   * @param channelId - Channel address
   * @returns Transaction signature
   */
  async settleChannel(channelId: string): Promise<string> {
    try {
      const channel = this.activeChannels.get(channelId);

      if (!channel) {
        throw new Error('Channel not found');
      }

      if (channel.status !== ChannelStatus.CLOSING && channel.status !== ChannelStatus.CHALLENGE) {
        throw new Error('Channel is not in closing state');
      }

      // In production, this would verify challenge period has expired
      // and send settle transaction to distribute funds

      // Remove from active channels
      this.activeChannels.delete(channelId);

      console.log('[ChannelManager] Channel settled:', channelId);

      return 'mock_settle_signature';
    } catch (error) {
      console.error('[ChannelManager] Failed to settle channel:', error);
      throw new Error(`Channel settlement failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Get channel by address
   */
  getChannel(channelId: string): Channel | undefined {
    return this.activeChannels.get(channelId);
  }

  /**
   * Get all active channels
   */
  getActiveChannels(): Channel[] {
    return Array.from(this.activeChannels.values()).filter(channelIsOperational);
  }

  /**
   * Get channels for a specific aggregator
   */
  getChannelsForAggregator(aggregatorAddress: string): Channel[] {
    return this.getActiveChannels().filter(
      (ch) => ch.aggregator === aggregatorAddress
    );
  }

  /**
   * Get channels for a specific user
   */
  getUserChannels(userAddress: string): Channel[] {
    return Array.from(this.activeChannels.values()).filter(
      (ch) => ch.user === userAddress
    );
  }

  /**
   * Validate channel configuration
   */
  private validateChannelConfig(config: ChannelConfig): void {
    if (!config.userAddress || !config.aggregatorAddress) {
      throw new Error('Invalid addresses');
    }

    const balance = new BigNumber(config.initialBalance);
    if (balance.isLessThanOrEqualTo(0)) {
      throw new Error('Initial balance must be positive');
    }

    if (config.userPercentage < 0 || config.userPercentage > 100) {
      throw new Error('User percentage must be between 0 and 100');
    }
  }

  /**
   * Derive channel address (PDA)
   */
  private deriveChannelAddress(
    userAddress: string,
    aggregatorAddress: string,
    nonce: number
  ): string {
    // In production, this would calculate the actual Solana PDA
    // For now, return a mock address
    return `${userAddress.slice(0, 8)}${aggregatorAddress.slice(0, 8)}${nonce}`;
  }

  /**
   * Check if channel needs refill
   */
  needsRefill(channelId: string, threshold: number = 20): boolean {
    const channel = this.activeChannels.get(channelId);
    if (!channel) return false;

    const userBalance = new BigNumber(channel.userBalance);
    const totalBalance = new BigNumber(channel.balanceLamports);

    const utilizationPercentage = userBalance.div(totalBalance).times(100).toNumber();

    return utilizationPercentage < threshold;
  }

  /**
   * Get channel utilization percentage
   */
  getUtilization(channelId: string): number {
    const channel = this.activeChannels.get(channelId);
    if (!channel) return 0;

    const userBalance = new BigNumber(channel.userBalance);
    const totalBalance = new BigNumber(channel.balanceLamports);

    return userBalance.div(totalBalance).times(100).toNumber();
  }

  /**
   * Clear all channels (for testing)
   */
  clearAll(): void {
    this.activeChannels.clear();
    this.pendingUpdates.clear();
  }
}

/**
 * Check if channel is operational
 */
function channelIsOperational(channel: Channel): boolean {
  return channel.status === ChannelStatus.OPEN || channel.status === ChannelStatus.UPDATING;
}

/**
 * Singleton instance
 */
let channelManagerInstance: ChannelManager | null = null;

export function getChannelManager(): ChannelManager {
  if (!channelManagerInstance) {
    channelManagerInstance = new ChannelManager();
  }
  return channelManagerInstance;
}

/**
 * Convenience function to find best channel for payment
 */
export function findBestChannelForPayment(
  amount: BigNumber,
  channels: Channel[]
): Channel | null {
  const operationalChannels = channels.filter((ch) => {
    const isOperational = ch.status === ChannelStatus.OPEN || ch.status === ChannelStatus.UPDATING;
    const hasBalance = new BigNumber(ch.userBalance).isGreaterThanOrEqualTo(amount);
    return isOperational && hasBalance;
  });

  if (operationalChannels.length === 0) {
    return null;
  }

  // Sort by user balance (ascending) to use channel with lowest sufficient balance
  operationalChannels.sort((a, b) => {
    const balanceA = new BigNumber(a.userBalance);
    const balanceB = new BigNumber(b.userBalance);
    return balanceA.minus(balanceB).toNumber();
  });

  return operationalChannels[0];
}
