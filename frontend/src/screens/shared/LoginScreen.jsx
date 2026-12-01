import React, { useState, useContext, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ActivityIndicator, Modal } from 'react-native';
import { AuthContext } from '../../context/AuthContext';
import { LanguageContext } from '../../context/LanguageContext';
import { loginUser, getApiUrl, setApiUrl, getDefaultApiUrl } from '../../services/api';
import { COLORS, GLOBAL_STYLES } from '../../theme';

export default function LoginScreen({ navigation }) {
  const [email, setEmail] = useState('admin@project.com');
  const [password, setPassword] = useState('AdminPassword123!');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Server URL configuration for physical APK testing
  const [serverUrl, setServerUrl] = useState('');
  const [serverModalVisible, setServerModalVisible] = useState(false);
  const [serverInput, setServerInput] = useState('');

  const { login } = useContext(AuthContext);
  const { t, language, changeLanguage } = useContext(LanguageContext);

  useEffect(() => {
    getApiUrl().then(url => {
      setServerUrl(url);
      setServerInput(url);
    });
  }, []);

  const handleSaveServerUrl = async () => {
    try {
      const updated = await setApiUrl(serverInput);
      setServerUrl(updated);
      setServerModalVisible(false);
      Alert.alert('Server Updated', `API endpoint set to:\n${updated}`);
    } catch (e) {
      Alert.alert('Error', 'Failed to update server URL.');
    }
  };

  const handleResetServerUrl = async () => {
    try {
      const updated = await setApiUrl(null);
      setServerUrl(updated);
      setServerInput(updated);
      setServerModalVisible(false);
      Alert.alert('Server Reset', `API endpoint reset to automatic detection:\n${updated}`);
    } catch (e) {
      Alert.alert('Error', 'Failed to reset server URL.');
    }
  };

  const handleLogin = async (overrideEmail, overridePassword) => {
    setErrorMessage('');
    const targetEmail = (overrideEmail || email).trim();
    const targetPassword = overridePassword || password;

    if (!targetEmail || !targetPassword) {
      setErrorMessage(language === 'bn' ? 'দয়া করে ইমেইল ও পাসওয়ার্ড প্রদান করুন' : 'Please enter email and password');
      return;
    }

    try {
      setSubmitting(true);
      const data = await loginUser(targetEmail.toLowerCase(), targetPassword);
      await login(data.token, data.user, data.role);
    } catch (error) {
      console.error('Login failed:', error);
      const isNetError = error.message === 'Network Error' || error.code === 'ERR_NETWORK';
      const msg = error.response?.data?.message 
        || (isNetError
            ? (language === 'bn' 
                ? `সার্ভারে সংযোগ করা যাচ্ছে না (${serverUrl})। ব্যাকএন্ড চালু আছে এবং সঠিক IP দেওয়া আছে কিনা পরীক্ষা করুন।`
                : `Unable to connect to server (${serverUrl}). Check that the backend is running and verify the server IP below.`)
            : error.message) 
        || 'Login failed';
      setErrorMessage(msg);
      if (typeof Alert !== 'undefined' && Alert.alert) {
        Alert.alert('Login Failed', msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Top Header with Language Switcher */}
      <View style={styles.langBar}>
        <TouchableOpacity
          style={[styles.langPill, language === 'bn' && styles.activeLangPill]}
          onPress={() => changeLanguage('bn')}
        >
          <Text style={[styles.langPillText, language === 'bn' && styles.activeLangPillText]}>
            🇧🇩 বাংলা
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.langPill, language === 'en' && styles.activeLangPill]}
          onPress={() => changeLanguage('en')}
        >
          <Text style={[styles.langPillText, language === 'en' && styles.activeLangPillText]}>
            🇺🇸 English
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.logoRow}>
        <Text style={styles.logoText}>{t('appName')}</Text>
      </View>

      <Text style={styles.heading}>{t('loginBtn')}</Text>
      <Text style={styles.subtext}>{t('tagline')}</Text>

      <View style={styles.fieldCard}>
        <Text style={styles.fieldLabel}>{t('email')}</Text>
        <TextInput
          style={styles.input}
          placeholder="email@example.com"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholderTextColor={COLORS.textMuted}
        />
      </View>

      <View style={styles.fieldCard}>
        <Text style={styles.fieldLabel}>{t('password')}</Text>
        <TextInput
          style={styles.input}
          placeholder="••••••••"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholderTextColor={COLORS.textMuted}
        />
      </View>

      {!!errorMessage && (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>⚠️ {errorMessage}</Text>
        </View>
      )}

      <TouchableOpacity 
        style={GLOBAL_STYLES.button} 
        onPress={() => handleLogin()} 
        disabled={submitting}
      >
        {submitting ? (
          <ActivityIndicator color="#FFFFFF" size="small" />
        ) : (
          <Text style={GLOBAL_STYLES.buttonText}>{t('loginBtn')}</Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity onPress={() => navigation.navigate('Register')} style={styles.linkButton}>
        <Text style={styles.linkText}>{t('noAccount')}</Text>
      </TouchableOpacity>

      <View style={styles.divider} />

      <Text style={styles.adminLabel}>{t('roleAdmin')}</Text>
      <TouchableOpacity 
        style={GLOBAL_STYLES.buttonOutlined} 
        onPress={() => handleLogin('admin@project.com', 'AdminPassword123!')}
      >
        <Text style={GLOBAL_STYLES.buttonOutlinedText}>⚡ DEMO ADMIN LOGIN</Text>
      </TouchableOpacity>

      {/* Server URL Config Trigger for Physical APK Testing */}
      <TouchableOpacity 
        style={styles.serverRow} 
        onPress={() => {
          setServerInput(serverUrl);
          setServerModalVisible(true);
        }}
      >
        <Text style={styles.serverLabel}>📡 Server API: </Text>
        <Text style={styles.serverValue} numberOfLines={1}>{serverUrl || 'Default'}</Text>
        <Text style={styles.serverEdit}>Edit</Text>
      </TouchableOpacity>

      {/* Modal to configure server IP for APK */}
      <Modal visible={serverModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Configure Server Endpoint</Text>
            <Text style={styles.modalSub}>
              Enter your backend URL (e.g., http://192.168.0.101:5000/api or your cloud domain).
            </Text>
            <TextInput
              style={styles.modalInput}
              value={serverInput}
              onChangeText={setServerInput}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="http://192.168.x.x:5000/api"
            />
            <View style={styles.modalBtnRow}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setServerModalVisible(false)}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalResetBtn} onPress={handleResetServerUrl}>
                <Text style={styles.modalResetText}>Reset Default</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalSaveBtn} onPress={handleSaveServerUrl}>
                <Text style={styles.modalSaveText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
    backgroundColor: COLORS.background,
  },
  langBar: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: 20,
  },
  langPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: COLORS.card,
    borderColor: COLORS.border,
    borderWidth: 1,
    marginHorizontal: 4,
  },
  activeLangPill: {
    borderColor: COLORS.mint,
    backgroundColor: COLORS.mintBg,
  },
  langPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  activeLangPillText: {
    color: COLORS.mint,
    fontWeight: '800',
  },
  logoRow: {
    alignSelf: 'center',
    marginBottom: 16,
  },
  logoText: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  heading: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  subtext: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: 24,
    marginTop: 4,
  },
  fieldCard: {
    backgroundColor: COLORS.card,
    borderColor: COLORS.border,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 6,
    marginBottom: 14,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    marginBottom: 2,
  },
  input: {
    fontSize: 15,
    color: COLORS.textPrimary,
    paddingVertical: 6,
  },
  linkButton: {
    marginTop: 18,
    alignItems: 'center',
  },
  linkText: {
    color: COLORS.mint,
    fontSize: 14,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 20,
  },
  adminLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    textAlign: 'center',
    marginBottom: 10,
  },
  errorBox: {
    backgroundColor: COLORS.distressBg || '#FEF2F2',
    borderColor: COLORS.distress || '#EF4444',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },
  errorText: {
    color: COLORS.distress || '#EF4444',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  serverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(0,0,0,0.03)',
    borderRadius: 8,
  },
  serverLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  serverValue: {
    fontSize: 11,
    color: COLORS.textPrimary,
    maxWidth: 160,
    marginRight: 6,
    fontFamily: COLORS.fontMono,
  },
  serverEdit: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.mint,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    width: '100%',
    maxWidth: 380,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 6,
  },
  modalSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: 16,
    lineHeight: 18,
  },
  modalInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    padding: 10,
    fontSize: 13,
    fontFamily: COLORS.fontMono,
    marginBottom: 18,
    backgroundColor: '#FAFAFA',
  },
  modalBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
  },
  modalCancelBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  modalCancelText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  modalResetBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: '#F3F4F6',
    borderRadius: 6,
  },
  modalResetText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  modalSaveBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: COLORS.mint,
    borderRadius: 6,
  },
  modalSaveText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
