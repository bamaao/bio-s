'use client';

import { useState, useEffect } from 'react';
import QRCode from 'qrcode.react';
import { BigNumber } from 'bignumber.js';

interface QRGeneratorProps {
  amount?: string;
  currency?: string;
}

export default function QRGenerator({ amount = '0', currency = 'USDC' }: QRGeneratorProps) {
  const [inputAmount, setInputAmount] = useState(amount);
  const [qrData, setQrData] = useState('');
  const [reference] = useState(() => generateReference());

  useEffect(() => {
    generateQRCode();
  }, [inputAmount, currency, reference]);

  const generateQRCode = () => {
    // SPEC: 必须使用 BigNumber.js 处理金额，严禁使用 parseFloat
    const amountBN = new BigNumber(inputAmount || '0');

    // Create Solana Pay URL
    // Format: solana:<recipient>?amount=<amount>&reference=<reference>&currency=<currency>
    const recipient = process.env.NEXT_PUBLIC_MERCHANT_WALLET_ADDRESS || 'MerchantWalletAddress111111111111111111111';

    const params = new URLSearchParams({
      amount: amountBN.toFixed(),
      reference: reference,
      currency: currency,
    });

    const solanaPayUrl = `solana:${recipient}?${params.toString()}`;
    setQrData(solanaPayUrl);
  };

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputAmount(e.target.value);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-4">
      {/* Amount Input */}
      <div>
        <label className="block text-slate-400 text-sm mb-2">Amount (Optional)</label>
        <input
          type="number"
          value={inputAmount}
          onChange={handleAmountChange}
          placeholder="Enter amount"
          className="input"
          step="0.01"
          min="0"
        />
      </div>

      {/* QR Code Display */}
      {qrData && (
        <div className="flex flex-col items-center space-y-4 py-6">
          <div className="bg-white p-4 rounded-xl pulse-glow">
            <QRCode
              value={qrData}
              size={200}
              level="M"
              includeMargin={true}
              fgColor="#0A0E27"
              bgColor="#FFFFFF"
            />
          </div>

          {/* Reference Display */}
          <div className="text-center">
            <p className="text-slate-400 text-sm">Reference</p>
            <p className="text-white font-mono text-xs mt-1">{reference}</p>
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex space-x-3">
        <button onClick={generateQRCode} className="btn-primary flex-1">
          Refresh QR
        </button>
        <button onClick={handlePrint} className="btn-secondary flex-1">
          Print QR
        </button>
      </div>

      {/* Instructions */}
      <div className="text-slate-400 text-sm space-y-1 pt-4 border-t border-slate-700">
        <p>💡 Scan with Biø mobile app to pay</p>
        <p>⚡ Instant confirmation via state channels</p>
      </div>
    </div>
  );
}

/**
 * Generate unique reference for this payment
 */
function generateReference(): string {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 15);
  return `${timestamp}-${random}`;
}
