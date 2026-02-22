/**
 * App Navigator - Main Navigation Structure
 *
 * Implements bottom tab navigation for Bio-S wallet.
 */

import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Screens
import HomeScreen from '../screens/HomeScreen';
import ScanScreen from '../screens/ScanScreen';
import ChannelsScreen from '../screens/ChannelsScreen';
import SettingsScreen from '../screens/SettingsScreen';
import PaymentConfirmationScreen from '../screens/PaymentConfirmationScreen';
import ChannelDetailScreen from '../screens/ChannelDetailScreen';

// Components
import MWAUIManager from '../components/MWAUIManager';

// Types
type RootStackParamList = {
  Main: undefined;
  PaymentConfirmation: {
    recipient: string;
    amount: string;
    currency: string;
    reference?: string;
  };
  ChannelDetail: {
    channelId: string;
  };
};

type MainTabParamList = {
  Home: undefined;
  Scan: undefined;
  Channels: undefined;
  Settings: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

/**
 * Tab Bar Icon Component
 */
function TabBarIcon({ focused, name }: { focused: boolean; name: string }) {
  const icons: Record<string, string> = {
    Home: focused ? '🏠' : '🏠',
    Scan: focused ? '📷' : '📷',
    Channels: focused ? '💰' : '💰',
    Settings: focused ? '⚙️' : '⚙️',
  };

  return (
    <Text style={styles.tabIcon}>{icons[name] || '•'}</Text>
  );
}

/**
 * Tab Bar Label Component
 */
function TabBarLabel({ focused, name }: { focused: boolean; name: string }) {
  const labels: Record<string, string> = {
    Home: '钱包',
    Scan: '扫码',
    Channels: '通道',
    Settings: '设置',
  };

  return (
    <Text style={[styles.tabLabel, focused && styles.tabLabelFocused]}>
      {labels[name] || name}
    </Text>
  );
}

/**
 * Main Tabs Navigator
 */
function MainTabs() {
  const insets = useSafeAreaInsets();

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: '#0A0E27',
          borderTopColor: '#1E293B',
          borderTopWidth: 1,
          paddingBottom: insets.bottom,
          paddingTop: 8,
          height: 60 + insets.bottom,
        },
        tabBarActiveTintColor: '#00D9FF',
        tabBarInactiveTintColor: '#64748B',
        tabBarShowLabel: true,
        tabBarLabelPosition: 'below-icon',
      }}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{
          tabBarIcon: ({ focused }) => <TabBarIcon focused={focused} name="Home" />,
          tabBarLabel: ({ focused }) => <TabBarLabel focused={focused} name="Home" />,
        }}
      />
      <Tab.Screen
        name="Scan"
        component={ScanScreen}
        options={{
          tabBarIcon: ({ focused }) => <TabBarIcon focused={focused} name="Scan" />,
          tabBarLabel: ({ focused }) => <TabBarLabel focused={focused} name="Scan" />,
        }}
      />
      <Tab.Screen
        name="Channels"
        component={ChannelsScreen}
        options={{
          tabBarIcon: ({ focused }) => <TabBarIcon focused={focused} name="Channels" />,
          tabBarLabel: ({ focused }) => <TabBarLabel focused={focused} name="Channels" />,
        }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{
          tabBarIcon: ({ focused }) => <TabBarIcon focused={focused} name="Settings" />,
          tabBarLabel: ({ focused }) => <TabBarLabel focused={focused} name="Settings" />,
        }}
      />
    </Tab.Navigator>
  );
}

/**
 * Root Stack Navigator
 */
export default function AppNavigator() {
  return (
    <MWAUIManager>
      <NavigationContainer>
        <Stack.Navigator
          screenOptions={{
            headerStyle: {
              backgroundColor: '#0A0E27',
            },
            headerTintColor: '#FFFFFF',
            headerTitleStyle: {
              fontWeight: 'bold',
              fontSize: 18,
            },
            headerShadowVisible: false,
            contentStyle: {
              backgroundColor: '#0A0E27',
            },
          }}
        >
          <Stack.Screen
            name="Main"
            component={MainTabs}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="PaymentConfirmation"
            component={PaymentConfirmationScreen}
            options={{
              title: '确认支付',
              presentation: 'card',
            }}
          />
          <Stack.Screen
            name="ChannelDetail"
            component={ChannelDetailScreen}
            options={{
              title: '通道详情',
            }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    </MWAUIManager>
  );
}

const styles = StyleSheet.create({
  tabIcon: {
    fontSize: 24,
    marginBottom: 4,
  },
  tabLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  tabLabelFocused: {
    color: '#00D9FF',
    fontWeight: '600',
  },
});
