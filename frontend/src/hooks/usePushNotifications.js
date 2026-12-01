import { useState, useEffect, useRef, useContext } from 'react';
import { Platform, Vibration } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { AuthContext } from '../context/AuthContext';
import api from '../services/api';
import { navigate } from '../navigation/navigationRef';

const DEFAULT_PROJECT_ID = '545438a8-c996-4af1-94e0-19574f8ef741';

/**
 * Checks if the current runtime environment is the standard Expo Go client app.
 * In Expo SDK 53+, remote push notification tokens cannot be acquired in Expo Go.
 */
export const isRunningInExpoGo = () => {
  try {
    return (
      Constants?.appOwnership === 'expo' ||
      Constants?.executionEnvironment === ExecutionEnvironment?.StoreClient ||
      Constants?.executionEnvironment === 'storeClient' ||
      !!Constants?.manifest2?.extra?.expoGo
    );
  } catch (_) {
    return false;
  }
};

// Configures what happens when a notification is received while the app is FOREGROUNDED.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

// ─────────────────────────────────────────────
// WEB SIREN — continuous alarm via Web Audio API
// ─────────────────────────────────────────────
let _sirenCtx      = null;
let _sirenOsc      = null;
let _sirenGain     = null;
let _sirenInterval = null;
let _sirenActive   = false;
let _sirenGen      = 0;
let _sirenUnlockAttached = false;

function getOrCreateSirenCtx() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!_sirenCtx || _sirenCtx.state === 'closed') {
    _sirenCtx = new AudioCtx();
  }
  return _sirenCtx;
}

function unlockSirenCtx() {
  const ctx = getOrCreateSirenCtx();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

function ensureSirenUnlockListeners() {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || _sirenUnlockAttached) return;
  _sirenUnlockAttached = true;
  document.addEventListener('pointerdown', unlockSirenCtx, { passive: true });
  document.addEventListener('keydown', unlockSirenCtx, { passive: true });
}

if (Platform.OS === 'web') {
  ensureSirenUnlockListeners();
}

/**
 * Start a continuous siren that loops until stopWebSiren() is called.
 * Works in any browser tab — no packages, no rebuild needed.
 *
 * alertType: 'distress' | 'panic' | 'tamper'
 *   distress → classic wail  700 ↔ 1100 Hz (0.6 s sweep)
 *   panic    → fast urgent   900 ↔ 1800 Hz (0.3 s sweep)
 *   tamper   → low warning   500 ↔  900 Hz (0.8 s sweep)
 */
export function startWebSiren(alertType) {
  if (Platform.OS !== 'web') return;
  stopWebSiren(); // clear any previous siren first

  try {
    ensureSirenUnlockListeners();
    const ctx = getOrCreateSirenCtx();
    if (!ctx) return;

    const myGen = ++_sirenGen;
    _sirenActive = true;

    const raw = (alertType || 'distress').toLowerCase();
    const normalized =
      raw === 'typeb' ? 'panic' :
      raw === 'typec' ? 'tamper' :
      raw === 'typea' ? 'distress' :
      raw;

    const configs = {
      panic:    { low: 900,  high: 1800, sweep: 0.3 },
      tamper:   { low: 500,  high: 900,  sweep: 0.8 },
      distress: { low: 700,  high: 1100, sweep: 0.6 },
    };
    const cfg = configs[normalized] || configs.distress;

    const doStart = () => {
      if (!_sirenActive || myGen !== _sirenGen) return;
      try {
        _sirenOsc  = ctx.createOscillator();
        _sirenGain = ctx.createGain();

        _sirenOsc.connect(_sirenGain);
        _sirenGain.connect(ctx.destination);

        _sirenOsc.type = 'sawtooth';          // sawtooth sounds more like a real siren
        _sirenGain.gain.value = 0.28;

        // Start at low frequency
        _sirenOsc.frequency.value = cfg.low;
        _sirenOsc.start();

        // Sweep up → down → up → ... continuously
        let goingUp = true;
        _sirenInterval = setInterval(() => {
          if (!_sirenCtx || !_sirenOsc || !_sirenActive || myGen !== _sirenGen) return;
          const now = _sirenCtx.currentTime;
          _sirenOsc.frequency.cancelScheduledValues(now);
          _sirenOsc.frequency.linearRampToValueAtTime(
            goingUp ? cfg.high : cfg.low,
            now + cfg.sweep
          );
          goingUp = !goingUp;
        }, cfg.sweep * 1000);

        console.log('[Siren] Started:', normalized);
      } catch (innerErr) {
        console.warn('[Siren] Failed inside doStart:', innerErr);
      }
    };

    if (ctx.state === 'running') {
      doStart();
    } else {
      ctx.resume().then(() => {
        if (_sirenActive && myGen === _sirenGen && ctx.state === 'running') {
          doStart();
        }
      }).catch(() => {});
    }
  } catch (e) {
    console.warn('[Siren] Failed to start:', e);
  }
}

/**
 * Stop the web siren immediately.
 * Call this when the admin mutes or alerts are acknowledged.
 */
export function stopWebSiren() {
  if (Platform.OS !== 'web') return;
  _sirenActive = false;
  _sirenGen++;
  if (_sirenInterval) {
    clearInterval(_sirenInterval);
    _sirenInterval = null;
  }
  if (_sirenOsc) {
    try { _sirenOsc.stop(); } catch (_) {}
    try { _sirenOsc.disconnect(); } catch (_) {}
    _sirenOsc = null;
  }
  if (_sirenGain) {
    try { _sirenGain.disconnect(); } catch (_) {}
    _sirenGain = null;
  }
  console.log('[Siren] Stopped.');
}

// ─────────────────────────────────────────────
// NATIVE (Android/iOS) local push notification
// ─────────────────────────────────────────────

