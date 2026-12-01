import React, { useContext, useState, useEffect, useRef } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { Platform, Pressable, Text, StyleSheet, View } from 'react-native';
import { AuthProvider } from './src/context/AuthContext';
import { LanguageProvider } from './src/context/LanguageContext';
import { AlertProvider } from './src/context/AlertContext';
import { AlertContext } from './src/context/AlertContext';
import { AuthContext } from './src/context/AuthContext';
import RootNavigator from './src/navigation/RootNavigator';
import GuardianAlertBanner from './src/components/GuardianAlertBanner';
import { navigationRef } from './src/navigation/navigationRef';
import { usePushNotifications, startWebSiren, stopWebSiren } from './src/hooks/usePushNotifications';

function PushNotificationManager({ children }) {
  usePushNotifications();
  return <>{children}</>;
}

/**
 * Admin-only siren manager.
 * - Completely independent from GuardianAlertBanner's alarm.
 * - Admin can Mute / Unmute their own siren.
 * - Muting admin siren does NOT touch guardian's siren at all.
 * - Button disappears automatically when all alerts are acknowledged.
 * - Guardian's siren only stops when guardian presses Acknowledge.
 */
function AdminSirenButton() {
  const { token, role } = useContext(AuthContext);
  const { alerts } = useContext(AlertContext);

  const [isMuted, setIsMuted] = useState(false);
  const lastAlertTypeRef = useRef('distress');
  const seenAdminAlertIdsRef = useRef(new Set());

  // Track unacknowledged alerts
  const unackedAlerts = alerts.filter(a => !a.acknowledgedAt);
  const hasActiveAlert = unackedAlerts.length > 0;
  const latestUnack = unackedAlerts[0] || null;
  const latestUnackId = latestUnack?._id || null;

  // Trigger siren whenever a new unacknowledged alert arrives for admin on web,
  // and cleanly stop siren if all alerts are acknowledged or admin logs out.
  useEffect(() => {
    if (Platform.OS !== 'web' || !token || role !== 'admin') {
      stopWebSiren();
      setIsMuted(false);
      seenAdminAlertIdsRef.current.clear();
      return;
    }

    if (!hasActiveAlert) {
      stopWebSiren();
      setIsMuted(false);
      return;
    }

    if (latestUnackId && !seenAdminAlertIdsRef.current.has(latestUnackId)) {
      unackedAlerts.forEach(a => {
        if (a._id) seenAdminAlertIdsRef.current.add(a._id);
      });
      lastAlertTypeRef.current = latestUnack?.alertType || 'distress';
      setIsMuted(false);
      startWebSiren(lastAlertTypeRef.current);
    }
  }, [hasActiveAlert, latestUnackId, token, role]);

  useEffect(() => {
    return () => {
      stopWebSiren();
    };
  }, []);

  // Only show for admin on web when there is an active unacknowledged alert
  if (Platform.OS !== 'web' || !token || role !== 'admin' || !hasActiveAlert) return null;

  const handleToggle = () => {
    const activeType = latestUnack?.alertType || lastAlertTypeRef.current || 'distress';
    lastAlertTypeRef.current = activeType;
    if (isMuted) {
      // Unmute: restart admin siren (does NOT affect guardian's alarm)
      startWebSiren(activeType);
      setIsMuted(false);
    } else {
      // Mute: stop only admin siren (does NOT affect guardian's alarm)
      stopWebSiren();
      setIsMuted(true);
    }
  };

  return (
    <View style={styles.muteWrapper} pointerEvents="box-none">
      <Pressable
        style={({ pressed }) => [
          styles.muteBtn,
          isMuted && styles.muteBtnUnmute,
          pressed && { opacity: 0.8 },
        ]}
        onPress={handleToggle}
        accessibilityRole="button"
      >
        <Text style={[styles.muteBtnText, isMuted && styles.muteBtnTextUnmute]}>
          {isMuted ? '🔊  Unmute Siren' : '🔇  Mute Siren'}
        </Text>
      </Pressable>
    </View>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <AlertProvider>
          <PushNotificationManager>
            <React.Fragment>
              <NavigationContainer ref={navigationRef}>
                <RootNavigator />
              </NavigationContainer>

              {/* Guardian alert banner + its own independent alarm (untouched) */}
              <GuardianAlertBanner />

              {/* Admin-only siren toggle — completely separate from guardian alarm */}
              <AdminSirenButton />
            </React.Fragment>
          </PushNotificationManager>
        </AlertProvider>
      </AuthProvider>
    </LanguageProvider>
  );
}

const styles = StyleSheet.create({
  muteWrapper: {
    position: 'absolute',
    bottom: 76,
    right: 20,
    zIndex: 2000,
    elevation: 2000,
  },
  muteBtn: {
    backgroundColor: '#1a1a2e',
    borderColor: '#ef4444',
    borderWidth: 1.5,
    borderRadius: 30,
    paddingHorizontal: 18,
    paddingVertical: 11,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 4px 16px rgba(239,68,68,0.35)', cursor: 'pointer' }
      : {
          shadowColor: '#ef4444',
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.35,
          shadowRadius: 8,
        }),
  },
  muteBtnUnmute: {
    backgroundColor: '#0f2e1a',
    borderColor: '#22c55e',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 4px 16px rgba(34,197,94,0.3)' }
      : {
          shadowColor: '#22c55e',
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.3,
          shadowRadius: 8,
        }),
  },
  muteBtnText: {
    color: '#ef4444',
    fontWeight: '800',
    fontSize: 14,
    letterSpacing: 0.3,
  },
  muteBtnTextUnmute: {
    color: '#22c55e',
  },
});
