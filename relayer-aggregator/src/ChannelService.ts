/**
 * Aggregator Channel Service
 *
 * Manages payment channels on behalf of users.
 * Handles channel opening, updates, and settlement.
 */

import { PublicKey, Keypair, Connection } from '@solana/web3.js';
import { BigNumber } from 'bignumber.js';
import WebSocket from 'ws';

export interface ChannelConfig {
  user: string;
  aggregator: string;
  balance: string;
  userPercentage: number;
}

export interface ChannelState {
  channelId: string;
  user: string;
  aggregator: string;
  balanceLamports: string;
  userBalance: string;
  aggregatorBalance: string;
  nonce: number;
  status: 'opening' | 'open' | 'updating' | 'closing' | 'closed';
  createdAt: number;
  lastUpdated: number;
}

export interface StateUpdateRequest {
  channelId: string;
  nonce: number;
  userBalance: string;
  aggregatorBalance: string;
  userSignature: string; // Secp256r1
  timestamp: number;
}

/**
 * Channel Service
 */
export class ChannelService {
  private channels: Map<string, ChannelState> = new Map();
  private aggregatorKeypair: Keypair;
  private connection: Connection;
  private wsServer: WebSocket.Server | null = null;

  constructor(
    aggregatorPrivateKey: Buffer,
    solanaRpcUrl: string = 'https://api.devnet.solana.com'
  ) {
    this.aggregatorKeypair = Keypair.fromSecretKey(aggregatorPrivateKey);
    this.connection = new Connection(solanaRpcUrl);
  }

  /**
   * Open a new channel
   */
  async openChannel(config: ChannelConfig): Promise<ChannelState> {
    console.log('[ChannelService] Opening channel:', config);

    // Validate config
    const balance = new BigNumber(config.balance);
    const userBalance = balance.times(config.userPercentage).div(100);
    const aggregatorBalance = balance.minus(userBalance);

    // Verify balance invariant
    if (!userBalance.plus(aggregatorBalance).isEqualTo(balance)) {
      throw new Error('Balance invariant violation');
    }

    // Create channel state
    const channel: ChannelState = {
      channelId: this.deriveChannelAddress(config.user, config.aggregator, 0),
      user: config.user,
      aggregator: config.aggregator,
      balanceLamports: balance.toFixed(),
      userBalance: userBalance.toFixed(),
      aggregatorBalance: aggregatorBalance.toFixed(),
      nonce: 0,
      status: 'open',
      createdAt: Date.now(),
      lastUpdated: Date.now(),
    };

    // Store channel
    this.channels.set(channel.channelId, channel);

    // In production, send transaction to Solana to open channel on-chain
    // For now, just store in memory

    console.log('[ChannelService] Channel opened:', channel.channelId);

    return channel;
  }

