/**
 * Payment Type Definitions
 *
 * Common types used across the payment-related components.
 */

export type PaymentType = 'offchain_channel' | 'offchain_session' | 'onchain' | 'cross_chain' | 'dex_swap';

export type PaymentStatus = 'pending' | 'confirmed' | 'failed' | 'cancelled' | 'refunded';

export interface Payment {
  id: string;
  from: string;
  to?: string;
  amount: string;
  currency: string;
  type: PaymentType;
  status: PaymentStatus;
  createdAt: number;
  confirmedAt?: number;
  signature?: string;
  channelId?: string;
  reference?: string;
  memo?: string;
  error?: string;
}

export interface PaymentParams {
  merchantAddress: string;
  amount: string;
  currency: string;
  reference?: string;
  memo?: string;
  aggregatorAddress?: string;
  channelId?: string;
}

export interface PaymentResult {
  success: boolean;
  payment?: Payment;
  signature?: string;
  error?: string;
}

export default Payment;
