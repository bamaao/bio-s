'use client';

/**
 * Voice Toggle Component
 *
 * One-click toggle for voice announcements.
 * SPEC: Real-time voice toggle - one-click enable/disable audio broadcast
 */

import { useState, useEffect } from 'react';
import { useVoiceAnnouncer } from '@/services/VoiceAnnouncer';

export default function VoiceToggle() {
  const voiceAnnouncer = useVoiceAnnouncer();
  const [enabled, setEnabled] = useState(true);
  const [isSupported, setIsSupported] = useState(false);

  useEffect(() => {
    setIsSupported(voiceAnnouncer.isSupported());
    const config = voiceAnnouncer.getConfig();
    setEnabled(config.enabled);
  }, []);

  const handleToggle = () => {
    const newEnabled = !enabled;
    setEnabled(newEnabled);
    voiceAnnouncer.setConfig({ enabled: newEnabled });

    // Test announcement
    if (newEnabled) {
      voiceAnnouncer.announce('语音播报已开启');
    }
  };

  if (!isSupported) {
    return (
      <div className="flex items-center space-x-2 text-slate-500 text-sm">
        <span>🔇</span>
        <span>设备不支持语音播报</span>
      </div>
    );
  }

  return (
    <button
      onClick={handleToggle}
      className={`flex items-center space-x-2 px-4 py-2 rounded-lg transition-colors ${
        enabled
          ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30'
          : 'bg-slate-700 text-slate-400 hover:bg-slate-600'
      }`}
    >
      <span className="text-xl">{enabled ? '🔊' : '🔇'}</span>
      <span className="font-medium">{enabled ? '语音开启' : '语音关闭'}</span>
    </button>
  );
}