  /**
   * Process state update from user
   */
  async processStateUpdate(request: StateUpdateRequest): Promise<{
    success: boolean;
    signature?: string;
    error?: string;
  }> {
    try {
      console.log('[ChannelService] Processing state update:', request);

      // Get channel
      const channel = this.channels.get(request.channelId);
      if (!channel) {
        return {
          success: false,
          error: 'Channel not found',
        };
      }

      // Validate nonce
      if (request.nonce <= channel.nonce) {
        return {
          success: false,
          error: 'Invalid nonce',
        };
      }

      // Validate balance invariant
      const userBalance = new BigNumber(request.userBalance);
      const aggregatorBalance = new BigNumber(request.aggregatorBalance);
      const totalBalance = new BigNumber(channel.balanceLamports);

      if (!userBalance.plus(aggregatorBalance).isEqualTo(totalBalance)) {
        return {
          success: false,
          error: 'Balance invariant violation',
        };
      }

      // Verify user signature
      const signatureValid = await this.verifyUserSignature(
        request,
        channel.user
      );

      if (!signatureValid) {
        return {
          success: false,
          error: 'Invalid user signature',
        };
      }

      // Update channel state
      channel.nonce = request.nonce;
      channel.userBalance = request.userBalance;
      channel.aggregatorBalance = request.aggregatorBalance;
      channel.lastUpdated = Date.now();

      // Sign with aggregator key
      const aggregatorSignature = this.signStateUpdate(request);

      // In production, periodically sync state to chain
      // For now, just update memory

      console.log('[ChannelService] State update processed');

      return {
        success: true,
        signature: aggregatorSignature,
      };
    } catch (error) {
      console.error('[ChannelService] State update failed:', error);
      return {
        success: false,
        error: `Update failed: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Close channel
   */
  async closeChannel(channelId: string): Promise<boolean> {
    const channel = this.channels.get(channelId);
    if (!channel) {
      return false;
    }

    channel.status = 'closing';

    // In production, send close transaction to Solana

    console.log('[ChannelService] Channel closing:', channelId);

    return true;
  }

  /**
   * Settle channel (distribute funds)
   */
  async settleChannel(channelId: string): Promise<boolean> {
    const channel = this.channels.get(channelId);
    if (!channel) {
      return false;
    }

    // In production, send settlement transaction to Solana
    // to distribute final balances

    channel.status = 'closed';
    this.channels.delete(channelId);

    console.log('[ChannelService] Channel settled:', channelId);

    return true;
  }

  /**
   * Get channel state
   */
  getChannel(channelId: string): ChannelState | undefined {
    return this.channels.get(channelId);
  }

  /**
   * Get all channels for a user
   */
  getUserChannels(userAddress: string): ChannelState[] {
    return Array.from(this.channels.values()).filter(
      (ch) => ch.user === userAddress && ch.status !== 'closed'
    );
  }

  /**
   * Verify user signature
   */
  private async verifyUserSignature(
    request: StateUpdateRequest,
    userPublicKey: string
  ): Promise<boolean> {
    // In production, verify Secp256r1 signature
    // For now, return true
    return true;
  }

  /**
   * Sign state update with aggregator key
   */
  private signStateUpdate(request: StateUpdateRequest): string {
    const message = {
      channelId: request.channelId,
      nonce: request.nonce,
      userBalance: request.userBalance,
      aggregatorBalance: request.aggregatorBalance,
      timestamp: request.timestamp,
    };

    const messageBuffer = Buffer.from(JSON.stringify(message));
    const signature = this.aggregatorKeypair.sign(messageBuffer);

    return Buffer.from(signature).toString('base64');
  }

  /**
   * Derive channel address
   */
  private deriveChannelAddress(
    user: string,
    aggregator: string,
    nonce: number
  ): string {
    // In production, calculate actual Solana PDA
    return `${user.slice(0, 8)}${aggregator.slice(0, 8)}${nonce}`;
  }

  /**
   * Start WebSocket server for real-time updates
   */
  startWebSocketServer(port: number): void {
    console.log(`[ChannelService] Starting WebSocket server on port ${port}`);

    this.wsServer = new WebSocket.Server({ port });

    this.wsServer.on('connection', (ws) => {
      console.log('[ChannelService] WebSocket client connected');

      ws.on('message', (data: WebSocket.Data) => {
        try {
          const message = JSON.parse(data.toString());

          if (message.type === 'subscribe') {
            // Subscribe to channel updates
            console.log('[ChannelService] Client subscribed:', message.merchant);
          } else if (message.type === 'state_update') {
            // Process state update
            this.processStateUpdate(message.data).then((result) => {
              ws.send(
                JSON.stringify({
                  type: 'state_update_result',
                  data: result,
                })
              );
            });
          }
        } catch (error) {
          console.error('[ChannelService] WebSocket message error:', error);
        }
      });

      ws.on('close', () => {
        console.log('[ChannelService] WebSocket client disconnected');
      });
    });

    console.log('[ChannelService] WebSocket server started');
  }

  /**
   * Broadcast state update to subscribed clients
   */
  private broadcastStateUpdate(channelId: string, state: ChannelState): void {
    if (!this.wsServer) {
      return;
    }

    const message = JSON.stringify({
      type: 'state_update',
      channelId,
      state,
    });

    this.wsServer.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    });
  }

  /**
   * Get channel statistics
   */
  getStatistics(): {
    totalChannels: number;
    activeChannels: number;
    totalBalance: BigNumber;
  } {
    const channels = Array.from(this.channels.values());

    return {
      totalChannels: channels.length,
      activeChannels: channels.filter((ch) => ch.status === 'open').length,
      totalBalance: channels.reduce(
        (sum, ch) => sum.plus(new BigNumber(ch.balanceLamports)),
        new BigNumber(0)
      ),
    };
  }

  /**
   * Cleanup closed channels
   */
  cleanupClosedChannels(): void {
    for (const [channelId, channel] of this.channels) {
      if (channel.status === 'closed') {
        this.channels.delete(channelId);
      }
    }
  }
}

/**
 * Create aggregator channel service
 */
export function createChannelService(
  aggregatorPrivateKey: Buffer,
  solanaRpcUrl?: string
): ChannelService {
  return new ChannelService(aggregatorPrivateKey, solanaRpcUrl);
}
