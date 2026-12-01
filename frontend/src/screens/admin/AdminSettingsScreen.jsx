import React, { useContext, useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, Platform } from 'react-native';
import TopHeader from '../../components/TopHeader';
import { AuthContext } from '../../context/AuthContext';
import { getApiUrl, testPushNotification } from '../../services/api';
import { scheduleLocalAlertNotification, isRunningInExpoGo } from '../../hooks/usePushNotifications';
import { COLORS, GLOBAL_STYLES } from '../../theme';

export default function AdminSettingsScreen() {
  const { user, logout } = useContext(AuthContext);
  const [serverUrl, setServerUrl] = useState('');
  const [testingNotification, setTestingNotification] = useState(false);

  useEffect(() => {
    getApiUrl().then(setServerUrl);
  }, []);

  const handleTestNotification = async () => {
    try {
      setTestingNotification(true);
      if (Platform.OS !== 'web') {
        await scheduleLocalAlertNotification({
          childId: { name: 'Admin Test Probe' },
          alertType: 'distress',
          location: { address: 'SafeNest Admin Verification' },
        });
      }

      if (!isRunningInExpoGo()) {
        await testPushNotification();
      }

      Alert.alert(
        'Alert Triggered',
        isRunningInExpoGo()
          ? 'Emergency test notification was sent! Check your notification drawer. (Note: Remote cloud push delivery is simulated locally in Expo Go).'
          : 'Emergency test notification was dispatched to your phone!'
      );
    } catch (error) {
      Alert.alert('Test Notification', error.response?.data?.error || error.message || 'Notification test finished.');
    } finally {
      setTestingNotification(false);
    }
  };

  const getInitials = (name) => {
    if (!name) return 'A';
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  };

  return (
    <View style={styles.screen}>
      <TopHeader title="ADMIN SETTINGS" subtitle="Operations Control Panel" />

      <View style={styles.container}>
        <View style={styles.profileRow}>
          <View style={styles.avatarBox}>
            <Text style={styles.avatarText}>{getInitials(user?.name || 'Admin')}</Text>
          </View>
          <View style={styles.profileTextContainer}>
            <Text style={styles.userName}>{(user?.name || 'System Administrator').toUpperCase()}</Text>
            <Text style={styles.userEmail}>{user?.email || 'admin@project.com'}</Text>
            <Text style={styles.roleBadge}>ROLE: ADMIN</Text>
          </View>
        </View>

        {/* Server Endpoint Card */}
        <View style={styles.serverCard}>
          <Text style={styles.serverCardTitle}>ACTIVE BACKEND ENDPOINT</Text>
          <Text style={styles.serverCardValue}>{serverUrl || 'Default local host'}</Text>
        </View>

        {/* Test Notification Button */}
        <TouchableOpacity 
          style={styles.testBtn} 
          onPress={handleTestNotification}
          disabled={testingNotification}
        >
          {testingNotification ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <Text style={styles.testBtnText}>🔔 TEST MOBILE NOTIFICATION</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity style={[GLOBAL_STYLES.buttonOutlined, styles.signOutBtn]} onPress={logout}>
          <Text style={GLOBAL_STYLES.buttonOutlinedText}>SIGN OUT</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  container: { padding: 16 },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 8,
    padding: 14,
    marginBottom: 20,
  },
  avatarBox: {
    width: 36,
    height: 36,
    borderRadius: 6,
    backgroundColor: COLORS.distressBg,
    borderColor: COLORS.distress,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  avatarText: {
    color: COLORS.distress,
    fontSize: 12,
    fontWeight: '700',
  },
  profileTextContainer: {
    flex: 1,
  },
  userName: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  userEmail: {
    fontFamily: COLORS.fontMono,
    fontSize: 8,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  roleBadge: {
    fontFamily: COLORS.fontMono,
    marginTop: 6,
    color: COLORS.distress,
    fontWeight: '700',
    fontSize: 8,
  },
  signOutBtn: {
    marginTop: 12,
  },
  serverCard: {
    backgroundColor: COLORS.card,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
  },
  serverCardTitle: {
    fontSize: 9,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  serverCardValue: {
    fontSize: 11,
    fontFamily: COLORS.fontMono,
    color: COLORS.textPrimary,
  },
  testBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  testBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
});
