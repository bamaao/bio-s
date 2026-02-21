/**
 * Settings Screen - User Settings and Preferences
 */

import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface SettingsScreenProps {
  navigation: any;
}

export default function SettingsScreen({ navigation }: SettingsScreenProps) {
  const insets = useSafeAreaInsets();

  const [biometricEnabled, setBiometricEnabled] = useState(true);
  const [autoSettle, setAutoSettle] = useState(true);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);

  const settingsItems = [
    {
      section: '账户',
      items: [
        { title: '钱包地址', value: 'Gh9Z...9rR', icon: '🔑' },
        { title: 'Passkey 凭证', value: '已设置', icon: '👆' },
      ],
    },
    {
      section: '支付设置',
      items: [
        {
          title: '生物识别支付',
          icon: '🔐',
          type: 'switch',
          value: biometricEnabled,
          onValueChange: setBiometricEnabled,
        },
        {
          title: '自动清算通道',
          icon: '⚙️',
          type: 'switch',
          value: autoSettle,
          onValueChange: setAutoSettle,
        },
      ],
    },
    {
      section: '通知',
      items: [
        {
          title: '支付通知',
          icon: '🔔',
          type: 'switch',
          value: notificationsEnabled,
          onValueChange: setNotificationsEnabled,
        },
        {
          title: '通道余额提醒',
          icon: '💰',
          type: 'switch',
          value: true,
          onValueChange: () => {},
        },
      ],
    },
    {
      section: '安全',
      items: [
        { title: '查看私钥', icon: '🔒', type: 'action', action: () => {} },
        { title: '导出钱包', icon: '📤', type: 'action', action: () => {} },
        { title: '清除数据', icon: '🗑️', type: 'destructive', action: () => {} },
      ],
    },
    {
      section: '关于',
      items: [
        { title: '版本', value: '0.1.0', icon: 'ℹ️' },
        { title: '帮助中心', icon: '❓', type: 'action' },
        { title: '反馈', icon: '💬', type: 'action' },
      ],
    },
  ];

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>设置</Text>
      </View>

      <ScrollView style={styles.scrollView}>
        {settingsItems.map((section, sectionIndex) => (
          <View key={sectionIndex} style={styles.section}>
            <Text style={styles.sectionTitle}>{section.section}</Text>
            <View style={styles.sectionContent}>
              {section.items.map((item, itemIndex) => (
                <SettingItem
                  key={itemIndex}
                  item={item}
                  isLast={itemIndex === section.items.length - 1}
                />
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function SettingItem({ item, isLast }: { item: any; isLast: boolean }) {
  const handlePress = () => {
    if (item.type === 'action' || item.type === 'destructive') {
      if (item.action) {
        item.action();
      }
    }
  };

  if (item.type === 'switch') {
    return (
      <View style={[styles.item, !isLast && styles.itemBorder]}>
        <View style={styles.itemLeft}>
          <Text style={styles.itemIcon}>{item.icon}</Text>
          <Text style={styles.itemTitle}>{item.title}</Text>
        </View>
        <Switch
          value={item.value}
          onValueChange={item.onValueChange}
          trackColor={{ false: '#334155', true: '#00D9FF' }}
          thumbColor="#FFFFFF"
        />
      </View>
    );
  }

  return (
    <TouchableOpacity
      style={[styles.item, !isLast && styles.itemBorder]}
      onPress={handlePress}
    >
      <View style={styles.itemLeft}>
        <Text style={styles.itemIcon}>{item.icon}</Text>
        <Text style={styles.itemTitle}>{item.title}</Text>
      </View>
      <View style={styles.itemRight}>
        {item.value && (
          <Text style={styles.itemValue}>{item.value}</Text>
        )}
        <Text style={styles.itemArrow}>›</Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0A0E27',
  },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  scrollView: {
    flex: 1,
  },
  section: {
    marginTop: 24,
    paddingHorizontal: 20,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#94A3B8',
    marginBottom: 8,
    marginLeft: 4,
  },
  sectionContent: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    overflow: 'hidden',
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  itemBorder: {
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  itemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  itemIcon: {
    fontSize: 20,
    marginRight: 12,
  },
  itemTitle: {
    fontSize: 15,
    color: '#FFFFFF',
  },
  itemRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  itemValue: {
    fontSize: 14,
    color: '#94A3B8',
    marginRight: 8,
  },
  itemArrow: {
    fontSize: 20,
    color: '#64748B',
  },
});
