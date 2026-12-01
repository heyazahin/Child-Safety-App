import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const memoryStorage = new Map();
const SESSION_KEYS = new Set(['token', 'role', 'user']);

function getWebStore(key) {
  if (typeof window === 'undefined') return null;
  if (SESSION_KEYS.has(key) && window.sessionStorage) {
    return window.sessionStorage;
  }
  return window.localStorage || null;
}

const safeStorage = {
  getItem: async (key) => {
    try {
      if (Platform.OS === 'web') {
        const store = getWebStore(key);
        if (store) return store.getItem(key);
        return memoryStorage.get(key) || null;
      }
      return await AsyncStorage.getItem(key);
    } catch (e) {
      if (Platform.OS === 'web') {
        try {
          const store = getWebStore(key);
          if (store) return store.getItem(key);
        } catch (_) {}
      }
      return memoryStorage.get(key) || null;
    }
  },

  setItem: async (key, value) => {
    try {
      if (Platform.OS === 'web') {
        const store = getWebStore(key);
        if (store) {
          store.setItem(key, value);
          return;
        }
        memoryStorage.set(key, value);
        return;
      }
      await AsyncStorage.setItem(key, value);
    } catch (e) {
      if (Platform.OS === 'web') {
        try {
          const store = getWebStore(key);
          if (store) {
            store.setItem(key, value);
            return;
          }
        } catch (_) {}
      }
      memoryStorage.set(key, value);
    }
  },

  removeItem: async (key) => {
    try {
      if (Platform.OS === 'web') {
        const store = getWebStore(key);
        if (store) {
          store.removeItem(key);
          return;
        }
        memoryStorage.delete(key);
        return;
      }
      await AsyncStorage.removeItem(key);
    } catch (e) {
      if (Platform.OS === 'web') {
        try {
          const store = getWebStore(key);
          if (store) {
            store.removeItem(key);
            return;
          }
        } catch (_) {}
      }
      memoryStorage.delete(key);
    }
  },

  clear: async () => {
    try {
      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined') {
          if (window.sessionStorage) window.sessionStorage.clear();
          if (window.localStorage) window.localStorage.clear();
          return;
        }
        memoryStorage.clear();
        return;
      }
      await AsyncStorage.clear();
    } catch (e) {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        try {
          if (window.sessionStorage) window.sessionStorage.clear();
          if (window.localStorage) window.localStorage.clear();
          return;
        } catch (_) {}
      }
      memoryStorage.clear();
    }
  }
};

export default safeStorage;
