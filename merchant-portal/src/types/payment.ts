/**
 * Payment types for merchant portal
 */

export interface Payment {
  id: string;
  from: string;
  to?: string;
  amount: string;
  currency: string;
  type: 'onchain' | 'offchain_channel' | 'offchain_session';
  status: 'pending' | 'confirmed' | 'failed' | 'settled';
  reference?: string;
  memo?: string;
  confirmedAt?: number;
  createdAt: number;
}

export interface PaymentRequest {
  // SPEC: 金额必须使用 string 存储 BigNumber，严禁使用 number
  amount: string;
  currency: string;
  reference: string;
  memo?: string;
}

export interface ChannelStatus {
  address: string;
  balance: string;
  status: 'opening' | 'open' | 'updating' | 'closing' | 'closed' | 'challenge';
  nonce: number;
  createdAt: number;
  lastUpdated: number;
}
