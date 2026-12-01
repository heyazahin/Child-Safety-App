import React, { useContext, useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Switch, Alert, ActivityIndicator, Platform } from 'react-native';
import TopHeader from '../../components/TopHeader';
import { AuthContext } from '../../context/AuthContext';
import { LanguageContext } from '../../context/LanguageContext';
import { getAlertPreferences, getMyChild, updateAlertPreferences, testPushNotification } from '../../services/api';
import { scheduleLocalAlertNotification, isRunningInExpoGo } from '../../hooks/usePushNotifications';
import { COLORS } from '../../theme';

export default function GuardianSettingsScreen() {
  const { user, logout } = useContext(AuthContext);
  const { t, language, changeLanguage } = useContext(LanguageContext);
  const [child, setChild] = useState(null);
  const [alertPreferences, setAlertPreferences] = useState({ push: true, sms: true, call: false });
  const [preferencesLoading, setPreferencesLoading] = useState(true);
  const [savingPreference, setSavingPreference] = useState(false);
  const [testingNotification, setTestingNotification] = useState(false);

  const handleTestNotification = async () => {
    try {
      setTestingNotification(true);
      // Fire local notification immediately on mobile
      if (Platform.OS !== 'web') {
        await scheduleLocalAlertNotification({
          childId: { name: child?.name || user?.name || 'Child' },
          alertType: 'distress',
          location: { address: 'SafeNest Mobile Alert Verification' },
        });
      }

      // If running in development build, send remote push via backend
      if (!isRunningInExpoGo()) {
        await testPushNotification();
      }

      Alert.alert(
        language === 'bn' ? 'সংকেত পাঠানো হয়েছে' : 'Alert Triggered',
        language === 'bn'
          ? 'পরীক্ষামূলক নোটিফিকেশন পাঠানো হয়েছে। আপনার ফোনের নোটিফিকেশন বার দেখুন।'
          : isRunningInExpoGo()
            ? 'Emergency test notification was sent! Check your phone notification tray. (Note: Remote cloud push delivery is simulated locally in Expo Go).'
            : 'Emergency test notification was sent! Check your phone notification tray.'
      );
    } catch (error) {
      console.warn('Test notification result:', error?.message);
      Alert.alert(
        'Test Notification',
        error.response?.data?.error || error.message || 'Notification test finished.'
      );
    } finally {
      setTestingNotification(false);
    }
  };

  useEffect(() => {
    getMyChild().then(setChild).catch(console.error);
    getAlertPreferences()
      .then(setAlertPreferences)
      .catch(error => {
        console.error('Could not load alert preferences:', error);
        Alert.alert(
          t('alertPreferences'),
          error.response?.data?.message || t('alertPreferencesLoadError')
        );
      })
      .finally(() => setPreferencesLoading(false));
  }, [t]);

  const savePreference = async (key, value) => {
    if (savingPreference || preferencesLoading) return;
    const previousPreferences = alertPreferences;
    const nextPreferences = { ...previousPreferences, [key]: value };
    setAlertPreferences(nextPreferences);
    setSavingPreference(true);

    try {
      setAlertPreferences(await updateAlertPreferences(nextPreferences));
    } catch (error) {
      console.error('Could not save alert preferences:', error);
      setAlertPreferences(previousPreferences);
      Alert.alert(
        t('alertPreferences'),
        error.response?.data?.message || t('alertPreferencesSaveError')
      );
    } finally {
      setSavingPreference(false);
    }
  };

  const getInitials = (name) => {
    if (!name) return 'ST';
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  };

  return (
    <View style={styles.screen}>
      <TopHeader 
        title={language === 'bn' ? 'অভিভাবক সেটিংস' : 'Guardian Settings'} 
        subtitle={language === 'bn' ? 'সিস্টেম ও ডিসপ্যাচ সেটিংস' : 'Alert preferences & device linkage'}
      />

      <ScrollView contentContainerStyle={styles.container}>
        {/* User Profile Card matching Figma guardian-settings */}
        <View style={styles.profileRow}>
          <View style={styles.avatarBox}>
            <Text style={styles.avatarText}>{getInitials(user?.name || 'Sarah Thompson')}</Text>
          </View>
          <View style={styles.profileTextContainer}>
            <Text style={styles.userName}>{user?.name || 'Sarah Thompson'}</Text>
            <Text style={styles.userEmail}>{user?.email || 'sarah.thompson@gmail.com'}</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>
          {language === 'bn' ? 'প্রোফাইলের তথ্য' : 'PROFILE DETAILS'}
        </Text>
        <View style={styles.profileDetailsCard}>
          <View style={styles.profileDetailRow}>
            <Text style={styles.profileDetailLabel}>{language === 'bn' ? 'সম্পর্ক' : 'Relationship'}</Text>
            <Text style={styles.profileDetailValue}>{user?.relationship || 'guardian'}</Text>
          </View>
          <View style={styles.profileDetailRow}>
            <Text style={styles.profileDetailLabel}>{language === 'bn' ? 'ফোন' : 'Phone'}</Text>
            <Text style={styles.profileDetailValue}>{user?.phone || 'Not provided'}</Text>
          </View>
          <View style={styles.profileDetailRow}>
            <Text style={styles.profileDetailLabel}>{language === 'bn' ? 'জরুরি যোগাযোগ' : 'Emergency contact'}</Text>
            <Text style={styles.profileDetailValue}>{user?.emergencyContactName || 'Not provided'}</Text>
          </View>
          <View style={styles.profileDetailRow}>
            <Text style={styles.profileDetailLabel}>{language === 'bn' ? 'জরুরি ফোন' : 'Emergency phone'}</Text>
            <Text style={styles.profileDetailValue}>{user?.emergencyContactPhone || 'Not provided'}</Text>
          </View>
          <View style={[styles.profileDetailRow, styles.profileDetailLastRow]}>
            <Text style={styles.profileDetailLabel}>{language === 'bn' ? 'নিবন্ধিত অবস্থান' : 'Registered location'}</Text>
            <Text style={styles.profileDetailValue}>
              {user?.homeAddress || (language === 'bn' ? 'প্রদান করা হয়নি' : 'Not provided')}
            </Text>
          </View>
        </View>

        {/* Language Selection Row */}
        <Text style={styles.sectionTitle}>🌐 {t('languageLabel')}</Text>
        <View style={styles.langSelectorRow}>
          <TouchableOpacity
            style={[styles.langBtn, language === 'bn' && styles.activeLangBtn]}
            onPress={() => changeLanguage('bn')}
          >
            <Text style={[styles.langBtnText, language === 'bn' && styles.activeLangBtnText]}>
              🇧🇩 বাংলা
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.langBtn, language === 'en' && styles.activeLangBtn]}
            onPress={() => changeLanguage('en')}
          >
            <Text style={[styles.langBtnText, language === 'en' && styles.activeLangBtnText]}>
              🇺🇸 English
            </Text>
          </TouchableOpacity>
        </View>

        {/* Alert Preferences Section matching Figma guardian-settings */}
        <Text style={styles.sectionTitle}>{t('alertPreferences').toUpperCase()}</Text>

        <View style={styles.cardBox}>
          {/* Push Notifications Switch */}
          <View style={styles.switchRow}>
            <View style={styles.switchInfo}>
              <Text style={styles.switchTitle}>{t('pushNotifications')}</Text>
              <Text style={styles.switchSub}>{t('pushDescription')}</Text>
            </View>
            <Switch
              value={alertPreferences.push}
              onValueChange={value => savePreference('push', value)}
              disabled={preferencesLoading || savingPreference}
              trackColor={{ false: COLORS.border, true: COLORS.mint }}
              thumbColor={COLORS.card}
            />
          </View>

          <View style={styles.rowDivider} />

          {/* SMS Emergency Alerts Switch */}
          <View style={styles.switchRow}>
            <View style={styles.switchInfo}>
              <Text style={styles.switchTitle}>{t('smsAlerts')}</Text>
              <Text style={styles.switchSub}>{t('smsDescription')}</Text>
            </View>
            <Switch
              value={alertPreferences.sms}
              onValueChange={value => savePreference('sms', value)}
              disabled={preferencesLoading || savingPreference}
              trackColor={{ false: COLORS.border, true: COLORS.mint }}
              thumbColor={COLORS.card}
            />
          </View>

          <View style={styles.rowDivider} />

          {/* Emergency Call Route Switch */}
          <View style={styles.switchRow}>
            <View style={styles.switchInfo}>
              <Text style={styles.switchTitle}>{t('autoCall')}</Text>
              <Text style={styles.switchSub}>{t('callDescription')}</Text>
            </View>
            <Switch
              value={alertPreferences.call}
              onValueChange={value => savePreference('call', value)}
              disabled={preferencesLoading || savingPreference}
              trackColor={{ false: COLORS.border, true: COLORS.mint }}
              thumbColor={COLORS.card}
            />
          </View>
          {(preferencesLoading || savingPreference) && (
            <ActivityIndicator style={styles.preferenceLoader} color={COLORS.mint} />
          )}
        </View>

        {/* Test Mobile Notification Button */}
        <TouchableOpacity
          style={styles.testNotificationBtn}
          onPress={handleTestNotification}
          disabled={testingNotification}
        >
          {testingNotification ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <Text style={styles.testNotificationText}>
              🔔 {language === 'bn' ? 'মোবাইল নোটিফিকেশন পরীক্ষা করুন' : 'TEST MOBILE NOTIFICATION'}
            </Text>
          )}
        </TouchableOpacity>

        {/* Linked Monitor Section matching Figma */}
        <Text style={styles.sectionTitle}>LINKED MONITOR</Text>

        <View style={styles.linkedCard}>
          <View style={styles.watchIconBox}>
            <Text style={styles.watchIcon}>⌚</Text>
          </View>
          <View style={styles.linkedInfo}>
            <Text style={styles.linkedName}>{child?.name || t('noLinkedChild')}</Text>
            <Text style={styles.linkedDetail}>
              {child?.school || (child ? t('schoolNotProvided') : '')}
            </Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </View>

        {/* Sign Out Button matching Figma light mint style */}
        <TouchableOpacity style={styles.signOutBtn} onPress={logout}>
          <Text style={styles.signOutText}>
            {language === 'bn' ? 'অ্যাকাউন্ট থেকে লগ আউট করুন' : 'Sign Out of Account'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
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
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  avatarBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.mintBg,
    borderColor: COLORS.mint,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  avatarText: {
    color: COLORS.mint,
    fontSize: 16,
    fontWeight: '800',
  },
  profileTextContainer: {
    flex: 1,
  },
  profileDetailsCard: {
    backgroundColor: COLORS.card,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    marginBottom: 18,
  },
  profileDetailRow: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.cardHeader,
    paddingVertical: 11,
  },
  profileDetailLastRow: { borderBottomWidth: 0 },
  profileDetailLabel: {
    fontSize: 10,
    color: COLORS.textMuted,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  profileDetailValue: { fontSize: 13, color: COLORS.textPrimary, marginTop: 3 },
  userName: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  userEmail: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textSecondary,
    letterSpacing: 0.8,
    marginBottom: 10,
    marginTop: 10,
  },
  langSelectorRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  langBtn: {
    width: '48%',
    backgroundColor: COLORS.card,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  activeLangBtn: {
    borderColor: COLORS.mint,
    backgroundColor: COLORS.mintBg,
  },
  langBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  activeLangBtnText: {
    color: COLORS.mint,
    fontWeight: '800',
  },
  cardBox: {
    backgroundColor: COLORS.card,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
  },
  switchInfo: {
    flex: 1,
    marginRight: 10,
  },
  switchTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  switchSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  rowDivider: {
    height: 1,
    backgroundColor: COLORS.cardHeader,
  },
  preferenceLoader: {
    marginBottom: 12,
  },
  linkedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    marginBottom: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  watchIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.mintBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  watchIcon: {
    fontSize: 16,
  },
  linkedInfo: {
    flex: 1,
  },
  linkedName: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  linkedDetail: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  chevron: {
    fontSize: 20,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  signOutBtn: {
    backgroundColor: COLORS.mintBg,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 30,
  },
  signOutText: {
    color: COLORS.primary,
    fontSize: 15,
    fontWeight: '800',
  },
  testNotificationBtn: {
    backgroundColor: COLORS.mint,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 14,
  },
  testNotificationText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
});
