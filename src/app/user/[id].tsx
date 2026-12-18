import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Image,
  Alert,
  Modal,
  Animated,
} from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import SafetyModal from '../../components/SafetyModal';
import { VYBE_THEME } from '../../constants/vybeTheme';

export default function UserProfileScreen() {
  const { id: targetId } = useLocalSearchParams<{ id: string }>();
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<any>(null);
  const [postCount, setPostCount] = useState(0);
  const [storyCount, setStoryCount] = useState(0);
  const [safetyOpen, setSafetyOpen] = useState(false);

  // Full-screen media viewer for banner & avatar
  const [viewerMedia, setViewerMedia] = useState<{ uri: string; title: string } | null>(null);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  const openViewer = (uri?: string | null, title = 'Photo') => {
    if (!uri) return;
    setViewerMedia({ uri, title });
    fadeAnim.setValue(0);
    Animated.timing(fadeAnim, { toValue: 1, duration: 220, useNativeDriver: true }).start();
  };

  const closeViewer = () => {
    Animated.timing(fadeAnim, { toValue: 0, duration: 160, useNativeDriver: true }).start(() =>
      setViewerMedia(null)
    );
  };

  const loadProfile = useCallback(async () => {
    if (!targetId) return;
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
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
        <ActivityIndicator color={VYBE_THEME.colors.accent} size="large" />
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={[styles.container, styles.center]}>
        <Ionicons name="person-circle-outline" size={48} color={VYBE_THEME.colors.textMuted} />
        <Text style={styles.emptyText}>Profile not found</Text>
      </View>
    );
  }

  const isMe = userId === profile.id;
  const displayName = profile.display_name || profile.username || 'Member';
  const bannerUrl = profile.banner_url || profile.cover_url || null;
  const tags: string[] = Array.from(
    new Set([
      ...(Array.isArray(profile.vibe_tags) ? profile.vibe_tags : []),
      ...(Array.isArray(profile.interests) ? profile.interests : []),
      ...(Array.isArray(profile.game_tags) ? profile.game_tags : []),
    ])
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 48 }}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={24} color={VYBE_THEME.colors.text} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Contact info</Text>
        {!isMe ? (
          <TouchableOpacity onPress={() => setSafetyOpen(true)} style={styles.iconBtn}>
            <Ionicons name="ellipsis-vertical" size={20} color={VYBE_THEME.colors.text} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 32 }} />
        )}
      </View>

      {/* Tappable Banner */}
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={() => openViewer(bannerUrl, `${displayName}'s banner`)}
        style={styles.bannerWrap}
      >
        {bannerUrl ? (
          <Image source={{ uri: bannerUrl }} style={styles.bannerImg} />
        ) : (
          <View style={styles.bannerFallback} />
        )}
        <View style={styles.bannerHint}>
          <Ionicons name="expand-outline" size={14} color="#FFFFFF" />
        </View>
      </TouchableOpacity>

      {/* Avatar Overlapping Banner */}
      <View style={styles.identityBlock}>
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => openViewer(profile.avatar_url, `${displayName}'s photo`)}
          style={styles.avatarRing}
        >
          {profile.avatar_url ? (
            <Image source={{ uri: profile.avatar_url }} style={styles.avatarImg} />
          ) : (
            <View style={styles.avatarFallback}>
              <Text style={styles.avatarInitial}>{displayName[0]?.toUpperCase() || 'V'}</Text>
            </View>
          )}
        </TouchableOpacity>

        <Text style={styles.displayName}>{displayName}</Text>
        <Text style={styles.handle}>@{profile.username || 'vyber'}</Text>

        {!isMe && (
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={styles.actionCard}
              onPress={() => router.push(`/chat/${profile.id}`)}
            >
              <Ionicons name="chatbubble-outline" size={20} color={VYBE_THEME.colors.accent} />
              <Text style={styles.actionLabel}>Message</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.actionCard}
              onPress={() => router.push(`/chat/${profile.id}`)}
            >
              <Ionicons name="call-outline" size={20} color={VYBE_THEME.colors.accent} />
              <Text style={styles.actionLabel}>Audio</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.actionCard}
              onPress={() => router.push(`/chat/${profile.id}`)}
            >
              <Ionicons name="videocam-outline" size={20} color={VYBE_THEME.colors.accent} />
              <Text style={styles.actionLabel}>Video</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* About */}
      <View style={styles.card}>
        <Text style={styles.cardLabel}>ABOUT</Text>
        <Text style={styles.cardBody}>{profile.bio || 'No bio added yet.'}</Text>
      </View>

      {/* Now Playing */}
      {profile.now_playing_track ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>NOW PLAYING</Text>
          <View style={styles.inlineRow}>
            <Ionicons name="musical-notes-outline" size={18} color={VYBE_THEME.colors.accent} />
            <Text style={styles.cardBody}>
              {profile.now_playing_track}
              {profile.now_playing_artist ? ` · ${profile.now_playing_artist}` : ''}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Stats */}
      <View style={styles.statsCard}>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{postCount}</Text>
          <Text style={styles.statLabel}>Posts</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{storyCount}</Text>
          <Text style={styles.statLabel}>Stories</Text>
        </View>
        {profile.age ? (
          <>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Text style={styles.statValue}>{profile.age}</Text>
              <Text style={styles.statLabel}>Age</Text>
            </View>
          </>
        ) : null}
      </View>

      {/* Tags */}
      {tags.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>INTERESTS</Text>
          <View style={styles.tagWrap}>
            {tags.slice(0, 12).map((tag) => (
              <View key={tag} style={styles.tagPill}>
                <Text style={styles.tagText}>{tag}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Safety */}
      {!isMe && (
        <TouchableOpacity style={styles.dangerCard} onPress={() => setSafetyOpen(true)}>
          <Ionicons name="shield-outline" size={19} color={VYBE_THEME.colors.danger} />
          <Text style={styles.dangerText}>Block or report {displayName}</Text>
        </TouchableOpacity>
      )}

      {/* Full-Screen Media Lightbox */}
      <Modal visible={!!viewerMedia} transparent animationType="none" onRequestClose={closeViewer}>
        <Animated.View style={[styles.lightbox, { opacity: fadeAnim }]}>
          <View style={styles.lightboxBar}>
            <Text style={styles.lightboxTitle}>{viewerMedia?.title}</Text>
            <TouchableOpacity onPress={closeViewer} style={styles.iconBtn}>
              <Ionicons name="close" size={26} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
          {viewerMedia ? (
            <Image source={{ uri: viewerMedia.uri }} style={styles.lightboxImg} resizeMode="contain" />
          ) : null}
        </Animated.View>
      </Modal>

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
  container: { flex: 1, backgroundColor: VYBE_THEME.colors.bg },
  center: { justifyContent: 'center', alignItems: 'center', gap: 10 },
  emptyText: { color: VYBE_THEME.colors.textSecondary, fontSize: 14 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 50,
    paddingHorizontal: 14,
    paddingBottom: 12,
    backgroundColor: VYBE_THEME.colors.surfaceElevated,
  },
  topTitle: { color: VYBE_THEME.colors.text, fontSize: 17, fontWeight: '700' },
  iconBtn: { padding: 4 },
  bannerWrap: { width: '100%', height: 150, position: 'relative', backgroundColor: '#132229' },
  bannerImg: { width: '100%', height: '100%' },
  bannerFallback: { flex: 1, backgroundColor: '#132229' },
  bannerHint: {
    position: 'absolute',
    right: 12,
    bottom: 10,
    backgroundColor: 'rgba(0,0,0,0.45)',
    padding: 6,
    borderRadius: 12,
  },
  identityBlock: { alignItems: 'center', marginTop: -54, paddingHorizontal: 16, marginBottom: 14 },
  avatarRing: {
    width: 108,
    height: 108,
    borderRadius: 54,
    borderWidth: 4,
    borderColor: VYBE_THEME.colors.bg,
    overflow: 'hidden',
    backgroundColor: VYBE_THEME.colors.surfaceElevated,
    marginBottom: 10,
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { color: VYBE_THEME.colors.text, fontSize: 38, fontWeight: '800' },
  displayName: { color: VYBE_THEME.colors.text, fontSize: 22, fontWeight: '800' },
  handle: { color: VYBE_THEME.colors.textSecondary, fontSize: 14, marginTop: 2 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 18, width: '100%' },
  actionCard: {
    flex: 1,
    backgroundColor: VYBE_THEME.colors.surface,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    gap: 5,
  },
  actionLabel: { color: VYBE_THEME.colors.text, fontSize: 12, fontWeight: '600' },
  card: {
    backgroundColor: VYBE_THEME.colors.surface,
    marginHorizontal: 16,
    marginBottom: 10,
    borderRadius: VYBE_THEME.radii.card,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    padding: 16,
    gap: 6,
  },
  cardLabel: { color: VYBE_THEME.colors.accent, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  cardBody: { color: VYBE_THEME.colors.text, fontSize: 15, lineHeight: 22 },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statsCard: {
    flexDirection: 'row',
    backgroundColor: VYBE_THEME.colors.surface,
    marginHorizontal: 16,
    marginBottom: 10,
    borderRadius: VYBE_THEME.radii.card,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    paddingVertical: 14,
    alignItems: 'center',
  },
  statItem: { flex: 1, alignItems: 'center' },
  statValue: { color: VYBE_THEME.colors.text, fontSize: 18, fontWeight: '800' },
  statLabel: { color: VYBE_THEME.colors.textSecondary, fontSize: 12, marginTop: 2 },
  statDivider: { width: 1, height: 28, backgroundColor: VYBE_THEME.colors.border },
  tagWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  tagPill: {
    backgroundColor: VYBE_THEME.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  tagText: { color: VYBE_THEME.colors.text, fontSize: 12, fontWeight: '600' },
  dangerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: VYBE_THEME.colors.surface,
    marginHorizontal: 16,
    marginTop: 4,
    borderRadius: VYBE_THEME.radii.card,
    borderWidth: 1,
    borderColor: 'rgba(244, 63, 94, 0.25)',
    padding: 16,
  },
  dangerText: { color: VYBE_THEME.colors.danger, fontSize: 14, fontWeight: '700' },
  lightbox: { flex: 1, backgroundColor: '#000000', justifyContent: 'space-between' },
  lightboxBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 50,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  lightboxTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  lightboxImg: { flex: 1, width: '100%' },
});