/**
 * On native: fire an immediate high-priority local push notification with sound.
 * On web: start the continuous siren (startWebSiren handles it).
 */
export async function scheduleLocalAlertNotification(alert) {
  if (!alert) return;

  // Web is handled by startWebSiren() in AlertContext — nothing to do here
  if (Platform.OS === 'web') return;

  try {
    const childName = alert.childId?.name || 'Child';
    const rawType = (alert.alertType || 'distress').toLowerCase();

    let title = '⚠️ DISTRESS ALERT';
    let body = `${childName} may be in distress. Check status immediately.`;

    if (rawType === 'panic') {
      title = '🆘 PANIC ALERT';
      body = `${childName} pressed emergency panic button! Check location immediately.`;
    } else if (rawType === 'tamper') {
      title = '⚡ TAMPER WARNING';
      body = `Wristband removal detected for ${childName}! Check immediately.`;
    }

    if (alert.location?.address) {
      body += ` Location: ${alert.location.address}`;
    } else if (alert.location?.lat != null && alert.location?.lng != null) {
      body += ` GPS: ${alert.location.lat}, ${alert.location.lng}`;
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: 'default',
        channelId: 'emergency_alerts',
        priority: Notifications.AndroidNotificationPriority.MAX,
        vibrate: [0, 500, 200, 500],
        data: {
          alertId: alert._id,
          alertType: rawType,
          childId: alert.childId?._id || alert.childId,
        },
      },
      trigger: null, // deliver immediately
    });
  } catch (error) {
    console.warn('[Push Service] Failed to schedule local alert notification:', error);
  }
}

export const usePushNotifications = () => {
  const [expoPushToken, setExpoPushToken] = useState('');
  const { token } = useContext(AuthContext);
  const notificationListener = useRef();
  const responseListener = useRef();

  useEffect(() => {
    if (!token || Platform.OS === 'web') return;

    registerForPushNotificationsAsync()
      .then(async (pushToken) => {
        if (pushToken) {
          setExpoPushToken(pushToken);
          try {
            await api.put('/auth/fcm-token', { token: pushToken });
            console.log('✅ Push token registered with backend:', pushToken);
          } catch (error) {
            console.error('❌ Failed to register push token with backend:', error.response?.data || error.message);
          }
        }
      })
      .catch((err) => {
        console.warn('⚠️ [Push Service] Registration skipped/failed:', err?.message || err);
      });

    // 1. FOREGROUND LISTENER (Fires when app is active on phone)
    try {
      notificationListener.current = Notifications.addNotificationReceivedListener(notification => {
        console.log('🔔 Foreground Notification Received:', notification);
        if (Platform.OS !== 'web') {
          Vibration.vibrate([0, 500, 200, 500]);
        }
      });
    } catch (e) {
      console.warn('Notification received listener registration warning:', e);
    }

    // 2. RESPONSE LISTENER (Fires when parent taps notification in Android tray / lockscreen)
    try {
      responseListener.current = Notifications.addNotificationResponseReceivedListener(response => {
        console.log('🔔 User tapped notification:', response);
        try {
          navigate('Alerts');
        } catch (e) {
          console.warn('Navigation on notification tap failed:', e);
        }
      });
    } catch (e) {
      console.warn('Notification response listener registration warning:', e);
    }

    return () => {
      notificationListener.current?.remove?.();
      responseListener.current?.remove?.();
    };
  }, [token]);

  return { expoPushToken };
};

// Internal helper to set up Android channels and obtain token
async function registerForPushNotificationsAsync() {
  // If running in standard Expo Go on SDK 53+, remote push token acquisition
  // and custom Android notification channels are not supported in Expo Go.
  // We gracefully skip them so the app runs smoothly without warnings in Expo Go.
  if (isRunningInExpoGo()) {
    console.log('ℹ️ Running in Expo Go: Remote push token registration bypassed. Realtime WebSocket and in-app alerts are active.');
    return null;
  }

  let token = null;

  try {
    if (Platform.OS === 'android') {
      try {
        // 1. Dedicated Emergency Channel with MAX importance & bypass DND
        await Notifications.setNotificationChannelAsync('emergency_alerts', {
          name: 'Emergency Safety Alerts',
          importance: Notifications.AndroidImportance.MAX,
          sound: 'default',
          enableVibrate: true,
          vibrationPattern: [0, 500, 200, 500],
          lightColor: '#EF4444',
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
          bypassDnd: true,
          showBadge: true,
        });

        // 2. Default fallback channel
        await Notifications.setNotificationChannelAsync('default', {
          name: 'General Alerts',
          importance: Notifications.AndroidImportance.HIGH,
          sound: 'default',
          enableVibrate: true,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#1A73E8',
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        });
      } catch (channelErr) {
        console.warn('Android notification channel setup warning:', channelErr);
      }
    }

    if (!Device.isDevice) {
      console.log('Push notifications require a physical device.');
      return null;
    }

    // Permissions check
    try {
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      if (finalStatus !== 'granted') {
        console.warn('⚠️ Push notification permission not granted by user.');
        return null;
      }
    } catch (permErr) {
      console.warn('Notification permission check warning:', permErr);
    }

    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ??
      Constants?.easConfig?.projectId ??
      DEFAULT_PROJECT_ID;

    try {
      const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
      token = tokenData?.data;
    } catch (e) {
      console.warn('Error getting Expo push token with projectId, attempting fallback:', e);
      try {
        const tokenData = await Notifications.getExpoPushTokenAsync();
        token = tokenData?.data;
      } catch (err2) {
        console.warn('Fallback Expo push token acquisition also failed:', err2);
      }
    }
  } catch (globalErr) {
    console.warn('registerForPushNotificationsAsync encountered an error:', globalErr);
  }

  return token;
}
