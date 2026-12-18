import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Switch,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';
import { deleteMyAccount, unblockUser } from '../../lib/safety';

const CALL_MODES: Array<'everyone' | 'matches' | 'nobody'> = [
  'everyone',
  'matches',
  'nobody',
];

export default function SafetyScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);

  const [isPrivate, setIsPrivate] = useState(false);
  const [allowCallsFrom, setAllowCallsFrom] = useState<'everyone' | 'matches' | 'nobody'>('matches');
  const [blockedUsers, setBlockedUsers] = useState<any[]>([]);

  const loadSafety = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }
      setUserId(user.id);

      const [{ data: profile }, { data: blocks }] = await Promise.all([
        supabase
          .from('profiles')
          .select('is_private, allow_calls_from')
          .eq('id', user.id)
          .maybeSingle(),
        supabase
          .from('blocks')
          .select('blocked_id, created_at')
          .eq('blocker_id', user.id)
          .order('created_at', { ascending: false }),
      ]);

      if (profile) {
        setIsPrivate(Boolean(profile.is_private));
        if (
          profile.allow_calls_from === 'everyone' ||
          profile.allow_calls_from === 'matches' ||
          profile.allow_calls_from === 'nobody'
        ) {
          setAllowCallsFrom(profile.allow_calls_from);
        }
      }

      const ids = (blocks || []).map((b) => b.blocked_id);
      if (ids.length > 0) {
        const { data: profs } = await supabase
          .from('profiles')
          .select('id, username, display_name')
          .in('id', ids);
        const map = new Map((profs || []).map((p) => [p.id, p]));
        setBlockedUsers(
          (blocks || []).map((b) => ({
            ...b,
            profile: map.get(b.blocked_id) || null,
          }))
        );
      } else {
        setBlockedUsers([]);
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not load safety controls.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSafety();
  }, [loadSafety]);

  const savePrivacy = async (
    nextPrivate = isPrivate,
    nextCallMode = allowCallsFrom
  ) => {
    if (!userId) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          is_private: nextPrivate,
          allow_calls_from: nextCallMode,
          updated_at: new Date().toISOString(),
        })
        .eq('id', userId);
      if (error) throw error;
    } catch (err: any) {
      Alert.alert('Save failed', err?.message || 'Could not update privacy settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleUnblock = async (blockedId: string) => {
    if (!userId) return;
    try {
      await unblockUser(userId, blockedId);
      await loadSafety();
    } catch (err: any) {
      Alert.alert('Unblock failed', err?.message || 'Try again.');
    }
  };

  const confirmDeleteAccount = () => {
    if (!userId) return;
    Alert.alert(
      'Delete Account',
      'This removes your profile, uploaded media, and signs you out. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Forever',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              await deleteMyAccount(userId);
              router.replace('/auth');
            } catch (err: any) {
              Alert.alert('Deletion failed', err?.message || 'Try again.');
            } finally {
              setDeleting(false);
            }
          },
        },
      ]
    );
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color="#1DB954" size="large" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.header}>Safety & Privacy</Text>
      <Text style={styles.subHeader}>
        Control who sees your profile, calls you, and manage blocked accounts.
      </Text>

      <View style={styles.card}>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>Private Profile</Text>
            <Text style={styles.cardDesc}>Limit full bio visibility to accepted connections</Text>
          </View>
          <Switch
            value={isPrivate}
            disabled={saving}
            onValueChange={(val) => {
              setIsPrivate(val);
              savePrivacy(val, allowCallsFrom);
            }}
          />
        </View>

        <Text style={[styles.cardTitle, { marginTop: 14, marginBottom: 8 }]}>
          Who Can Call You
        </Text>
        <View style={styles.callRow}>
          {CALL_MODES.map((mode) => {
            const active = allowCallsFrom === mode;
            return (
              <TouchableOpacity
                key={mode}
                style={[styles.modeChip, active && styles.modeChipActive]}
                disabled={saving}
                onPress={() => {
                  setAllowCallsFrom(mode);
                  savePrivacy(isPrivate, mode);
                }}
              >
                <Text style={[styles.modeText, active && styles.modeTextActive]}>
                  {mode}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <Text style={styles.sectionTitle}>Blocked Users ({blockedUsers.length})</Text>
      <View style={styles.card}>
        {blockedUsers.length === 0 ? (
          <Text style={styles.emptyText}>No blocked users.</Text>
        ) : (
          blockedUsers.map((b) => (
            <View key={b.blocked_id} style={styles.blockRow}>
              <Text style={styles.blockName}>
                @{b.profile?.username || b.blocked_id.slice(0, 8)}
              </Text>
              <TouchableOpacity
                style={styles.unblockBtn}
                onPress={() => handleUnblock(b.blocked_id)}
              >
                <Text style={styles.unblockText}>Unblock</Text>
              </TouchableOpacity>
            </View>
          ))
        )}
      </View>

      <Text style={styles.sectionTitle}>Danger Zone</Text>
      <TouchableOpacity
        style={styles.deleteBtn}
        onPress={confirmDeleteAccount}
        disabled={deleting}
      >
        <Ionicons name="trash-outline" size={18} color="#EF4444" />
        <Text style={styles.deleteText}>
          {deleting ? 'Deleting Account...' : 'Delete My Account'}
        </Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0F' },
  center: { justifyContent: 'center', alignItems: 'center' },
  content: { padding: 20, paddingTop: 58, paddingBottom: 48 },
  header: { color: '#FFFFFF', fontSize: 28, fontWeight: '900' },
  subHeader: { color: '#A1A1AA', fontSize: 13, marginTop: 4, marginBottom: 20 },
  card: {
    backgroundColor: '#18181B',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  cardDesc: { color: '#A1A1AA', fontSize: 12, marginTop: 2 },
  callRow: { flexDirection: 'row', gap: 8 },
  modeChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#27272A',
    backgroundColor: '#0D0D0F',
    alignItems: 'center',
  },
  modeChipActive: { borderColor: '#1DB954', backgroundColor: '#14231A' },
  modeText: { color: '#A1A1AA', fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
  modeTextActive: { color: '#1DB954' },
  sectionTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', marginTop: 24, marginBottom: 10 },
  emptyText: { color: '#71717A', fontSize: 13 },
  blockRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#27272A',
  },
  blockName: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  unblockBtn: {
    borderWidth: 1,
    borderColor: '#1DB954',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  unblockText: { color: '#1DB954', fontSize: 12, fontWeight: '700' },
  deleteBtn: {
    flexDirection: 'row',
    gap: 8,
    borderWidth: 1,
    borderColor: '#EF4444',
    backgroundColor: '#2A1215',
    padding: 15,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteText: { color: '#EF4444', fontWeight: '800', fontSize: 15 },
});