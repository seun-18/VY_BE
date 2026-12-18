import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Image,
  RefreshControl,
  Alert,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';
import { getBlockedUserIds } from '../../lib/safety';
import { VYBE_THEME } from '../constants/vybeTheme';

type ThreadItem = {
  requestId: string;
  otherUserId: string;
  status: 'pending' | 'accepted' | 'declined';
  isIncomingPending: boolean;
  preview: string;
  updatedAt: string;
  profile: {
    display_name?: string;
    username?: string;
    avatar_url?: string | null;
  } | null;
};

export default function InboxScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const [threads, setThreads] = useState<ThreadItem[]>([]);

  const loadInbox = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }
      setUserId(user.id);

      const blockedSet = await getBlockedUserIds(user.id);

      const { data: reqs, error } = await supabase
        .from('connection_requests')
        .select('*')
        .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`)
        .order('created_at', { ascending: false });
      if (error) throw error;

      const visibleReqs = (reqs || []).filter((r) => {
        const otherId = r.sender_id === user.id ? r.receiver_id : r.sender_id;
        return !blockedSet.has(otherId);
      });

      const requestIds = visibleReqs.map((r) => r.id);
      const otherIds = Array.from(
        new Set(
          visibleReqs.map((r) => (r.sender_id === user.id ? r.receiver_id : r.sender_id))
        )
      );

      const [profilesRes, messagesRes] = await Promise.all([
        otherIds.length
          ? supabase
              .from('profiles')
              .select('id, display_name, username, avatar_url')
              .in('id', otherIds)
          : Promise.resolve({ data: [] as any[] }),
        requestIds.length
          ? supabase
              .from('messages')
              .select('request_id, content, created_at')
              .in('request_id', requestIds)
              .order('created_at', { ascending: false })
          : Promise.resolve({ data: [] as any[] }),
      ]);

      const pMap = new Map((profilesRes.data || []).map((p) => [p.id, p]));
      const latestMsgMap = new Map<string, { content: string; created_at: string }>();
      (messagesRes.data || []).forEach((m) => {
        if (!latestMsgMap.has(m.request_id)) {
          latestMsgMap.set(m.request_id, { content: m.content, created_at: m.created_at });
        }
      });

      const items: ThreadItem[] = visibleReqs.map((r) => {
        const otherId = r.sender_id === user.id ? r.receiver_id : r.sender_id;
        const latest = latestMsgMap.get(r.id);
        return {
          requestId: r.id,
          otherUserId: otherId,
          status: r.status,
          isIncomingPending: r.status === 'pending' && r.receiver_id === user.id,
          preview: latest?.content || r.first_message || 'Vibe request',
          updatedAt: latest?.created_at || r.created_at,
          profile: pMap.get(otherId) || null,
        };
      });

      setThreads(items);
    } catch (err: any) {
      Alert.alert('Inbox error', err?.message || 'Could not load chats.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadInbox();
  }, [loadInbox]);

  useEffect(() => {
    if (!userId) return;
    const ch = supabase.channel('vybe-presence');
    const syncOnline = () => {
      const state = ch.presenceState() as Record<string, any[]>;
      setOnlineIds(new Set(Object.keys(state)));
    };
    ch.on('presence', { event: 'sync' }, syncOnline).subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [userId]);

  const formatTime = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={VYBE_THEME.colors.accent} size="large" />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadInbox();
          }}
          tintColor={VYBE_THEME.colors.accent}
        />
      }
    >
      <View style={styles.headerRow}>
        <Text style={styles.header}>Chats</Text>
        <TouchableOpacity style={styles.iconBtn} onPress={() => router.push('/search')}>
          <Ionicons name="search" size={18} color={VYBE_THEME.colors.text} />
        </TouchableOpacity>
      </View>

      {threads.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons name="chatbubble-ellipses-outline" size={32} color={VYBE_THEME.colors.textMuted} />
          <Text style={styles.emptyTitle}>No conversations yet</Text>
          <Text style={styles.emptySub}>Send a 1-message vibe request from Matches to start.</Text>
          <TouchableOpacity style={styles.ctaBtn} onPress={() => router.push('/matches')}>
            <Text style={styles.ctaText}>Find Vibes</Text>
          </TouchableOpacity>
        </View>
      ) : (
        threads.map((t) => {
          const name = t.profile?.display_name || t.profile?.username || 'VYBE Member';
          const isOnline = onlineIds.has(t.otherUserId);

          return (
            <TouchableOpacity
              key={t.requestId}
              style={styles.rowCard}
              onPress={() => router.push(`/chat/${t.otherUserId}`)}
              activeOpacity={0.82}
            >
              <View style={styles.avatarWrap}>
                {t.profile?.avatar_url ? (
                  <Image source={{ uri: t.profile.avatar_url }} style={styles.avatar} />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Text style={styles.avatarInitial}>{name[0]?.toUpperCase() || 'V'}</Text>
                  </View>
                )}
                {isOnline && <View style={styles.onlineDot} />}
              </View>

              <View style={styles.middle}>
                <View style={styles.topLine}>
                  <Text style={styles.name} numberOfLines={1}>{name}</Text>
                  <Text style={styles.time}>{formatTime(t.updatedAt)}</Text>
                </View>
                <Text style={styles.preview} numberOfLines={1}>{t.preview}</Text>
              </View>

              {t.isIncomingPending ? (
                <View style={styles.badgePending}>
                  <Text style={styles.badgePendingText}>Request</Text>
                </View>
              ) : t.status === 'accepted' ? (
                <Ionicons name="chevron-forward" size={18} color={VYBE_THEME.colors.textMuted} />
              ) : null}
            </TouchableOpacity>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: VYBE_THEME.colors.bg },
  center: { justifyContent: 'center', alignItems: 'center' },
  content: { padding: VYBE_THEME.spacing.screenX, paddingTop: 58, paddingBottom: 48 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  header: { color: VYBE_THEME.colors.text, fontSize: 28, fontWeight: '900' },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: VYBE_THEME.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCard: {
    backgroundColor: VYBE_THEME.colors.surface,
    borderRadius: VYBE_THEME.radii.card,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    padding: 28,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: { color: VYBE_THEME.colors.text, fontSize: 16, fontWeight: '800' },
  emptySub: { color: VYBE_THEME.colors.textMuted, fontSize: 13, textAlign: 'center' },
  ctaBtn: { marginTop: 8, backgroundColor: VYBE_THEME.colors.accent, paddingHorizontal: 20, paddingVertical: 11, borderRadius: 999 },
  ctaText: { color: '#000000', fontWeight: '800', fontSize: 13 },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: VYBE_THEME.colors.surface,
    borderRadius: VYBE_THEME.radii.card,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    padding: 12,
    marginBottom: 10,
  },
  avatarWrap: { position: 'relative' },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#27272A' },
  avatarFallback: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: VYBE_THEME.colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: { color: '#FFFFFF', fontWeight: '800', fontSize: 19 },
  onlineDot: {
    position: 'absolute',
    right: 1,
    bottom: 1,
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: VYBE_THEME.colors.waTeal,
    borderWidth: 2,
    borderColor: VYBE_THEME.colors.surface,
  },
  middle: { flex: 1 },
  topLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 },
  name: { color: VYBE_THEME.colors.text, fontSize: 15, fontWeight: '800', flex: 1, marginRight: 8 },
  time: { color: VYBE_THEME.colors.textMuted, fontSize: 11 },
  preview: { color: VYBE_THEME.colors.textMuted, fontSize: 13 },
  badgePending: {
    backgroundColor: '#12261B',
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.accent,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
  },
  badgePendingText: { color: VYBE_THEME.colors.accent, fontSize: 11, fontWeight: '800' },
});