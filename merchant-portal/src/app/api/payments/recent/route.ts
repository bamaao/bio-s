/**
 * API Route: Recent Payments
 *
 * Returns recent payments for the merchant dashboard.
 * In production, this would query your database.
 */

import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

interface Payment {
  id: string;
  from: string;
  amount: string;
  currency: string;
  type: 'onchain' | 'offchain_channel' | 'offchain_session';
  status: 'pending' | 'confirmed' | 'failed' | 'settled';
  reference?: string;
  memo?: string;
  confirmedAt?: number;
  createdAt: number;
}

export async function GET() {
  try {
    // Mock data - in production, fetch from database
    const payments: Payment[] = [
      {
        id: '1',
        from: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
        amount: '15.50',
        currency: 'USDC',
        type: 'offchain_channel',
        status: 'confirmed',
        reference: 'ref-1234567890',
        confirmedAt: Date.now() - 30000, // 30 seconds ago
        createdAt: Date.now() - 30000,
      },
      {
        id: '2',
        from: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
        amount: '42.00',
        currency: 'USDC',
        type: 'offchain_channel',
        status: 'confirmed',
        confirmedAt: Date.now() - 120000, // 2 minutes ago
        createdAt: Date.now() - 120000,
      },
      {
        id: '3',
        from: '5oGBeNfqvAhLwUoqMTBj1DtQ9nD4y2mMgFHo4c9FeSq1',
        amount: '8.75',
        currency: 'USDC',
        type: 'onchain',
        status: 'confirmed',
        confirmedAt: Date.now() - 900000, // 15 minutes ago
        createdAt: Date.now() - 900000,
      },
      {
        id: '4',
        from: 'GTHXoKxvG3dWR2jPYGFqXkEANpZhdKzvTcqRHY6XKsDg',
        amount: '125.00',
        currency: 'USDC',
        type: 'offchain_session',
        status: 'confirmed',
        confirmedAt: Date.now() - 3600000, // 1 hour ago
        createdAt: Date.now() - 3600000,
      },
    ];

    // Calculate totals
    const totalRevenue = payments.reduce((sum, p) => sum + parseFloat(p.amount), 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayPayments = payments.filter(p => p.createdAt >= today.getTime());
    const todayRevenue = todayPayments.reduce((sum, p) => sum + parseFloat(p.amount), 0);

    return NextResponse.json({
      payments,
      totalRevenue: totalRevenue.toFixed(2),
      todayRevenue: todayRevenue.toFixed(2),
      count: payments.length,
    });
  } catch (error) {
    console.error('Error fetching payments:', error);
    return NextResponse.json(
      { error: 'Failed to fetch payments' },
      { status: 500 }
    );
  }
}
