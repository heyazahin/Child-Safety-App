import React, { useContext, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, Vibration, View } from 'react-native';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { AuthContext } from '../context/AuthContext';
import { AlertContext } from '../context/AlertContext';
import { COLORS } from '../theme';
import { navigate } from '../navigation/navigationRef';

// Module-level AudioContext shared across renders — created once on first user gesture
let _sharedCtx = null;

function getOrCreateAudioCtx() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!_sharedCtx || _sharedCtx.state === 'closed') {
    _sharedCtx = new AudioCtx();
  }
  return _sharedCtx;
}

// Pre-unlock AudioContext on any user gesture so it's ready when alert fires
function unlockSharedCtx() {
  const ctx = getOrCreateAudioCtx();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

export default function GuardianAlertBanner() {
  const { token, role } = useContext(AuthContext);
  const { latestIncomingAlert, alerts, dismissActiveAlert, acknowledgeAlert } = useContext(AlertContext);

  // Track locally dismissed alert IDs so ✕ can hide banner without full acknowledge
  const [dismissedIds, setDismissedIds] = useState(new Set());

  // Priority 1: latestIncomingAlert (real-time push via WebSocket/polling)
  // Priority 2: most recent unacknowledged alert not locally dismissed (fallback for missed WS events)
  const latestUnacked = alerts?.find?.(a => !a.acknowledgedAt && !dismissedIds.has(a._id)) || null;
  const alertToShow   = latestIncomingAlert || latestUnacked;

  // When a new latestIncomingAlert arrives, clear its dismissed state so it shows again
  useEffect(() => {
    if (latestIncomingAlert?._id) {
      setDismissedIds(prev => {
        const next = new Set(prev);
        next.delete(latestIncomingAlert._id);
        return next;
      });
    }
  }, [latestIncomingAlert?._id]);

  const sirenOscRef      = useRef(null);
  const sirenGainRef     = useRef(null);
  const sirenIntervalRef = useRef(null);
  const sirenActiveRef   = useRef(false);
  const vibIntervalRef   = useRef(null);
  const [needsTap, setNeedsTap] = useState(false); // true only if autoplay was blocked

  // Dismiss current banner alert(s) locally so VIEW and ✕ both stop the siren
  // and keep the banner hidden until a brand-new alert arrives.
  const dismissCurrentBannerAlerts = () => {
    const unackedIds = (alerts || [])
      .filter(a => !a.acknowledgedAt && a._id)
      .map(a => a._id);
    if (alertToShow?._id) {
      unackedIds.push(alertToShow._id);
    }
    if (unackedIds.length > 0) {
      setDismissedIds(prev => new Set([...prev, ...unackedIds]));
    }
    dismissActiveAlert();
  };

  const alarmPlayer = useAudioPlayer(
    Platform.OS === 'web' ? null : require('../../assets/guardian-alarm.wav')
  );

  useEffect(() => {
    if (Platform.OS === 'web') return;
    setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers' }).catch(() => {});
  }, []);

  // Listen for any click/keydown → pre-unlock AudioContext immediately
  // This includes the Login button press, so by the time guardian reaches
  // the dashboard the AudioContext is already running and ready.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.addEventListener('pointerdown', unlockSharedCtx, { passive: true });
    document.addEventListener('keydown', unlockSharedCtx, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', unlockSharedCtx);
      document.removeEventListener('keydown', unlockSharedCtx);
    };
  }, []);

  // ── Web siren using the pre-unlocked shared AudioContext ──────────────
  const startWebSiren = (force = false) => {
    stopWebSiren();
    sirenActiveRef.current = true;
    const ctx = getOrCreateAudioCtx();
    if (!ctx) return;

    const alertTypeNorm = (alertToShow?.alertType || 'distress').toLowerCase();
    const configs = {
      panic:    { low: 900,  high: 1800, sweep: 0.3 },
      tamper:   { low: 500,  high: 900,  sweep: 0.8 },
      distress: { low: 700,  high: 1100, sweep: 0.6 },
    };
    const cfg = configs[alertTypeNorm] || configs.distress;

    const doStart = () => {
      if (!sirenActiveRef.current) return;
      try {
        const osc  = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = 'sawtooth';
        gain.gain.value = 0.3;
        osc.frequency.value = cfg.low;
        osc.start();
        sirenOscRef.current = osc;
        sirenGainRef.current = gain;

        let goingUp = true;
        sirenIntervalRef.current = setInterval(() => {
          if (!sirenOscRef.current || !sirenActiveRef.current) return;
          const now = ctx.currentTime;
          sirenOscRef.current.frequency.cancelScheduledValues(now);
          sirenOscRef.current.frequency.linearRampToValueAtTime(
            goingUp ? cfg.high : cfg.low, now + cfg.sweep
          );
          goingUp = !goingUp;
        }, cfg.sweep * 1000);

        setNeedsTap(false);
      } catch (e) {
        console.warn('[Guardian Siren] start failed:', e);
      }
    };

    if (ctx.state === 'running') {
      doStart();
    } else {
      // Context suspended — try to resume (only works if called from a user gesture)
      ctx.resume().then(() => {
        if (sirenActiveRef.current && ctx.state === 'running') {
          doStart();
        } else if (!force && sirenActiveRef.current) {
          setNeedsTap(true);
        }
      }).catch(() => {
        // Autoplay truly blocked — show tap hint
        if (!force && sirenActiveRef.current) setNeedsTap(true);
      });
    }
  };

  const stopWebSiren = () => {
    sirenActiveRef.current = false;
    if (sirenIntervalRef.current) {
      clearInterval(sirenIntervalRef.current);
      sirenIntervalRef.current = null;
    }
    if (sirenOscRef.current) {
      try { sirenOscRef.current.stop(); } catch (_) {}
      try { sirenOscRef.current.disconnect(); } catch (_) {}
      sirenOscRef.current = null;
    }
    if (sirenGainRef.current) {
      try { sirenGainRef.current.disconnect(); } catch (_) {}
      sirenGainRef.current = null;
    }
    setNeedsTap(false);
  };
  // ─────────────────────────────────────────────────────────────────────

  const stopAlarm = () => {
    if (Platform.OS === 'web') {
      stopWebSiren();
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(0);
    } else {
      Vibration.cancel();
      try { alarmPlayer?.pause(); alarmPlayer?.seekTo(0).catch(() => {}); } catch (_) {}
    }
    if (vibIntervalRef.current) { clearInterval(vibIntervalRef.current); vibIntervalRef.current = null; }
  };

  const startAlarm = () => {
    stopAlarm();
    if (Platform.OS !== 'web') {
      try { if (alarmPlayer) { alarmPlayer.loop = true; alarmPlayer.play(); } } catch (_) {}
      Vibration.vibrate([0, 1000, 200, 1000, 200]);
      vibIntervalRef.current = setInterval(() => Vibration.vibrate([0, 1000, 200, 1000, 200]), 2600);
      return;
    }
    // Web: use pre-unlocked AudioContext — starts immediately if user clicked anything before
    startWebSiren();
  };

  useEffect(() => {
    if (!token || role === 'admin') { stopAlarm(); return; }
    if (alertToShow) { startAlarm(); }
    else { stopAlarm(); }
    return () => { stopAlarm(); };
  }, [alertToShow?._id, role, token]);

  if (!token || role === 'admin' || !alertToShow) return null;

  const childName = alertToShow?.childId?.name || 'your child';
  const alertType = (alertToShow?.alertType || 'safety').toUpperCase();

  return (
    <View style={styles.root}>
      <View style={styles.bannerContainer} accessibilityLiveRegion="assertive">
        <View style={styles.banner} accessibilityRole="alert">
          <View style={styles.copy}>
            <Text style={styles.title}>⚠️ New child safety alert</Text>
            <Text style={styles.message}>
              {alertType} alert for {childName}.
            </Text>
            {/* Only shown if browser blocked autoplay — rare case */}
            {needsTap && Platform.OS === 'web' && (
              <TouchableOpacity onPress={() => startWebSiren(true)} style={styles.tapHint}>
                <Text style={styles.tapHintText}>🔔 Tap here to hear alarm</Text>
              </TouchableOpacity>
            )}
          </View>
          <View style={styles.actionButtons}>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => {
                stopAlarm();
                dismissCurrentBannerAlerts();
                try { navigate('Alerts'); } catch (_) {}
              }}
              style={styles.viewButton}
            >
              <Text style={styles.viewText}>VIEW</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => {
                stopAlarm();
                dismissCurrentBannerAlerts();
              }}
              style={styles.dismissButton}
            >
              <Text style={styles.dismissText}>✕</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 1000,
    elevation: 1000,
    pointerEvents: 'box-none',
  },
  bannerContainer: {
    position: 'absolute',
    top: Platform.OS === 'web' ? 12 : 48,
    left: 12,
    right: 12,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.distressBg,
    borderColor: COLORS.distress,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    ...Platform.select({
      web: { boxShadow: '0px 3px 6px rgba(0, 0, 0, 0.18)' },
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.18,
        shadowRadius: 6,
        elevation: 6,
      },
    }),
  },
  copy: { flex: 1 },
  title: {
    color: COLORS.distress,
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 4,
  },
  message: {
    color: COLORS.textPrimary,
    fontSize: 13,
  },
  tapHint: {
    marginTop: 6,
    backgroundColor: COLORS.distress,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  tapHintText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '800',
  },
  actionButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
    gap: 6,
  },
  viewButton: {
    backgroundColor: COLORS.distress,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  viewText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  dismissButton: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  dismissText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '700',
  },
});
