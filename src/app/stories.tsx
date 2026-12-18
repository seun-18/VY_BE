import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  Alert,
  ActivityIndicator,
  Image,
  Platform,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';
import { getBlockedUserIds } from '../../lib/safety';
import StoryViewer from '../components/StoryViewer';
import SafetyModal from '../components/SafetyModal';
import { VYBE_THEME } from '../constants/vybeTheme';

export default function StoriesScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [myHandle, setMyHandle] = useState<string>('vyber');
  const [stories, setStories] = useState<any[]>([]);
  const [commentsByStory, setCommentsByStory] = useState<Record<string, any[]>>({});

  // Story composer
  const [composerOpen, setComposerOpen] = useState(false);
  const [textContent, setTextContent] = useState('');
  const [musicOverlay, setMusicOverlay] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [posting, setPosting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Full-bleed viewer + reply mode
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [replyMode, setReplyMode] = useState<'public' | 'private'>('public');

  // Inline comment drafts
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Safety modal
  const [safetyTarget, setSafetyTarget] = useState<{
    id: string;
    userId: string;
    label: string;
  } | null>(null);

  const loadStories = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }
      setUserId(user.id);

      const blockedSet = await getBlockedUserIds(user.id);
      const nowIso = new Date().toISOString();

      const [storiesRes, commentsRes] = await Promise.all([
        supabase
          .from('stories')
          .select('*')
          .gt('expires_at', nowIso)
          .order('created_at', { ascending: false })
          .limit(40),
        supabase
          .from('story_comments')
          .select('*')
          .order('created_at', { ascending: true }),
      ]);

      if (storiesRes.error) throw storiesRes.error;

      const filteredStories = (storiesRes.data || []).filter(
        (s) => !blockedSet.has(s.user_id)
      );

      const profileIds = Array.from(
        new Set(
          [
            user.id,
            ...filteredStories.map((s) => s.user_id),
            ...(commentsRes.data || []).map((c) => c.user_id),
          ].filter(Boolean)
        )
      );

      const { data: profiles } = profileIds.length
        ? await supabase
            .from('profiles')
            .select('id, username, display_name, avatar_url')
            .in('id', profileIds)
        : { data: [] };

      const pMap = new Map((profiles || []).map((p) => [p.id, p]));
      const me = pMap.get(user.id);
      if (me?.username || me?.display_name) {
        setMyHandle(me.username || me.display_name);
      }

      const commentMap: Record<string, any[]> = {};
      (commentsRes.data || []).forEach((c) => {
        if (blockedSet.has(c.user_id)) return;
        const ownerId = filteredStories.find((s) => s.id === c.story_id)?.user_id;
        const canSee =
          !c.is_private || c.user_id === user.id || ownerId === user.id;
        if (!canSee) return;

        commentMap[c.story_id] = commentMap[c.story_id] || [];
        commentMap[c.story_id].push({
          ...c,
          profile: pMap.get(c.user_id) || null,
        });
      });

      setStories(
        filteredStories.map((s) => ({
          ...s,
          profile: pMap.get(s.user_id) || null,
        }))
      );
      setCommentsByStory(commentMap);
    } catch (err: any) {
      Alert.alert('Stories error', err?.message || 'Could not load stories.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadStories();
  }, [loadStories]);

  const handleMediaPick = async (event: any) => {
    try {
      const file = event.target.files?.[0];
      if (!file || !userId) return;
      setUploading(true);

      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpeg';
      const path = `${userId}/story-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('avatars')
        .upload(path, file, { contentType: file.type || `image/${ext}`, upsert: true });
      if (upErr) throw upErr;

      const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(path);
      setMediaUrl(publicUrl);
    } catch (err: any) {
      Alert.alert('Upload failed', err?.message || 'Try again.');
    } finally {
      setUploading(false);
    }
  };

  const publishStory = async () => {
    if (!userId || (!textContent.trim() && !mediaUrl)) {
      Alert.alert('Add content', 'Write a vibe note or attach a photo.');
      return;
    }

    setPosting(true);
    try {
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const { error } = await supabase.from('stories').insert({
        user_id: userId,
        text_content: textContent.trim() || null,
        music_overlay: musicOverlay.trim() || null,
        media_url: mediaUrl || null,
        expires_at: expiresAt,
      });
      if (error) throw error;

      setTextContent('');
      setMusicOverlay('');
      setMediaUrl('');
      setComposerOpen(false);
      await loadStories();
    } catch (err: any) {
      Alert.alert('Story failed', err?.message || 'Try again.');
    } finally {
      setPosting(false);
    }
  };

  const sendStoryReply = async (storyId: string, text: string, isPrivate: boolean) => {
    if (!userId) return;
    const clean = text.trim();
    if (!clean) return;

    const story = stories.find((s) => s.id === storyId);
    if (!story) return;

    const { error } = await supabase.from('story_comments').insert({
      story_id: storyId,
      user_id: userId,
      content: clean,
      is_private: isPrivate,
    });
    if (error) {
      Alert.alert('Reply failed', error.message);
      return;
    }

    if (story.user_id !== userId) {
      supabase.functions
        .invoke('send-push', {
          body: {
            recipientId: story.user_id,
            title: isPrivate ? `Private reply from @${myHandle}` : `Story reply from @${myHandle}`,
            body: clean,
            data: { route: '/stories', storyId },
          },
        })
        .catch(() => {});
    }

    await loadStories();
  };

  const handleDeleteStory = async (storyId: string) => {
    if (!userId) return;
    const { error } = await supabase
      .from('stories')
      .delete()
      .eq('id', storyId)
      .eq('user_id', userId);
    if (error) {
      Alert.alert('Delete failed', error.message);
      return;
    }
    await loadStories();
  };

  const openViewerAt = (idx: number) => {
    setViewerIndex(Math.max(0, Math.min(idx, stories.length - 1)));
    setViewerOpen(true);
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
            loadStories();
          }}
          tintColor={VYBE_THEME.colors.accent}
        />
      }
    >
      <View style={styles.topBar}>
        <View>
          <Text style={styles.header}>Stories</Text>
          <Text style={styles.subHeader}>24h ephemeral drops · tap any ring for full-bleed</Text>
        </View>
        <TouchableOpacity
          style={styles.createPill}
          onPress={() => setComposerOpen((v) => !v)}
        >
          <Ionicons name={composerOpen ? 'close' : 'add'} size={18} color="#000000" />
          <Text style={styles.createText}>{composerOpen ? 'Close' : 'Drop'}</Text>
        </TouchableOpacity>
      </View>

      {/* Reply privacy selector for StoryViewer */}
      <View style={styles.modeBar}>
        <Text style={styles.modeLabel}>Viewer reply mode:</Text>
        {(['public', 'private'] as const).map((mode) => {
          const active = replyMode === mode;
          return (
            <TouchableOpacity
              key={mode}
              style={[styles.modeChip, active && styles.modeChipActive]}
              onPress={() => setReplyMode(mode)}
            >
              <Text style={[styles.modeText, active && styles.modeTextActive]}>
                {mode === 'public' ? 'Public' : 'Private DM'}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {composerOpen && (
        <View style={styles.card}>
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
                <Ionicons name="camera-outline" size={18} color={VYBE_THEME.colors.snapYellow} />
                <Text style={styles.uploadText}>
                  {uploading ? 'Uploading...' : mediaUrl ? 'Story Photo Ready ✓' : 'Pick Story Photo'}
                </Text>
              </TouchableOpacity>
            </>
          )}

          <TextInput
            style={styles.input}
            placeholder="Say something ephemeral..."
            placeholderTextColor={VYBE_THEME.colors.textMuted}
            value={textContent}
            onChangeText={setTextContent}
          />
          <TextInput
            style={styles.input}
            placeholder="Track overlay (optional)"
            placeholderTextColor={VYBE_THEME.colors.textMuted}
            value={musicOverlay}
            onChangeText={setMusicOverlay}
          />
          <TouchableOpacity style={styles.publishBtn} onPress={publishStory} disabled={posting}>
            <Text style={styles.publishText}>{posting ? 'Dropping...' : 'Drop 24h Story'}</Text>
          </TouchableOpacity>
        </View>
      )}

      {stories.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.emptyText}>No active stories right now. Drop the first one.</Text>
        </View>
      ) : (
        stories.map((story, idx) => {
          const author = story.profile?.username || story.profile?.display_name || 'vyber';
          const comments = commentsByStory[story.id] || [];
          const isMine = story.user_id === userId;

          return (
            <View key={story.id} style={styles.card}>
              <View style={styles.storyHeader}>
                <TouchableOpacity style={styles.authorRow} onPress={() => openViewerAt(idx)}>
                  <View style={styles.ring}>
                    {story.profile?.avatar_url || story.media_url ? (
                      <Image
                        source={{ uri: story.profile?.avatar_url || story.media_url }}
                        style={styles.ringImg}
                      />
                    ) : (
                      <View style={styles.ringFallback}>
                        <Text style={styles.ringInitial}>{author[0]?.toUpperCase() || 'V'}</Text>
                      </View>
                    )}
                  </View>
                  <View>
                    <Text style={styles.author}>@{author}</Text>
                    <Text style={styles.tapHint}>Tap to open full-bleed viewer</Text>
                  </View>
                </TouchableOpacity>

                <View style={styles.headerActions}>
                  {isMine ? (
                    <TouchableOpacity onPress={() => handleDeleteStory(story.id)}>
                      <Ionicons name="trash-outline" size={18} color="#EF4444" />
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      onPress={() =>
                        setSafetyTarget({
                          id: story.id,
                          userId: story.user_id,
                          label: `@${author}`,
                        })
                      }
                    >
                      <Ionicons name="ellipsis-horizontal" size={18} color={VYBE_THEME.colors.textMuted} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              <TouchableOpacity activeOpacity={0.9} onPress={() => openViewerAt(idx)}>
                {story.media_url ? (
                  <Image source={{ uri: story.media_url }} style={styles.previewImg} />
                ) : (
                  <View style={styles.textBanner}>
                    <Text style={styles.bannerText}>{story.text_content || 'Live moment'}</Text>
                  </View>
                )}
              </TouchableOpacity>

              {story.text_content && story.media_url ? (
                <Text style={styles.caption}>{story.text_content}</Text>
              ) : null}
              {story.music_overlay ? (
                <Text style={styles.music}>♪ {story.music_overlay}</Text>
              ) : null}

              {/* Inline replies list */}
              {comments.length > 0 && (
                <View style={styles.repliesList}>
                  {comments.map((c) => (
                    <View key={c.id} style={styles.replyBubble}>
                      <Text style={styles.replyAuthor}>
                        @{c.profile?.username || 'vyber'}
                        {c.is_private ? ' · Private' : ''}
                      </Text>
                      <Text style={styles.replyBody}>{c.content}</Text>
                    </View>
                  ))}
                </View>
              )}

              {/* Quick inline reply */}
              <View style={styles.replyRow}>
                <TextInput
                  style={styles.replyInput}
                  placeholder={`Reply to @${author}...`}
                  placeholderTextColor={VYBE_THEME.colors.textMuted}
                  value={replyDrafts[story.id] || ''}
                  onChangeText={(txt) =>
                    setReplyDrafts((prev) => ({ ...prev, [story.id]: txt }))
                  }
                />
                <TouchableOpacity
                  style={styles.sendBtn}
                  onPress={async () => {
                    const txt = replyDrafts[story.id] || '';
                    if (!txt.trim()) return;
                    setReplyDrafts((prev) => ({ ...prev, [story.id]: '' }));
                    await sendStoryReply(story.id, txt, replyMode === 'private');
                  }}
                >
                  <Ionicons name="paper-plane" size={16} color="#000000" />
                </TouchableOpacity>
              </View>
            </View>
          );
        })
      )}

      <StoryViewer
        visible={viewerOpen}
        stories={stories}
        initialIndex={viewerIndex}
        onClose={() => setViewerOpen(false)}
        onReply={(storyId, text) => sendStoryReply(storyId, text, replyMode === 'private')}
      />

      <SafetyModal
        visible={!!safetyTarget}
        onClose={() => setSafetyTarget(null)}
        reporterId={userId}
        targetType="story"
        targetId={safetyTarget?.id || ''}
        targetUserId={safetyTarget?.userId || null}
        targetLabel={safetyTarget?.label}
        onBlocked={loadStories}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: VYBE_THEME.colors.bg },
  center: { justifyContent: 'center', alignItems: 'center' },
  content: { padding: VYBE_THEME.spacing.screenX, paddingTop: 58, paddingBottom: 60 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  header: { color: VYBE_THEME.colors.text, fontSize: 28, fontWeight: '900' },
  subHeader: { color: VYBE_THEME.colors.textMuted, fontSize: 12 },
  createPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: VYBE_THEME.colors.snapYellow,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: VYBE_THEME.radii.pill,
  },
  createText: { color: '#000000', fontWeight: '900', fontSize: 13 },
  modeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  modeLabel: { color: VYBE_THEME.colors.textMuted, fontSize: 12, fontWeight: '700' },
  modeChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    backgroundColor: VYBE_THEME.colors.surface,
  },
  modeChipActive: { borderColor: VYBE_THEME.colors.accent, backgroundColor: '#12261B' },
  modeText: { color: VYBE_THEME.colors.textMuted, fontSize: 12, fontWeight: '700' },
  modeTextActive: { color: VYBE_THEME.colors.accent },
  card: {
    backgroundColor: VYBE_THEME.colors.surface,
    borderRadius: VYBE_THEME.radii.card,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    padding: 14,
    marginBottom: 14,
    gap: 10,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: VYBE_THEME.colors.bg,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
  },
  uploadText: { color: VYBE_THEME.colors.snapYellow, fontWeight: '700', fontSize: 13 },
  input: {
    backgroundColor: VYBE_THEME.colors.bg,
    color: VYBE_THEME.colors.text,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    padding: 12,
    fontSize: 14,
  },
  publishBtn: {
    backgroundColor: VYBE_THEME.colors.accent,
    padding: 13,
    borderRadius: VYBE_THEME.radii.pill,
    alignItems: 'center',
  },
  publishText: { color: '#000000', fontWeight: '900', fontSize: 14 },
  emptyText: { color: VYBE_THEME.colors.textMuted, fontSize: 14, textAlign: 'center' },
  storyHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ring: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: VYBE_THEME.colors.snapYellow,
    padding: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringImg: { width: '100%', height: '100%', borderRadius: 20 },
  ringFallback: {
    width: '100%',
    height: '100%',
    borderRadius: 20,
    backgroundColor: VYBE_THEME.colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringInitial: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
  author: { color: VYBE_THEME.colors.text, fontWeight: '800', fontSize: 14 },
  tapHint: { color: VYBE_THEME.colors.textMuted, fontSize: 11 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  previewImg: { width: '100%', height: 220, borderRadius: 14, backgroundColor: '#000' },
  textBanner: {
    height: 150,
    borderRadius: 14,
    backgroundColor: '#12261B',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  bannerText: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', textAlign: 'center' },
  caption: { color: VYBE_THEME.colors.text, fontSize: 14, fontWeight: '600' },
  music: { color: VYBE_THEME.colors.accent, fontSize: 12, fontWeight: '700' },
  repliesList: { gap: 6 },
  replyBubble: { backgroundColor: VYBE_THEME.colors.bg, padding: 10, borderRadius: 12 },
  replyAuthor: { color: VYBE_THEME.colors.accent, fontSize: 11, fontWeight: '800' },
  replyBody: { color: VYBE_THEME.colors.text, fontSize: 13, marginTop: 2 },
  replyRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  replyInput: {
    flex: 1,
    backgroundColor: VYBE_THEME.colors.bg,
    color: VYBE_THEME.colors.text,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13,
  },
  sendBtn: { backgroundColor: VYBE_THEME.colors.accent, padding: 10, borderRadius: 999 },
});