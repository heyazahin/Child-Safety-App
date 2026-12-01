import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Modal, Platform, Pressable, ScrollView,
  StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import TopHeader from '../../components/TopHeader';
import { getAllUsers, getAllChildren, assignChildToGuardian } from '../../services/api';
import { COLORS } from '../../theme';

export default function UsersListScreen() {
  const [users, setUsers]               = useState([]);
  const [children, setChildren]         = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  const [assigning, setAssigning]       = useState(false);
  const [showAssign, setShowAssign]     = useState(false);
  const [assignStatus, setAssignStatus] = useState(null);

  const load = async () => {
    try {
      const [u, c] = await Promise.all([getAllUsers(), getAllChildren()]);
      setUsers(u);
      setChildren(c);
      return { users: u, children: c };
    } catch (err) {
      console.error('Could not load users/children:', err);
      return { users: [], children: [] };
    }
  };

  useEffect(() => { load(); }, []);

  const getInitials = (name, email) => {
    const target = name || email || 'U';
    return target.split(' ').map(p => p[0]).join('').toUpperCase().slice(0, 2);
  };

  const renderProfileField = (label, value) => (
    <View style={styles.profileField} key={label}>
      <Text style={styles.profileLabel}>{label}</Text>
      <Text style={styles.profileValue}>{value || 'Not provided'}</Text>
    </View>
  );

  // Resolve linked child object from either user.linkedChildId or child.linkedGuardianIds
  const getLinkedChild = (user) => {
    if (!user) return null;
    const byId = user.linkedChildId
      ? children.find(c => String(c._id) === String(user.linkedChildId))
      : null;
    if (byId) return byId;
    return children.find(c =>
      Array.isArray(c.linkedGuardianIds) &&
      c.linkedGuardianIds.some(g => String(g?._id || g) === String(user._id))
    ) || null;
  };

  const linkedChildName = (user) => {
    const child = getLinkedChild(user);
    return child?.name || (user?.linkedChildId ? String(user.linkedChildId) : null);
  };

  const openUserModal = (user) => {
    setAssignStatus(null);
    setShowAssign(false);
    setSelectedUser(user);
    if (children.length === 0) load();
  };

  const closeUserModal = () => {
    setSelectedUser(null);
    setShowAssign(false);
    setAssignStatus(null);
  };

  const handleAssign = async (childId) => {
    if (!selectedUser || assigning) return;
    setAssigning(true);
    setAssignStatus(null);
    try {
      const res = await assignChildToGuardian(selectedUser._id, childId);
      const { users: freshUsers } = await load();
      const updatedUser = freshUsers.find(u => String(u._id) === String(selectedUser._id))
        || { ...selectedUser, linkedChildId: childId };
      setSelectedUser(updatedUser);
      setShowAssign(false);
      const msg = res?.message || (childId ? 'Child assigned successfully.' : 'Guardian unassigned.');
      setAssignStatus({ type: 'success', text: `✅ ${msg}` });
      if (Platform.OS !== 'web') {
        Alert.alert('✅ Success', msg);
      }
    } catch (e) {
      const errMsg = e.response?.data?.error || e.message || 'Failed to assign child.';
      setAssignStatus({ type: 'error', text: `❌ ${errMsg}` });
      if (Platform.OS !== 'web') {
        Alert.alert('Error', errMsg);
      }
    } finally {
      setAssigning(false);
    }
  };

  const selectedLinkedChild = getLinkedChild(selectedUser);

  return (
    <View style={styles.screen}>
      <TopHeader title="USERS DIRECTORY" subtitle="Tap a guardian to view or assign child" />

      <FlatList
        contentContainerStyle={styles.container}
        data={users}
        keyExtractor={(item) => item._id}
        renderItem={({ item }) => {
          const childName = linkedChildName(item);
          return (
            <TouchableOpacity
              style={styles.card}
              onPress={() => openUserModal(item)}
              accessibilityRole="button"
            >
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{getInitials(item.name, item.email)}</Text>
              </View>
              <View style={styles.info}>
                <Text style={styles.userName}>{(item.name || item.email.split('@')[0]).toUpperCase()}</Text>
                <Text style={styles.userEmail}>{item.email} {item.phone ? `· ${item.phone}` : ''}</Text>
                {item.role === 'guardian' && (
                  <Text style={[styles.tapHint, childName ? styles.linkedHint : styles.unlinkHint]}>
                    {childName ? `🔗 Linked to: ${childName}` : '⚠️ No child linked — tap to assign'}
                  </Text>
                )}
              </View>
              <View style={[styles.roleBadge, item.role === 'admin' ? styles.adminBadge : styles.guardianBadge]}>
                <Text style={[styles.roleText, item.role === 'admin' ? styles.adminRoleText : styles.guardianRoleText]}>
                  {item.role?.toUpperCase()}
                </Text>
              </View>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={<Text style={styles.emptyText}>No users found.</Text>}
      />

      {/* ── Profile + Assign Modal ── */}
      <Modal
        visible={!!selectedUser}
        animationType="slide"
        transparent
        onRequestClose={closeUserModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.avatarLarge}>
                <Text style={styles.avatarText}>{getInitials(selectedUser?.name, selectedUser?.email)}</Text>
              </View>
              <View style={styles.modalHeading}>
                <Text style={styles.modalTitle}>{selectedUser?.name || 'User profile'}</Text>
                <Text style={styles.modalSubtitle}>{selectedUser?.role?.toUpperCase()}</Text>
              </View>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled>
              {renderProfileField('Email', selectedUser?.email)}
              {renderProfileField('Phone', selectedUser?.phone)}
              {selectedUser?.role === 'guardian' && (
                <>
                  {renderProfileField('Relationship to child', selectedUser?.relationship)}
                  {renderProfileField('Emergency contact', selectedUser?.emergencyContactName)}
                  {renderProfileField('Emergency contact phone', selectedUser?.emergencyContactPhone)}
                  {renderProfileField('Registered location', selectedUser?.homeAddress)}
                  {selectedUser?.homeLocation?.lat != null && selectedUser?.homeLocation?.lng != null &&
                    renderProfileField('Location coordinates', `${selectedUser.homeLocation.lat}, ${selectedUser.homeLocation.lng}`)}
                  {renderProfileField('Consent', selectedUser?.consentGiven ? 'Given' : 'Not recorded')}
                  {renderProfileField('Consent date', selectedUser?.consentGivenAt ? new Date(selectedUser.consentGivenAt).toLocaleDateString() : null)}

                  {/* ── Linked child + assign button ── */}
                  <View style={styles.profileField}>
                    <Text style={styles.profileLabel}>Linked Child</Text>
                    <Text style={[styles.profileValue, { color: selectedLinkedChild ? COLORS.mint : COLORS.distress }]}>
                      {selectedLinkedChild?.name || 'None — assign below'}
                    </Text>
                  </View>

                  {assignStatus && (
                    <View style={[
                      styles.statusBox,
                      assignStatus.type === 'error' ? styles.statusBoxError : styles.statusBoxSuccess
                    ]}>
                      <Text style={assignStatus.type === 'error' ? styles.statusTextError : styles.statusTextSuccess}>
                        {assignStatus.text}
                      </Text>
                    </View>
                  )}

                  <Pressable
                    style={({ pressed }) => [styles.assignBtn, pressed && { opacity: 0.75 }]}
                    onPress={() => setShowAssign(prev => !prev)}
                    accessibilityRole="button"
                  >
                    <Text style={styles.assignBtnText}>
                      {showAssign ? '▲ Hide children' : '🔗 Assign / Change Child'}
                    </Text>
                  </Pressable>

                  {showAssign && (
                    <View style={styles.childList}>
                      {/* Unassign option */}
                      <Pressable
                        style={({ pressed }) => [
                          styles.childRow,
                          styles.unassignRow,
                          pressed && { opacity: 0.75 },
                        ]}
                        onPress={() => handleAssign(null)}
                        disabled={assigning}
                        accessibilityRole="button"
                      >
                        <Text style={styles.unassignText}>✕  Remove link (unassign)</Text>
                      </Pressable>

                      {children.length === 0 ? (
                        <View style={styles.childRow}>
                          <Text style={styles.emptyChildText}>No children profiles found.</Text>
                        </View>
                      ) : (
                        children.map(child => {
                          const isLinked = selectedLinkedChild
                            ? String(selectedLinkedChild._id) === String(child._id)
                            : false;
                          return (
                            <Pressable
                              key={child._id}
                              style={({ pressed }) => [
                                styles.childRow,
                                isLinked && styles.childRowActive,
                                pressed && { opacity: 0.75 },
                              ]}
                              onPress={() => handleAssign(child._id)}
                              disabled={assigning}
                              accessibilityRole="button"
                            >
                              <Text style={[styles.childRowText, isLinked && styles.childRowTextActive]}>
                                {isLinked ? '✓ ' : ''}{child.name}
                                {child.age ? `  (Age ${child.age})` : ''}
                              </Text>
                            </Pressable>
                          );
                        })
                      )}
                      {assigning && <ActivityIndicator color={COLORS.mint} style={{ marginVertical: 8 }} />}
                    </View>
                  )}
                </>
              )}
            </ScrollView>

            <Pressable
              style={({ pressed }) => [styles.closeButton, pressed && { opacity: 0.8 }]}
              onPress={closeUserModal}
              accessibilityRole="button"
            >
              <Text style={styles.closeButtonText}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  container: { padding: 16 },
  card: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: COLORS.card, borderColor: COLORS.border,
    borderWidth: 1, borderRadius: 8, padding: 12, marginBottom: 8,
  },
  avatar: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: COLORS.cardHeader, borderColor: COLORS.border, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center', marginRight: 10,
  },
  avatarLarge: {
    width: 48, height: 48, borderRadius: 24,
    backgroundColor: COLORS.mintBg, alignItems: 'center', justifyContent: 'center', marginRight: 12,
  },
  avatarText: { color: COLORS.mint, fontSize: 12, fontWeight: '700' },
  info: { flex: 1 },
  userName: { fontSize: 12, fontWeight: '700', color: COLORS.textPrimary },
  userEmail: { fontFamily: COLORS.fontMono, fontSize: 9, color: COLORS.textMuted, marginTop: 2 },
  tapHint: { fontSize: 10, marginTop: 5, fontWeight: '600' },
  linkedHint: { color: COLORS.mint },
  unlinkHint: { color: COLORS.distress },
  roleBadge: { paddingHorizontal: 6, paddingVertical: 3, borderRadius: 4, borderWidth: 1 },
  guardianBadge: { backgroundColor: COLORS.mintBg, borderColor: COLORS.mint },
  adminBadge: { backgroundColor: COLORS.distressBg, borderColor: COLORS.distress },
  roleText: { fontFamily: COLORS.fontMono, fontSize: 8, fontWeight: '700' },
  guardianRoleText: { color: COLORS.mint },
  adminRoleText: { color: COLORS.distress },
  emptyText: { color: COLORS.textMuted, textAlign: 'center', marginTop: 32 },
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center', padding: 20,
  },
  modalCard: {
    maxHeight: '90%', backgroundColor: COLORS.background, borderRadius: 16, padding: 18,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  modalHeading: { flex: 1 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: COLORS.textPrimary },
  modalSubtitle: { color: COLORS.mint, fontSize: 11, fontWeight: '700', marginTop: 3 },
  profileField: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingVertical: 10 },
  profileLabel: { fontSize: 10, color: COLORS.textMuted, textTransform: 'uppercase', fontWeight: '700' },
  profileValue: { color: COLORS.textPrimary, fontSize: 14, marginTop: 3 },
  statusBox: {
    borderRadius: 8, borderWidth: 1, paddingVertical: 8, paddingHorizontal: 12, marginTop: 8,
  },
  statusBoxSuccess: { backgroundColor: COLORS.mintBg, borderColor: COLORS.mint },
  statusBoxError: { backgroundColor: COLORS.distressBg, borderColor: COLORS.distress },
  statusTextSuccess: { color: COLORS.mint, fontSize: 12, fontWeight: '700' },
  statusTextError: { color: COLORS.distress, fontSize: 12, fontWeight: '700' },
  assignBtn: {
    backgroundColor: COLORS.mintBg, borderColor: COLORS.mint, borderWidth: 1,
    borderRadius: 8, paddingVertical: 10, alignItems: 'center', marginTop: 10,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  assignBtnText: { color: COLORS.mint, fontWeight: '800', fontSize: 13 },
  childList: { marginTop: 8, borderRadius: 8, borderWidth: 1, borderColor: COLORS.border },
  childRow: {
    paddingVertical: 12, paddingHorizontal: 14,
    borderBottomWidth: 1, borderBottomColor: COLORS.border,
    backgroundColor: COLORS.card,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  childRowActive: { backgroundColor: COLORS.mintBg },
  childRowText: { fontSize: 14, color: COLORS.textPrimary, fontWeight: '600' },
  childRowTextActive: { color: COLORS.mint, fontWeight: '800' },
  emptyChildText: { fontSize: 13, color: COLORS.textMuted },
  unassignRow: { backgroundColor: COLORS.distressBg },
  unassignText: { color: COLORS.distress, fontSize: 13, fontWeight: '700' },
  closeButton: {
    backgroundColor: COLORS.mint, borderRadius: 10,
    paddingVertical: 12, alignItems: 'center', marginTop: 12,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  closeButtonText: { color: '#FFFFFF', fontWeight: '800' },
});
