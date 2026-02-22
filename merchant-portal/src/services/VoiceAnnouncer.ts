/**
 * Voice Announcement Service
 *
 * Provides audio feedback for payment notifications.
 * SPEC: Real-time voice toggle - one-click enable/disable audio broadcast
 */

'use client';

// Voice announcement hook for merchant portal
export interface VoiceConfig {
  enabled: boolean;
  volume: number; // 0.0 - 1.0
  language: 'zh-CN' | 'en-US';
}

const DEFAULT_CONFIG: VoiceConfig = {
  enabled: true,
  volume: 1.0,
  language: 'zh-CN',
};

// Speech synthesis wrapper
class VoiceAnnouncer {
  private config: VoiceConfig = DEFAULT_CONFIG;
  private synth: SpeechSynthesis | null = null;

  constructor() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.synth = window.speechSynthesis;
    }
  }

  setConfig(config: Partial<VoiceConfig>) {
    this.config = { ...this.config, ...config };
  }

  getConfig(): VoiceConfig {
    return { ...this.config };
  }

  /**
   * Announce payment received
   * @param amount - Payment amount
   * @param currency - Currency code
   */
  announcePayment(amount: string, currency: string = 'USDC'): void {
    if (!this.config.enabled || !this.synth) return;

    const amountNum = parseFloat(amount);
    let message: string;

    if (this.config.language === 'zh-CN') {
      message = `收款到账 ${amountNum.toFixed(2)} ${currency}`;
    } else {
      message = `Payment received: ${amountNum.toFixed(2)} ${currency}`;
    }

    this.speak(message);
  }

  /**
   * Announce payment status
   * @param status - Payment status
   */
  announceStatus(status: 'confirmed' | 'pending' | 'failed'): void {
    if (!this.config.enabled || !this.synth) return;

    const messages: Record<string, Record<string, string>> = {
      'zh-CN': {
        confirmed: '支付确认',
        pending: '等待确认',
        failed: '支付失败',
      },
      'en-US': {
        confirmed: 'Payment confirmed',
        pending: 'Awaiting confirmation',
        failed: 'Payment failed',
      },
    };

    const message = messages[this.config.language][status];
    this.speak(message);
  }

  /**
   * Announce offline payment
   */
  announceOfflinePayment(amount: string): void {
    if (!this.config.enabled || !this.synth) return;

    const amountNum = parseFloat(amount);
    let message: string;

    if (this.config.language === 'zh-CN') {
      message = `离线收款 ${amountNum.toFixed(2)} USDC，待同步`;
    } else {
      message = `Offline payment ${amountNum.toFixed(2)} USDC, pending sync`;
    }

    this.speak(message);
  }

  /**
   * Custom announcement
   * @param message - Custom message to speak
   */
  announce(message: string): void {
    if (!this.config.enabled || !this.synth) return;
    this.speak(message);
  }

  private speak(message: string): void {
    if (!this.synth) return;

    // Cancel any ongoing speech
    this.synth.cancel();

    const utterance = new SpeechSynthesisUtterance(message);
    utterance.lang = this.config.language;
    utterance.volume = this.config.volume;
    utterance.rate = 1.0;
    utterance.pitch = 1.0;

    this.synth.speak(utterance);
  }

  /**
   * Stop all announcements
   */
  stop(): void {
    if (this.synth) {
      this.synth.cancel();
    }
  }

  /**
   * Check if speech synthesis is supported
   */
  isSupported(): boolean {
    return this.synth !== null;
  }
}

// Singleton instance
let voiceAnnouncerInstance: VoiceAnnouncer | null = null;

export function getVoiceAnnouncer(): VoiceAnnouncer {
  if (!voiceAnnouncerInstance) {
    voiceAnnouncerInstance = new VoiceAnnouncer();
  }
  return voiceAnnouncerInstance;
}

// React hook for voice announcer
export function useVoiceAnnouncer() {
  const announcer = getVoiceAnnouncer();
  
  return {
    announcePayment: announcer.announcePayment.bind(announcer),
    announceStatus: announcer.announceStatus.bind(announcer),
    announceOfflinePayment: announcer.announceOfflinePayment.bind(announcer),
    announce: announcer.announce.bind(announcer),
    setConfig: announcer.setConfig.bind(announcer),
    getConfig: announcer.getConfig.bind(announcer),
    stop: announcer.stop.bind(announcer),
    isSupported: announcer.isSupported.bind(announcer),
  };
}

export default VoiceAnnouncer;
