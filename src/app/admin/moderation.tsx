import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import { VYBE_THEME } from '../../constants/vybeTheme';

export default function AdminModerationScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [tab, setTab] = useState<'reports' | 'tickets'>('reports');
  const [reports, setReports] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);

  const loadQueue = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }

      const { data: roleRow } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id)
        .maybeSingle();

      const isMod = roleRow?.role === 'admin' || roleRow?.role === 'moderator';
      setAuthorized(isMod);

      if (!isMod) return;

      const [repRes, tickRes] = await Promise.all([
        supabase.from('reports').select('*').order('created_at', { ascending: false }).limit(50),
        supabase.from('support_tickets').select('*').order('created_at', { ascending: false }).limit(50),
      ]);

      setReports(repRes.data || []);
      setTickets(tickRes.data || []);
    } catch (err: any) {
      Alert.alert('Moderation error', err?.message || 'Could not load moderation queue.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const updateReportStatus = async (id: string, status: 'reviewed' | 'resolved') => {
    const { error } = await supabase.from('reports').update({ status }).eq('id', id);
    if (error) {
      Alert.alert('Update failed', error.message);
      return;
    }
    setReports((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
  };

  const updateTicketStatus = async (id: string, status: 'in_progress' | 'resolved') => {
    const { error } = await supabase.from('support_tickets').update({ status }).eq('id', id);
    if (error) {
      Alert.alert('Update failed', error.message);
      return;
    }
    setTickets((prev) => prev.map((t) => (t.id === id ? { ...t, status } : t)));
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={VYBE_THEME.colors.accent} size="large" />
      </View>
    );
  }

  if (!authorized) {
    return (
      <View style={[styles.container, styles.center]}>
        <Ionicons name="shield-outline" size={44} color={VYBE_THEME.colors.danger} />
        <Text style={styles.deniedTitle}>Access restricted</Text>
        <Text style={styles.deniedText}>Admin or moderator role required.</Text>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backBtnText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: 48 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadQueue();
          }}
          tintColor={VYBE_THEME.colors.accent}
        />
      }
    >
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={24} color={VYBE_THEME.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Moderation</Text>
        <View style={{ width: 32 }} />
      </View>

      <View style={styles.tabs}>
        {(['reports', 'tickets'] as const).map((t) => (
          <TouchableOpacity
            key={t}
            style={[styles.tabPill, tab === t && styles.tabPillActive]}
            onPress={() => setTab(t)}
          >
            <Text style={[styles.tabText, tab === t && { color: '#000000' }]}>
              {t === 'reports' ? `Reports (${reports.length})` : `Tickets (${tickets.length})`}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {tab === 'reports' &&
        reports.map((r) => (
          <View key={r.id} style={styles.card}>
            <View style={styles.cardTop}>
              <Text style={styles.cardTag}>{String(r.target_type || 'item').toUpperCase()}</Text>
              <Text style={styles.status}>{String(r.status || 'open').toUpperCase()}</Text>
            </View>
            <Text style={styles.cardBody}>{r.reason}</Text>
            <View style={styles.actions}>
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => updateReportStatus(r.id, 'reviewed')}
              >
                <Text style={styles.secondaryText}>Mark Reviewed</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => updateReportStatus(r.id, 'resolved')}
              >
                <Text style={styles.primaryText}>Resolve</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

      {tab === 'tickets' &&
        tickets.map((t) => (
          <View key={t.id} style={styles.card}>
            <View style={styles.cardTop}>
              <Text style={styles.cardTag}>{t.subject}</Text>
              <Text style={styles.status}>{String(t.status || 'open').toUpperCase()}</Text>
            </View>
            <Text style={styles.cardBody}>{t.message}</Text>
            <View style={styles.actions}>
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => updateTicketStatus(t.id, 'in_progress')}
              >
                <Text style={styles.secondaryText}>In Progress</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => updateTicketStatus(t.id, 'resolved')}
              >
                <Text style={styles.primaryText}>Resolve</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: VYBE_THEME.colors.bg },
  center: { justifyContent: 'center', alignItems: 'center', gap: 10 },
  deniedTitle: { color: VYBE_THEME.colors.text, fontSize: 18, fontWeight: '800' },
  deniedText: { color: VYBE_THEME.colors.textSecondary, fontSize: 14 },
  backBtn: {
    marginTop: 8,
    backgroundColor: VYBE_THEME.colors.surfaceElevated,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },
  backBtnText: { color: VYBE_THEME.colors.text, fontWeight: '700' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 50,
    paddingHorizontal: 14,
    paddingBottom: 12,
    backgroundColor: VYBE_THEME.colors.surfaceElevated,
    borderBottomWidth: 1,
    borderBottomColor: VYBE_THEME.colors.border,
  },
  headerTitle: { color: VYBE_THEME.colors.text, fontSize: 17, fontWeight: '700' },
  iconBtn: { padding: 4 },
  tabs: { flexDirection: 'row', gap: 8, padding: 16 },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: VYBE_THEME.colors.surface,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
  },
  tabPillActive: { backgroundColor: VYBE_THEME.colors.accent, borderColor: VYBE_THEME.colors.accent },
  tabText: { color: VYBE_THEME.colors.text, fontSize: 13, fontWeight: '700' },
  card: {
    marginHorizontal: 16,
    marginBottom: 12,
    backgroundColor: VYBE_THEME.colors.surface,
    borderRadius: VYBE_THEME.radii.card,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    padding: 14,
    gap: 10,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTag: { color: VYBE_THEME.colors.accent, fontSize: 12, fontWeight: '800' },
  status: { color: VYBE_THEME.colors.textSecondary, fontSize: 11, fontWeight: '700' },
  cardBody: { color: VYBE_THEME.colors.text, fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  secondaryText: { color: VYBE_THEME.colors.text, fontSize: 12, fontWeight: '700' },
  primaryBtn: {
    backgroundColor: VYBE_THEME.colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  primaryText: { color: '#000000', fontSize: 12, fontWeight: '800' },
});