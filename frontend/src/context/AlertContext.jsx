import React, { createContext, useState, useEffect, useContext, useRef, useCallback } from 'react';
import { Platform } from 'react-native';
import { AuthContext } from './AuthContext';
import api, { getWebSocketUrl, getAlertHistory, acknowledgeAlert as apiAcknowledgeAlert } from '../services/api';
import { scheduleLocalAlertNotification } from '../hooks/usePushNotifications';

export const AlertContext = createContext();

export const AlertProvider = ({ children }) => {
  const { token, role } = useContext(AuthContext);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [latestIncomingAlert, setLatestIncomingAlert] = useState(null);

  const wsRef = useRef(null);
  const reconnectTimeoutRef = useRef(null);
  const seenAlertIds = useRef(new Set());
  const initialLoadDone = useRef(false);

  // Fetch initial alerts
  const fetchAlerts = useCallback(async () => {
    if (!token) return;
    try {
      setLoading(true);
      const data = await getAlertHistory();
      const list = Array.isArray(data) ? data : [];
      setAlerts(list);
      list.forEach(a => seenAlertIds.current.add(a._id));
      initialLoadDone.current = true;
    } catch (err) {
      console.warn('[AlertContext] Failed to load alerts:', err?.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  // Connect Realtime WebSocket Stream
  const connectRealtime = useCallback(async () => {
    if (!token) return;

    try {
      const wsUrl = await getWebSocketUrl();
      const fullUrl = `${wsUrl}?token=${encodeURIComponent(token)}`;
      console.log('[AlertContext] Connecting to Realtime WebSocket:', wsUrl);

      const ws = new WebSocket(fullUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        console.log('⚡ [AlertContext] Realtime WebSocket connected!');
        setRealtimeConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          handleIncomingRealtimeMessage(payload);
        } catch (e) {
          console.warn('[AlertContext] Error parsing realtime message:', e);
        }
      };

      ws.onerror = (error) => {
        console.warn('[AlertContext] WebSocket error:', error?.message || 'Connection error');
      };

      ws.onclose = () => {
        console.log('[AlertContext] WebSocket closed. Scheduling reconnection in 4s...');
        setRealtimeConnected(false);
        wsRef.current = null;
        if (token) {
          reconnectTimeoutRef.current = setTimeout(connectRealtime, 4000);
        }
      };
    } catch (err) {
      console.warn('[AlertContext] Could not initialize WebSocket:', err?.message);
      if (token) {
        reconnectTimeoutRef.current = setTimeout(connectRealtime, 5000);
      }
    }
  }, [token]);

  const handleIncomingRealtimeMessage = (payload) => {
    if (!payload || !payload.type) return;

    if (payload.type === 'NEW_ALERT' && payload.alert) {
      const newAlert = payload.alert;
      console.log('🚨 [AlertContext] Real-time alert received:', newAlert.alertType, newAlert._id);

      setAlerts(prev => {
        const filtered = prev.filter(a => a._id !== newAlert._id);
        return [newAlert, ...filtered];
      });

      if (payload.isEmergency !== false) {
        // Guardian: set latestIncomingAlert → GuardianAlertBanner handles its own alarm independently
        if (role === 'guardian') {
          setLatestIncomingAlert(newAlert);
          seenAlertIds.current.add(newAlert._id);
          // Native phone: schedule local push notification
          if (Platform.OS !== 'web') {
            scheduleLocalAlertNotification(newAlert);
          }
        }
        // Admin siren is handled entirely by AdminSirenButton in App.js (watches alerts state)
      }
    } else if (payload.type === 'ADMIN_ALERT_LOG' && payload.alert) {
      // Silent log update — admin console only, no alarm
      const newAlert = payload.alert;
      seenAlertIds.current.add(newAlert._id);
      setAlerts(prev => {
        const filtered = prev.filter(a => a._id !== newAlert._id);
        return [newAlert, ...filtered];
      });
    } else if (payload.type === 'ALERT_ACKNOWLEDGED' && payload.alertId) {
      console.log('✅ [AlertContext] Real-time acknowledgement received:', payload.alertId);
      setAlerts(prev =>
        prev.map(a =>
          a._id === payload.alertId
            ? { ...a, acknowledgedAt: payload.acknowledgedAt, acknowledgedBy: payload.acknowledgedBy }
            : a
        )
      );
      // Clear guardian banner — GuardianAlertBanner's stopAlarm runs via its own useEffect
      setLatestIncomingAlert(curr => (curr?._id === payload.alertId ? null : curr));
      // Admin siren: AdminSirenButton detects hasActiveAlert becoming false and calls stopWebSiren itself
    }
  };

  // Lifecycle: Connect on auth, disconnect on logout
  useEffect(() => {
    if (!token) {
      setAlerts([]);
      setLatestIncomingAlert(null);
      setRealtimeConnected(false);
      initialLoadDone.current = false;
      seenAlertIds.current = new Set();
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      return;
    }

    fetchAlerts();
    connectRealtime();

    // Fallback polling every 3s in case WebSocket is blocked by network proxies
    const fallbackPoll = setInterval(async () => {
      try {
        const response = await api.get('/data/alerts', { params: { recent: true } });
        const recentAlerts = Array.isArray(response.data) ? response.data : [];

        if (initialLoadDone.current && recentAlerts.length > 0) {
          const freshAlerts = recentAlerts.filter(a => !seenAlertIds.current.has(a._id));
          if (freshAlerts.length > 0) {
            freshAlerts.forEach(a => seenAlertIds.current.add(a._id));
            setAlerts(prev => {
              const ids = new Set(prev.map(x => x._id));
              const toAdd = freshAlerts.filter(x => !ids.has(x._id));
              return [...toAdd, ...prev];
            });

            const newest = freshAlerts[0];

            // Guardian: show banner — GuardianAlertBanner handles its own alarm
            if (role === 'guardian') {
              setLatestIncomingAlert(newest);
              if (Platform.OS !== 'web') {
                scheduleLocalAlertNotification(newest);
              }
            }
            // Admin siren triggered automatically by AdminSirenButton watching alerts
          }
        }
      } catch (_) {}
    }, 3000);

    return () => {
      clearInterval(fallbackPoll);
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [token, fetchAlerts, connectRealtime]);

  // Acknowledge Alert
  const acknowledgeAlert = async (alertId) => {
    try {
      const result = await apiAcknowledgeAlert(alertId);
      // Optimistically update — AdminSirenButton detects hasActiveAlert→false and stops siren
      setAlerts(prev =>
        prev.map(a => (a._id === alertId ? { ...a, acknowledgedAt: new Date().toISOString() } : a))
      );
      if (latestIncomingAlert?._id === alertId) {
        setLatestIncomingAlert(null);
      }
      return result;
    } catch (error) {
      console.error('[AlertContext] Error acknowledging alert:', error);
      throw error;
    }
  };

  // Dismiss guardian banner (does NOT touch admin siren)
  const dismissActiveAlert = () => {
    setLatestIncomingAlert(null);
  };

  const unreadCount = role === 'guardian'
    ? alerts.filter(a => !a.acknowledgedAt).length
    : 0;

  return (
    <AlertContext.Provider
      value={{
        alerts,
        unreadCount,
        loading,
        realtimeConnected,
        latestIncomingAlert,
        fetchAlerts,
        acknowledgeAlert,
        dismissActiveAlert,
      }}
    >
      {children}
    </AlertContext.Provider>
  );
};
