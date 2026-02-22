/**
 * MWA Main UI Component
 *
 * Main component that manages MWA authorization and signing flows.
 * Integrates with React Navigation and handles all MWA UI interactions.
 */

import React, { useState, useEffect } from 'react';
import { View } from 'react-native';

// Components
import MWAAuthorizationScreen from '../screens/MWAAuthorizationScreen';
import MWASigningScreen from '../screens/MWASigningScreen';

// Services
import { getMWAUIService } from '../services/mwa/MWAUIService';

// Types
interface AuthorizationRequest {
  sessionId: string;
  appName: string;
  appIcon?: string;
  cluster: string;
  origin?: string;
  context: any;
  association: any;
}

interface SigningRequest {
  transactions: any[];
  appName: string;
  context: any;
  association: any;
}

interface MWAUIManagerProps {
  children: React.ReactNode;
}

export default function MWAUIManager({ children }: MWAUIManagerProps) {
  const [authRequest, setAuthRequest] = useState<AuthorizationRequest | null>(null);
  const [signRequest, setSignRequest] = useState<SigningRequest | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [signLoading, setSignLoading] = useState(false);

  const mwaService = getMWAUIService();

  useEffect(() => {
    // Initialize MWA service
    const initializeMWA = async () => {
      try {
        await mwaService.initialize();
        console.log('[MWA UI] Manager initialized');
      } catch (error) {
        console.error('[MWA UI] Failed to initialize:', error);
      }
    };

    initializeMWA();

    // Set up event listeners
    const handleAuthRequested = (request: AuthorizationRequest) => {
      console.log('[MWA UI] Showing authorization screen for:', request.appName);
      setAuthRequest(request);
    };

    const handleSigningRequested = (request: SigningRequest) => {
      console.log('[MWA UI] Showing signing screen for:', request.appName);
      setSignRequest(request);
    };

    const handleAuthCompleted = (result: any) => {
      console.log('[MWA UI] Authorization completed, hiding screen');
      setAuthLoading(false);
      setAuthRequest(null);
    };

    const handleSigningCompleted = (signatures: any[]) => {
      console.log('[MWA UI] Signing completed, hiding screen');
      setSignLoading(false);
      setSignRequest(null);
    };

    const handleError = (error: Error) => {
      console.error('[MWA UI] Error occurred:', error);
      setAuthLoading(false);
      setSignLoading(false);
      setAuthRequest(null);
      setSignRequest(null);
    };

    // Subscribe to events
    mwaService.on('authorizationRequested', handleAuthRequested);
    mwaService.on('signingRequested', handleSigningRequested);
    mwaService.on('authorizationCompleted', handleAuthCompleted);
    mwaService.on('signingCompleted', handleSigningCompleted);
    mwaService.on('authorizationFailed', handleError);
    mwaService.on('signingFailed', handleError);
    mwaService.on('serverError', handleError);

    // Cleanup
    return () => {
      mwaService.off('authorizationRequested', handleAuthRequested);
      mwaService.off('signingRequested', handleSigningRequested);
      mwaService.off('authorizationCompleted', handleAuthCompleted);
      mwaService.off('signingCompleted', handleSigningCompleted);
      mwaService.off('authorizationFailed', handleError);
      mwaService.off('signingFailed', handleError);
      mwaService.off('serverError', handleError);
      
      // Shutdown service
      mwaService.shutdown().catch(console.error);
    };
  }, []);

  const handleAuthApprove = async (authorization: { 
    publicKey: string; 
    accountLabel: string;
    credentialId?: string;
  }) => {
    if (!authRequest) return;

    setAuthLoading(true);
    try {
      await mwaService.approveAuthorization(authRequest, authorization);
    } catch (error) {
      console.error('[MWA UI] Authorization approval failed:', error);
      setAuthLoading(false);
    }
  };

  const handleAuthReject = async () => {
    if (!authRequest) return;

    try {
      await mwaService.rejectAuthorization(authRequest);
    } catch (error) {
      console.error('[MWA UI] Authorization rejection failed:', error);
    }
    setAuthRequest(null);
  };

  const handleSignApprove = async (signatures: Uint8Array[]) => {
    if (!signRequest) return;

    setSignLoading(true);
    try {
      await mwaService.approveSigning(signRequest, signatures);
    } catch (error) {
      console.error('[MWA UI] Signing approval failed:', error);
      setSignLoading(false);
    }
  };

  const handleSignReject = async () => {
    if (!signRequest) return;

    try {
      await mwaService.rejectSigning(signRequest);
    } catch (error) {
      console.error('[MWA UI] Signing rejection failed:', error);
    }
    setSignRequest(null);
  };

  return (
    <View style={{ flex: 1 }}>
      {/* Main app content */}
      {children}

      {/* MWA Authorization Screen */}
      <MWAAuthorizationScreen
        visible={!!authRequest}
        request={authRequest}
        onApprove={handleAuthApprove}
        onReject={handleAuthReject}
        loading={authLoading}
      />

      {/* MWA Signing Screen */}
      <MWASigningScreen
        visible={!!signRequest}
        transactions={signRequest?.transactions || []}
        appName={signRequest?.appName || 'External App'}
        onApprove={handleSignApprove}
        onReject={handleSignReject}
        loading={signLoading}
      />
    </View>
  );
}

// Hook for easy integration
export function useMWAUI() {
  const mwaService = getMWAUIService();
  
  return {
    isInitialized: mwaService.isRunning(),
    status: mwaService.getServerStatus(),
  };
}