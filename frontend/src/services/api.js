import axios from 'axios';
import safeStorage from '../utils/storage';
import { Platform } from 'react-native';
import Constants from 'expo-constants';

const DEFAULT_LOCAL_IP = '192.168.0.101';
const DEFAULT_PORT = '5000';

let cachedApiUrl = null;

export const getDefaultApiUrl = () => {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL.replace(/\/+$/, '');
  }

  if (Platform.OS === 'web') {
    const hostname = (typeof window !== 'undefined' && window.location && window.location.hostname)
      ? window.location.hostname
      : 'localhost';
    return `http://${hostname}:${DEFAULT_PORT}/api`;
  }

  const hostUri = Constants?.expoConfig?.hostUri || Constants?.manifest2?.extra?.expoGo?.debuggerHost;
  if (hostUri) {
    const ip = hostUri.split(':')[0];
    if (ip && ip !== 'localhost' && ip !== '127.0.0.1') {
      return `http://${ip}:${DEFAULT_PORT}/api`;
    }
  }

  return `http://${DEFAULT_LOCAL_IP}:${DEFAULT_PORT}/api`;
};

export const getApiUrl = async () => {
  if (cachedApiUrl) return cachedApiUrl;
  try {
    const custom = await safeStorage.getItem('custom_api_url');
    if (custom && typeof custom === 'string' && custom.trim().length > 0) {
      cachedApiUrl = custom.trim().replace(/\/+$/, '');
      return cachedApiUrl;
    }
  } catch (_) {}
  cachedApiUrl = getDefaultApiUrl();
  return cachedApiUrl;
};

export const setApiUrl = async (newUrl) => {
  if (!newUrl || typeof newUrl !== 'string' || !newUrl.trim()) {
    cachedApiUrl = getDefaultApiUrl();
    await safeStorage.removeItem('custom_api_url');
  } else {
    let clean = newUrl.trim().replace(/\/+$/, '');
    if (!clean.endsWith('/api')) {
      clean = `${clean}/api`;
    }
    cachedApiUrl = clean;
    await safeStorage.setItem('custom_api_url', clean);
  }
  api.defaults.baseURL = cachedApiUrl;
  return cachedApiUrl;
};

export const getWebSocketUrl = async () => {
  try {
    const currentBase = await getApiUrl();
    const clean = currentBase.replace(/\/api\/?$/, '');
    if (clean.startsWith('https://')) {
      return clean.replace(/^https:\/\//, 'wss://') + '/ws';
    }
    return clean.replace(/^http:\/\//, 'ws://') + '/ws';
  } catch (_) {
    return 'ws://localhost:5000/ws';
  }
};

const api = axios.create({
  baseURL: getDefaultApiUrl(),
  timeout: 15000,
});

api.interceptors.request.use(async (config) => {
  config.baseURL = await getApiUrl();
  const token = await safeStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
}, (error) => Promise.reject(error));

export const loginUser = async (email, password) => {
  const response = await api.post('/auth/login', { email, password });
  return response.data;
};

export const registerUser = async (registrationData) => {
  const response = await api.post('/auth/register', registrationData);
  return response.data;
};

export const getLocationName = async ({ lat, lng }) => {
  const response = await api.post('/auth/location-name', { lat, lng });
  return response.data.address;
};

export const getMyChild = async () => {
  const response = await api.get('/data/my-child');
  return response.data;
};

export const getLatestReading = async (childId) => {
  const response = await api.get(`/data/latest/${childId}`);
  return response.data;
};

export const getReadingHistory = async (childId, limit = 20) => {
  const response = await api.get(`/data/readings/${childId}`, { params: { limit } });
  if (!Array.isArray(response.data)) {
    throw new Error('The server returned an invalid reading history.');
  }
  return response.data;
};

export const getAlertPreferences = async () => {
  const response = await api.get('/auth/alert-preferences');
  return response.data.alertPreferences;
};

export const updateAlertPreferences = async (alertPreferences) => {
  const response = await api.put('/auth/alert-preferences', { alertPreferences });
  return response.data.alertPreferences;
};

export const getAlertHistory = async (childId) => {
  try {
    const response = await api.get(childId ? `/data/alerts/${childId}` : '/data/alerts');
    return Array.isArray(response.data) ? response.data : [];
  } catch (error) {
    console.warn('getAlertHistory failed:', error?.message);
    return [];
  }
};

export const acknowledgeAlert = async (alertId) => {
  const response = await api.patch(`/data/alerts/${alertId}/acknowledge`);
  return response.data;
};

export const simulateDistress = async (childId, sensorValues, location) => {
  const response = await api.post('/data/ingest', {
    childId,
    ...sensorValues,
    location,
    source: 'simulate'
  });
  return response.data;
};

export const simulatePanic = async (childId, location) => {
  const response = await api.post('/data/panic', { childId, location });
  return response.data;
};
export const simulateButtonPress = simulatePanic;

export const simulateTamper = async (childId, location) => {
  const response = await api.post('/data/tamper', { childId, location });
  return response.data;
};
export const simulateBandRemoval = simulateTamper;

export const getAllChildren = async () => {
  try {
    const response = await api.get('/data/children');
    return Array.isArray(response.data) ? response.data : [];
  } catch (error) {
    console.warn('getAllChildren failed:', error?.message);
    return [];
  }
};

export const createChild = async (name, age, school) => {
  const response = await api.post('/data/children', { name, age, school });
  return response.data;
};

export const getAllUsers = async () => {
  try {
    const response = await api.get('/data/users');
    return Array.isArray(response.data) ? response.data : [];
  } catch (error) {
    console.warn('getAllUsers failed:', error?.message);
    return [];
  }
};

export const getAllAlerts = async () => {
  try {
    const response = await api.get('/data/alerts');
    return Array.isArray(response.data) ? response.data : [];
  } catch (error) {
    console.warn('getAllAlerts failed:', error?.message);
    return [];
  }
};

export const testPushNotification = async () => {
  const response = await api.post('/data/test-push');
  return response.data;
};

export default api;

export const assignChildToGuardian = async (guardianId, childId) => {
  const response = await api.put('/data/assign-child', { guardianId, childId });
  return response.data;
};
