/**
 * App.tsx - Main Entry Point
 *
 * Bio-S Mobile Wallet Application
 */

import React from 'react';
import { StatusBar, SafeAreaView } from 'react-native';
import AppNavigator from './src/navigation/AppNavigator';

export default function App() {
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <StatusBar barStyle="light-content" backgroundColor="#000000" />
      <AppNavigator />
    </SafeAreaView>
  );
}
