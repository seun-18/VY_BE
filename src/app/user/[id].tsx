import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Image,
  Alert,
} from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import SafetyModal from '../../components/SafetyModal';

const WA = {
  bg: '#0B141A',
  surface: '#111B21',
  surfaceAlt: '#202C33',
  accent: '#00A884',
  text: '#E9EDEF',
  muted: '#8696A0',
  border: '#222E35',
  danger: '#EF4444',
};

export default function UserProfileScreen() {
  const { id: targetId } = useLocalSearchParams<{ id: string }>();
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<any>(null);
  const [postCount, setPostCount] = useState(0);
  const [storyCount, setStoryCount] = useState(0);
  const [safetyOpen, setSafetyOpen] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!targetId) return;
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }
      setUserId(user.id);

      const [profRes, postsRes, storiesRes] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', targetId).single(),
        supabase
          .from('lifestyle_posts')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', targetId),
        supabase
          .from('stories')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', targetId)
          .gt('expires_at', new Date().toISOString()),
      ]);

      if (profRes.error) throw profRes.error;
      setProfile(profRes.data);
      setPostCount(postsRes.count || 0);
      setStoryCount(storiesRes.count || 0);
    } catch (err: any) {
      Alert.alert('Profile error', err?.message || 'Could not load profile.');
    } finally {
      setLoading(false);
    }
  }, [targetId]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={WA.accent} size="large" />
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={[styles.container, styles.center]}>
        <Text style={{ color: WA.muted, fontSize: 15 }}>Profile not found.</Text>
        <TouchableOpacity style={styles.backFallback} onPress={() => router.back()}>
          <Text style={{ color: WA.accent, fontWeight: '700' }}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isMe = userId === profile.id;
  const displayName = profile.display_name || profile.username || 'VYBE Member';
  const tags: string[] = [
    ...(Array.isArray(profile.vibe_tags) ? profile.vibe_tags : []),
    ...(Array.isArray(profile.interests) ? profile.interests : []),
    ...(Array.isArray(profile.game_tags) ? profile.game_tags : []),
  ];

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 48 }}>
      {/* WhatsApp Top Nav */}
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={24} color={WA.text} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Contact info</Text>
        {!isMe ? (
          <TouchableOpacity onPress={() => setSafetyOpen(true)} style={styles.iconBtn}>
            <Ionicons name="ellipsis-vertical" size={20} color={WA.text} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 32 }} />
        )}
      </View>

      {/* Hero Avatar Card */}
      <View style={styles.heroCard}>
        {profile.avatar_url ? (
          <Image source={{ uri: profile.avatar_url }} style={styles.heroAvatar} />
        ) : (
          <View style={styles.heroFallback}>
            <Text style={styles.heroInitial}>{displayName[0]?.toUpperCase() || 'V'}</Text>
          </View>
        )}
        <Text style={styles.displayName}>{displayName}</Text>
        <Text style={styles.handle}>@{profile.username || 'vyber'}</Text>

        {/* Quick Actions (Message / Audio / Video) */}
        {!isMe && (
          <View style={styles.quickRow}>
            <TouchableOpacity
              style={styles.quickBtn}
              onPress={() => router.push(`/chat/${profile.id}`)}
            >
              <Ionicons name="chatbubble-ellipses" size={22} color={WA.accent} />
              <Text style={styles.quickLabel}>Message</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.quickBtn}
              onPress={() => router.push(`/chat/${profile.id}`)}
            >
              <Ionicons name="call" size={22} color={WA.accent} />
              <Text style={styles.quickLabel}>Audio</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.quickBtn}
              onPress={() => router.push(`/chat/${profile.id}`)}
            >
              <Ionicons name="videocam" size={22} color={WA.accent} />
              <Text style={styles.quickLabel}>Video</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* About / Bio */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>About</Text>
        <Text style={styles.sectionValue}>
          {profile.bio || 'Hey there! I am using VYBE.'}
        </Text>
      </View>

      {/* Now Playing */}
      {profile.now_playing_track ? (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Now Playing</Text>
          <View style={styles.musicRow}>
            <Ionicons name="musical-notes" size={18} color={WA.accent} />
            <Text style={styles.sectionValue}>
              {profile.now_playing_track}
              {profile.now_playing_artist ? ` · ${profile.now_playing_artist}` : ''}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Media & Activity Counts */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Posts & Active Stories</Text>
        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <Text style={styles.statNum}>{postCount}</Text>
            <Text style={styles.statCaption}>Posts</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statNum}>{storyCount}</Text>
            <Text style={styles.statCaption}>24h Stories</Text>
          </View>
          {profile.age ? (
            <View style={styles.statBox}>
              <Text style={styles.statNum}>{profile.age}</Text>
              <Text style={styles.statCaption}>Age</Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Vibe Tags */}
      {tags.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Vibes & Interests</Text>
          <View style={styles.tagWrap}>
            {Array.from(new Set(tags)).slice(0, 12).map((tag) => (
              <View key={tag} style={styles.tagPill}>
                <Text style={styles.tagText}>#{tag}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Safety Actions */}
      {!isMe && (
        <View style={styles.section}>
          <TouchableOpacity style={styles.dangerRow} onPress={() => setSafetyOpen(true)}>
            <Ionicons name="ban-outline" size={20} color={WA.danger} />
            <Text style={styles.dangerText}>Block or report {displayName}</Text>
          </TouchableOpacity>
        </View>
      )}

      <SafetyModal
        visible={safetyOpen}
        onClose={() => setSafetyOpen(false)}
        reporterId={userId}
        targetType="user"
        targetId={profile.id}
        targetUserId={profile.id}
        targetLabel={`@${profile.username || displayName}`}
        onBlocked={() => router.replace('/inbox')}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: WA.bg },
  center: { justifyContent: 'center', alignItems: 'center' },
  backFallback: { marginTop: 14, padding: 10 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 50,
    paddingHorizontal: 14,
    paddingBottom: 12,
    backgroundColor: WA.surfaceAlt,
  },
  topTitle: { color: WA.text, fontSize: 18, fontWeight: '700' },
  iconBtn: { padding: 4 },
  heroCard: {
    backgroundColor: WA.surface,
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
    borderBottomWidth: 8,
    borderBottomColor: WA.bg,
  },
  heroAvatar: { width: 120, height: 120, borderRadius: 60, marginBottom: 14 },
  heroFallback: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: WA.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  heroInitial: { color: WA.text, fontSize: 44, fontWeight: '800' },
  displayName: { color: WA.text, fontSize: 22, fontWeight: '800' },
  handle: { color: WA.muted, fontSize: 14, marginTop: 2 },
  quickRow: {
    flexDirection: 'row',
    gap: 14,
    marginTop: 20,
    width: '100%',
    justifyContent: 'center',
  },
  quickBtn: {
    flex: 1,
    maxWidth: 104,
    backgroundColor: WA.surfaceAlt,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: WA.border,
  },
  quickLabel: { color: WA.accent, fontSize: 12, fontWeight: '700' },
  section: {
    backgroundColor: WA.surface,
    padding: 16,
    marginTop: 10,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: WA.border,
  },
  sectionLabel: { color: WA.accent, fontSize: 12, fontWeight: '700', marginBottom: 6 },
  sectionValue: { color: WA.text, fontSize: 15, lineHeight: 22 },
  musicRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statsRow: { flexDirection: 'row', gap: 12, marginTop: 4 },
  statBox: {
    flex: 1,
    backgroundColor: WA.surfaceAlt,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
  },
  statNum: { color: WA.text, fontSize: 18, fontWeight: '800' },
  statCaption: { color: WA.muted, fontSize: 12, marginTop: 2 },
  tagWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  tagPill: {
    backgroundColor: WA.surfaceAlt,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  tagText: { color: WA.text, fontSize: 12, fontWeight: '600' },
  dangerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  dangerText: { color: WA.danger, fontSize: 15, fontWeight: '700' },
});