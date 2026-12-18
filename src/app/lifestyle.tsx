import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Pressable,
  StyleSheet,
  RefreshControl,
  Alert,
  ActivityIndicator,
  Image,
  Animated,
  Platform,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';
import { getBlockedUserIds } from '../../lib/safety';
import { scoreFeedItem, ViewerTaste } from '../../lib/ranking';
import StoryStrip from '../components/StoryStrip';
import SafetyModal from '../components/SafetyModal';
import { VYBE_THEME } from '../constants/vybeTheme';

const FILTER_PRESETS = [
  { id: 'none', label: 'Original', tint: 'transparent' },
  { id: 'golden', label: 'Golden', tint: 'rgba(255, 214, 102, 0.16)' },
  { id: 'noir', label: 'Noir', tint: 'rgba(9, 10, 12, 0.42)' },
  { id: 'vybe', label: 'VYBE Mint', tint: 'rgba(29, 185, 84, 0.18)' },
];

export default function LifestyleScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [posts, setPosts] = useState<any[]>([]);
  const [likesByPost, setLikesByPost] = useState<Record<string, string[]>>({});
  const [commentsByPost, setCommentsByPost] = useState<Record<string, any[]>>({});
  const [openComments, setOpenComments] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  // Snap story strip state
  const [stories, setStories] = useState<any[]>([]);
  const [seenStoryIds, setSeenStoryIds] = useState<Set<string>>(new Set());

  // Composer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [musicOverlay, setMusicOverlay] = useState('');
  const [tagInput, setTagInput] = useState('afrobeats, night-owl');
  const [taggedHandles, setTaggedHandles] = useState('');
  const [filterPreset, setFilterPreset] = useState('none');
  const [mediaUrl, setMediaUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [posting, setPosting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Double-tap heart animation
  const [burstPostId, setBurstPostId] = useState<string | null>(null);
  const heartScale = useRef(new Animated.Value(0)).current;
  const lastTapRef = useRef<Record<string, number>>({});

  // Safety modal state
  const [safetyTarget, setSafetyTarget] = useState<{
    id: string;
    userId: string;
    label: string;
  } | null>(null);

  const loadFeed = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }
      setUserId(user.id);

      const blockedSet = await getBlockedUserIds(user.id);

      const [viewerRes, postsRes, likesRes, commentsRes, storiesRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('interests, vibe_tags, game_tags, app_tags, now_playing_artist')
          .eq('id', user.id)
          .maybeSingle(),
        supabase
          .from('lifestyle_posts')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(50),
        supabase.from('post_likes').select('post_id, user_id'),
        supabase
          .from('post_comments')
          .select('*')
          .order('created_at', { ascending: true }),
        supabase
          .from('stories')
          .select('*')
          .gt('expires_at', new Date().toISOString())
          .order('created_at', { ascending: false })
          .limit(20),
      ]);

      if (postsRes.error) throw postsRes.error;

      const viewerTaste: ViewerTaste = viewerRes.data || {};

      const filteredPosts = (postsRes.data || []).filter(
        (p) => !blockedSet.has(p.user_id)
      );
      const filteredStories = (storiesRes.data || []).filter(
        (s) => !blockedSet.has(s.user_id)
      );

      const profileIds = Array.from(
        new Set(
          [
            ...filteredPosts.map((p) => p.user_id),
            ...filteredStories.map((s) => s.user_id),
            ...(commentsRes.data || []).map((c) => c.user_id),
          ].filter(Boolean)
        )
      );

      const { data: profiles } = profileIds.length
        ? await supabase
            .from('profiles')
            .select('id, display_name, username, avatar_url')
            .in('id', profileIds)
        : { data: [] };

      const pMap = new Map((profiles || []).map((p) => [p.id, p]));

      const likeMap: Record<string, string[]> = {};
      (likesRes.data || []).forEach((l) => {
        if (blockedSet.has(l.user_id)) return;
        likeMap[l.post_id] = likeMap[l.post_id] || [];
        likeMap[l.post_id].push(l.user_id);
      });

      const commentMap: Record<string, any[]> = {};
      (commentsRes.data || []).forEach((c) => {
        if (blockedSet.has(c.user_id)) return;
        commentMap[c.post_id] = commentMap[c.post_id] || [];
        commentMap[c.post_id].push({
          ...c,
          profile: pMap.get(c.user_id) || null,
        });
      });

      const hydratedPosts = filteredPosts
        .map((p) => ({
          ...p,
          profile: pMap.get(p.user_id) || null,
        }))
        .sort((a, b) => scoreFeedItem(viewerTaste, b) - scoreFeedItem(viewerTaste, a));

      setPosts(hydratedPosts);
      setStories(
        filteredStories.map((s) => ({
          ...s,
          profile: pMap.get(s.user_id) || null,
        }))
      );
      setLikesByPost(likeMap);
      setCommentsByPost(commentMap);
    } catch (err: any) {
      Alert.alert('Feed error', err?.message || 'Could not load feed.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  const triggerHeartBurst = (postId: string) => {
    setBurstPostId(postId);
    heartScale.setValue(0.2);
    Animated.sequence([
      Animated.spring(heartScale, { toValue: 1.15, friction: 4, useNativeDriver: true }),
      Animated.timing(heartScale, { toValue: 0, duration: 380, delay: 180, useNativeDriver: true }),
    ]).start(() => setBurstPostId(null));
  };

  const toggleLike = async (postId: string, forceLikeOnly = false) => {
    if (!userId) return;
    const current = likesByPost[postId] || [];
    const alreadyLiked = current.includes(userId);

    if (alreadyLiked && forceLikeOnly) return;

    const next = alreadyLiked
      ? current.filter((id) => id !== userId)
      : [...current, userId];

    setLikesByPost((prev) => ({ ...prev, [postId]: next }));

    if (alreadyLiked) {
      await supabase
        .from('post_likes')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', userId);
    } else {
      await supabase
        .from('post_likes')
        .upsert({ post_id: postId, user_id: userId }, { onConflict: 'post_id,user_id' });
    }
  };

  const handleCardPress = (postId: string) => {
    const now = Date.now();
    const prev = lastTapRef.current[postId] || 0;
    lastTapRef.current[postId] = now;
    if (now - prev < 290) {
      triggerHeartBurst(postId);
      toggleLike(postId, true);
    }
  };

  const handleMediaPick = async (event: any) => {
    try {
      const file = event.target.files?.[0];
      if (!file || !userId) return;
      setUploading(true);

      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpeg';
      const path = `${userId}/post-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('avatars')
        .upload(path, file, { contentType: file.type || `image/${ext}`, upsert: true });
      if (upErr) throw upErr;

      const {
        data: { publicUrl },
      } = supabase.storage.from('avatars').getPublicUrl(path);
      setMediaUrl(publicUrl);
    } catch (err: any) {
      Alert.alert('Upload failed', err?.message || 'Try again.');
    } finally {
      setUploading(false);
    }
  };

  const publishPost = async () => {
    if (!userId || !caption.trim()) {
      Alert.alert('Add a caption', 'Write something before sharing.');
      return;
    }

    setPosting(true);
    try {
      const tags = tagInput
        .split(',')
        .map((t) => t.trim().toLowerCase().replace(/^#/, ''))
        .filter(Boolean);

      const handles = taggedHandles
        .split(',')
        .map((h) => h.trim().toLowerCase().replace(/^@/, ''))
        .filter(Boolean);

      let taggedIds: string[] = [];
      if (handles.length > 0) {
        const { data: matchedUsers } = await supabase
          .from('profiles')
          .select('id')
          .in('username', handles);
        taggedIds = (matchedUsers || []).map((u) => u.id);
      }

      const { error } = await supabase.from('lifestyle_posts').insert({
        user_id: userId,
        caption: caption.trim(),
        music_overlay: musicOverlay.trim() || null,
        tags,
        tagged_user_ids: taggedIds,
        filter_preset: filterPreset,
        media_url: mediaUrl || null,
      });
      if (error) throw error;

      setCaption('');
      setMusicOverlay('');
      setTaggedHandles('');
      setMediaUrl('');
      setFilterPreset('none');
      setComposerOpen(false);
      await loadFeed();
    } catch (err: any) {
      Alert.alert('Post failed', err?.message || 'Try again.');
    } finally {
      setPosting(false);
    }
  };

  const handleAddComment = async (postId: string) => {
    if (!userId) return;
    const text = (commentDrafts[postId] || '').trim();
    if (!text) return;

    const { error } = await supabase.from('post_comments').insert({
      post_id: postId,
      user_id: userId,
      content: text,
    });
    if (error) {
      Alert.alert('Comment failed', error.message);
      return;
    }

    setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
    setOpenComments((prev) => ({ ...prev, [postId]: true }));
    await loadFeed();
  };

  const getFilterTint = (preset?: string) =>
    FILTER_PRESETS.find((f) => f.id === preset)?.tint || 'transparent';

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
            loadFeed();
          }}
          tintColor={VYBE_THEME.colors.accent}
        />
      }
    >
      {/* Top Bar */}
      <View style={styles.topBar}>
        <Text style={styles.brandTitle}>VYBE</Text>
        <View style={styles.topActions}>
          <TouchableOpacity style={styles.iconPill} onPress={() => router.push('/search')}>
            <Ionicons name="search" size={18} color={VYBE_THEME.colors.text} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconPill} onPress={() => router.push('/inbox')}>
            <Ionicons name="paper-plane-outline" size={18} color={VYBE_THEME.colors.text} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.createPill} onPress={() => setComposerOpen((v) => !v)}>
            <Ionicons name={composerOpen ? 'close' : 'add'} size={18} color="#000000" />
            <Text style={styles.createPillText}>{composerOpen ? 'Close' : 'Post'}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Snapchat-style Story Rings */}
      <StoryStrip
        stories={stories}
        seenIds={seenStoryIds}
        onAddStory={() => router.push('/stories')}
        onOpenStory={(story) => {
          setSeenStoryIds((prev) => new Set(prev).add(story.id));
          router.push('/stories');
        }}
      />

      {/* Composer */}
      {composerOpen && (
        <View style={styles.composer}>
          {Platform.OS === 'web' && (
            <>
              <input
                ref={fileInputRef as any}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleMediaPick}
              />
              <TouchableOpacity
                style={styles.uploadBtn}
                onPress={() => fileInputRef.current?.click()}
                disabled={uploading}
              >
                <Ionicons name="camera-outline" size={18} color={VYBE_THEME.colors.accent} />
                <Text style={styles.uploadText}>
                  {uploading ? 'Uploading...' : mediaUrl ? 'Photo Ready ✓' : 'Add Photo'}
                </Text>
              </TouchableOpacity>
            </>
          )}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {FILTER_PRESETS.map((f) => (
                <TouchableOpacity
                  key={f.id}
                  style={[styles.filterChip, filterPreset === f.id && styles.filterActive]}
                  onPress={() => setFilterPreset(f.id)}
                >
                  <Text
                    style={[
                      styles.filterText,
                      filterPreset === f.id && styles.filterTextActive,
                    ]}
                  >
                    {f.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>

          <TextInput
            style={styles.input}
            placeholder="Drop a moment or fit check..."
            placeholderTextColor={VYBE_THEME.colors.textMuted}
            value={caption}
            onChangeText={setCaption}
          />
          <TextInput
            style={styles.input}
            placeholder="Music overlay (e.g. BNXN - Fi Mi Sile)"
            placeholderTextColor={VYBE_THEME.colors.textMuted}
            value={musicOverlay}
            onChangeText={setMusicOverlay}
          />
          <TextInput
            style={styles.input}
            placeholder="Tag people by @username (comma separated)"
            placeholderTextColor={VYBE_THEME.colors.textMuted}
            value={taggedHandles}
            onChangeText={setTaggedHandles}
            autoCapitalize="none"
          />
          <TextInput
            style={styles.input}
            placeholder="Vibe tags (e.g. afrobeats, night-owl)"
            placeholderTextColor={VYBE_THEME.colors.textMuted}
            value={tagInput}
            onChangeText={setTagInput}
          />

          <TouchableOpacity style={styles.publishBtn} onPress={publishPost} disabled={posting}>
            <Text style={styles.publishText}>{posting ? 'Sharing...' : 'Share to Feed'}</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Feed Cards */}
      {posts.map((post) => {
        const likes = likesByPost[post.id] || [];
        const liked = userId ? likes.includes(userId) : false;
        const postComments = commentsByPost[post.id] || [];
        const commentsExpanded = !!openComments[post.id];
        const authorName = post.profile?.display_name || post.profile?.username || 'VYBE Member';

        return (
          <View key={post.id} style={styles.card}>
            <View style={styles.cardHeader}>
              <TouchableOpacity
                style={styles.authorRow}
                onPress={() => router.push(`/user/${post.user_id}`)}
              >
                {post.profile?.avatar_url ? (
                  <Image source={{ uri: post.profile.avatar_url }} style={styles.avatar} />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Text style={styles.avatarInitial}>{authorName[0]?.toUpperCase() || 'V'}</Text>
                  </View>
                )}
                <View>
                  <Text style={styles.authorName}>{authorName}</Text>
                  <Text style={styles.authorHandle}>@{post.profile?.username || 'vyber'}</Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() =>
                  setSafetyTarget({
                    id: post.id,
                    userId: post.user_id,
                    label: `@${post.profile?.username || authorName}`,
                  })
                }
              >
                <Ionicons name="ellipsis-horizontal" size={20} color={VYBE_THEME.colors.textMuted} />
              </TouchableOpacity>
            </View>

            <Pressable onPress={() => handleCardPress(post.id)}>
              {post.media_url ? (
                <View style={styles.mediaWrap}>
                  <Image source={{ uri: post.media_url }} style={styles.mediaImg} />
                  <View
                    pointerEvents="none"
                    style={[styles.filterOverlay, { backgroundColor: getFilterTint(post.filter_preset) }]}
                  />
                  {burstPostId === post.id && (
                    <Animated.View style={[styles.heartBurst, { transform: [{ scale: heartScale }] }]}>
                      <Ionicons name="heart" size={82} color={VYBE_THEME.colors.instaRose} />
                    </Animated.View>
                  )}
                </View>
              ) : null}

              <View style={styles.bodyPad}>
                <Text style={styles.caption}>{post.caption}</Text>
                {post.music_overlay ? (
                  <Text style={styles.music}>♪ {post.music_overlay}</Text>
                ) : null}
                {(post.tags || []).length > 0 && (
                  <Text style={styles.tags}>
                    {(post.tags || []).map((t: string) => `#${t}`).join('  ')}
                  </Text>
                )}
              </View>
            </Pressable>

            <View style={styles.actionsRow}>
              <TouchableOpacity style={styles.actionBtn} onPress={() => toggleLike(post.id)}>
                <Ionicons
                  name={liked ? 'heart' : 'heart-outline'}
                  size={22}
                  color={liked ? VYBE_THEME.colors.instaRose : VYBE_THEME.colors.text}
                />
                <Text style={styles.actionCount}>{likes.length}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() =>
                  setOpenComments((prev) => ({ ...prev, [post.id]: !prev[post.id] }))
                }
              >
                <Ionicons name="chatbubble-outline" size={20} color={VYBE_THEME.colors.text} />
                <Text style={styles.actionCount}>{postComments.length}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() => router.push(`/chat/${post.user_id}`)}
              >
                <Ionicons name="paper-plane-outline" size={20} color={VYBE_THEME.colors.waTeal} />
              </TouchableOpacity>
            </View>

            {commentsExpanded && (
              <View style={styles.commentsBox}>
                {postComments.map((c) => (
                  <View key={c.id} style={styles.commentRow}>
                    <TouchableOpacity onPress={() => router.push(`/user/${c.user_id}`)}>
                      <Text style={styles.commentUser}>@{c.profile?.username || 'user'}</Text>
                    </TouchableOpacity>
                    <Text style={styles.commentText}>{c.content}</Text>
                  </View>
                ))}
                <View style={styles.commentInputRow}>
                  <TextInput
                    style={styles.commentInput}
                    placeholder="Add a comment..."
                    placeholderTextColor={VYBE_THEME.colors.textMuted}
                    value={commentDrafts[post.id] || ''}
                    onChangeText={(txt) =>
                      setCommentDrafts((prev) => ({ ...prev, [post.id]: txt }))
                    }
                  />
                  <TouchableOpacity
                    style={styles.commentSend}
                    onPress={() => handleAddComment(post.id)}
                  >
                    <Ionicons name="send" size={15} color="#000000" />
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        );
      })}

      <SafetyModal
        visible={!!safetyTarget}
        onClose={() => setSafetyTarget(null)}
        reporterId={userId}
        targetType="post"
        targetId={safetyTarget?.id || ''}
        targetUserId={safetyTarget?.userId || null}
        targetLabel={safetyTarget?.label}
        onBlocked={loadFeed}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: VYBE_THEME.colors.bg },
  center: { justifyContent: 'center', alignItems: 'center' },
  content: { padding: VYBE_THEME.spacing.screenX, paddingTop: 54, paddingBottom: 60 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  brandTitle: { color: VYBE_THEME.colors.text, fontSize: 28, fontWeight: '900', letterSpacing: 0.4 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconPill: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: VYBE_THEME.colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
  },
  createPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: VYBE_THEME.colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: VYBE_THEME.radii.pill,
  },
  createPillText: { color: '#000000', fontWeight: '800', fontSize: 13 },
  composer: {
    backgroundColor: VYBE_THEME.colors.surface,
    borderRadius: VYBE_THEME.radii.card,
    padding: 14,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    marginBottom: 18,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: VYBE_THEME.colors.bg,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    marginBottom: 10,
  },
  uploadText: { color: VYBE_THEME.colors.accent, fontWeight: '700', fontSize: 13 },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: VYBE_THEME.colors.bg,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
  },
  filterActive: { borderColor: VYBE_THEME.colors.accent, backgroundColor: '#12261B' },
  filterText: { color: VYBE_THEME.colors.textMuted, fontSize: 12, fontWeight: '700' },
  filterTextActive: { color: VYBE_THEME.colors.accent },
  input: {
    backgroundColor: VYBE_THEME.colors.bg,
    color: VYBE_THEME.colors.text,
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    fontSize: 14,
  },
  publishBtn: {
    backgroundColor: VYBE_THEME.colors.accent,
    padding: 13,
    borderRadius: VYBE_THEME.radii.pill,
    alignItems: 'center',
  },
  publishText: { color: '#000000', fontWeight: '900', fontSize: 14 },
  card: {
    backgroundColor: VYBE_THEME.colors.surface,
    borderRadius: VYBE_THEME.radii.card,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    marginBottom: 16,
    overflow: 'hidden',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
  },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#27272A' },
  avatarFallback: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: VYBE_THEME.colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
  authorName: { color: VYBE_THEME.colors.text, fontWeight: '800', fontSize: 14 },
  authorHandle: { color: VYBE_THEME.colors.textMuted, fontSize: 12 },
  mediaWrap: { position: 'relative', width: '100%', height: 320, backgroundColor: '#000' },
  mediaImg: { width: '100%', height: '100%' },
  filterOverlay: { ...StyleSheet.absoluteFillObject },
  heartBurst: {
    position: 'absolute',
    top: '36%',
    alignSelf: 'center',
  },
  bodyPad: { padding: 14 },
  caption: { color: VYBE_THEME.colors.text, fontSize: 15, fontWeight: '600', lineHeight: 21 },
  music: { color: VYBE_THEME.colors.accent, fontSize: 13, fontWeight: '700', marginTop: 8 },
  tags: { color: VYBE_THEME.colors.textMuted, fontSize: 12, marginTop: 8 },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    paddingHorizontal: 14,
    paddingBottom: 12,
  },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actionCount: { color: VYBE_THEME.colors.text, fontSize: 13, fontWeight: '700' },
  commentsBox: {
    borderTopWidth: 1,
    borderTopColor: VYBE_THEME.colors.border,
    padding: 12,
    gap: 8,
  },
  commentRow: { backgroundColor: VYBE_THEME.colors.bg, padding: 10, borderRadius: 12 },
  commentUser: { color: VYBE_THEME.colors.accent, fontSize: 12, fontWeight: '800' },
  commentText: { color: VYBE_THEME.colors.text, fontSize: 13, marginTop: 2 },
  commentInputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  commentInput: {
    flex: 1,
    backgroundColor: VYBE_THEME.colors.bg,
    color: VYBE_THEME.colors.text,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
  },
  commentSend: {
    backgroundColor: VYBE_THEME.colors.accent,
    padding: 11,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
});