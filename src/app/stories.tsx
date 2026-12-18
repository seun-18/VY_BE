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

const WA = {
  bg: '#0B141A',
  surface: '#111B21',
  surfaceAlt: '#202C33',
  accent: '#00A884',
  text: '#E9EDEF',
  muted: '#8696A0',
  border: '#222E35',
};

const BG_SWATCHES = ['#0B141A', '#005C4B', '#1E3A8A', '#7C2D12', '#581C87', '#831843'];
const TEXT_COLORS = ['#FFFFFF', '#00A884', '#FACC15', '#FB7185', '#38BDF8'];

const isVideoUrl = (url?: string | null) =>
  !!url && /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url);

export default function StoriesScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [myHandle, setMyHandle] = useState('vyber');
  const [stories, setStories] = useState<any[]>([]);
  const [commentsByStory, setCommentsByStory] = useState<Record<string, any[]>>({});

  const [editorOpen, setEditorOpen] = useState(false);
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video' | null>(null);
  const [overlayText, setOverlayText] = useState('');
  const [caption, setCaption] = useState('');
  const [musicOverlay, setMusicOverlay] = useState('');
  const [bgColor, setBgColor] = useState(BG_SWATCHES[1]);
  const [textColor, setTextColor] = useState(TEXT_COLORS[0]);
  const [textLarge, setTextLarge] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [posting, setPosting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [replyMode, setReplyMode] = useState<'public' | 'private'>('private');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const [safetyTarget, setSafetyTarget] = useState<{
    id: string;
    userId: string;
    label: string;
  } | null>(null);

  const loadStories = useCallback(async () => {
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
      const nowIso = new Date().toISOString();

      const [storiesRes, commentsRes] = await Promise.all([
        supabase
          .from('stories')
          .select('*')
          .gt('expires_at', nowIso)
          .order('created_at', { ascending: false })
          .limit(40),
        supabase.from('story_comments').select('*').order('created_at', { ascending: true }),
      ]);

      if (storiesRes.error) throw storiesRes.error;

      const filteredStories = (storiesRes.data || []).filter((s) => !blockedSet.has(s.user_id));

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
        if (!c.is_private || c.user_id === user.id || ownerId === user.id) {
          commentMap[c.story_id] = commentMap[c.story_id] || [];
          commentMap[c.story_id].push({ ...c, profile: pMap.get(c.user_id) || null });
        }
      });

      setStories(filteredStories.map((s) => ({ ...s, profile: pMap.get(s.user_id) || null })));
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

      const isVid = file.type.startsWith('video/');
      const ext = file.name.split('.').pop()?.toLowerCase() || (isVid ? 'mp4' : 'jpeg');
      const path = `${userId}/story-${Date.now()}.${ext}`;

      const { error: upErr } = await supabase.storage
        .from('avatars')
        .upload(path, file, {
          contentType: file.type || (isVid ? 'video/mp4' : `image/${ext}`),
          upsert: true,
        });
      if (upErr) throw upErr;

      const {
        data: { publicUrl },
      } = supabase.storage.from('avatars').getPublicUrl(path);
      setMediaUrl(publicUrl);
      setMediaType(isVid ? 'video' : 'image');
    } catch (err: any) {
      Alert.alert('Upload failed', err?.message || 'Try again.');
    } finally {
      setUploading(false);
    }
  };

  const publishStory = async () => {
    if (!userId || (!overlayText.trim() && !caption.trim() && !mediaUrl)) {
      Alert.alert('Add content', 'Add a photo, video, or status text.');
      return;
    }

    setPosting(true);
    try {
      const combinedText = [overlayText.trim(), caption.trim()].filter(Boolean).join('\n');
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      const { error } = await supabase.from('stories').insert({
        user_id: userId,
        text_content: combinedText || null,
        music_overlay: musicOverlay.trim() || null,
        media_url: mediaUrl || null,
        expires_at: expiresAt,
      });
      if (error) throw error;

      setOverlayText('');
      setCaption('');
      setMusicOverlay('');
      setMediaUrl('');
      setMediaType(null);
      setEditorOpen(false);
      await loadStories();
    } catch (err: any) {
      Alert.alert('Story failed', err?.message || 'Try again.');
    } finally {
      setPosting(false);
    }
  };

  const sendStoryReply = async (storyId: string, text: string, isPrivate: boolean) => {
    if (!userId || !text.trim()) return;
    const story = stories.find((s) => s.id === storyId);
    if (!story) return;

    const { error } = await supabase.from('story_comments').insert({
      story_id: storyId,
      user_id: userId,
      content: text.trim(),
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
            title: isPrivate ? `Reply from @${myHandle}` : `Status reply from @${myHandle}`,
            body: text.trim(),
            data: { route: '/stories', storyId },
          },
        })
        .catch(() => {});
    }
    await loadStories();
  };

  const handleDeleteStory = async (storyId: string) => {
    if (!userId) return;
    await supabase.from('stories').delete().eq('id', storyId).eq('user_id', userId);
    await loadStories();
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={WA.accent} size="large" />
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
          tintColor={WA.accent}
        />
      }
    >
      <View style={styles.topBar}>
        <Text style={styles.header}>Status</Text>
        <TouchableOpacity style={styles.newBtn} onPress={() => setEditorOpen((v) => !v)}>
          <Ionicons name={editorOpen ? 'close' : 'camera'} size={18} color="#000" />
          <Text style={styles.newBtnText}>{editorOpen ? 'Close' : 'Add Status'}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.modeRow}>
        {(['private', 'public'] as const).map((mode) => (
          <TouchableOpacity
            key={mode}
            style={[styles.modeChip, replyMode === mode && styles.modeChipActive]}
            onPress={() => setReplyMode(mode)}
          >
            <Text style={[styles.modeText, replyMode === mode && { color: '#000' }]}>
              {mode === 'private' ? 'Private replies' : 'Public replies'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {editorOpen && (
        <View style={styles.editorCard}>
          <View style={[styles.canvas, { backgroundColor: bgColor }]}>
            {mediaUrl && mediaType === 'video' && Platform.OS === 'web' ? (
              <video
                src={mediaUrl}
                controls
                playsInline
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : mediaUrl ? (
              <Image source={{ uri: mediaUrl }} style={StyleSheet.absoluteFillObject} />
            ) : null}

            {overlayText ? (
              <View style={styles.overlayWrap} pointerEvents="none">
                <Text
                  style={[
                    styles.overlayPreview,
                    { color: textColor, fontSize: textLarge ? 26 : 17 },
                  ]}
                >
                  {overlayText}
                </Text>
              </View>
            ) : null}

            <View style={styles.editorToolbar}>
              <TouchableOpacity style={styles.toolCircle} onPress={() => setTextLarge((v) => !v)}>
                <Text style={{ color: '#FFF', fontWeight: '900', fontSize: 13 }}>Aa</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.toolCircle}
                onPress={() => {
                  const idx = TEXT_COLORS.indexOf(textColor);
                  setTextColor(TEXT_COLORS[(idx + 1) % TEXT_COLORS.length]);
                }}
              >
                <Ionicons name="color-palette-outline" size={18} color={textColor} />
              </TouchableOpacity>
              {Platform.OS === 'web' && (
                <>
                  <input
                    ref={fileInputRef as any}
                    type="file"
                    accept="image/*,video/*"
                    style={{ display: 'none' }}
                    onChange={handleMediaPick}
                  />
                  <TouchableOpacity
                    style={styles.toolCircle}
                    onPress={() => fileInputRef.current?.click()}
                    disabled={uploading}
                  >
                    <Ionicons
                      name={uploading ? 'hourglass-outline' : 'videocam-outline'}
                      size={18}
                      color="#FFF"
                    />
                  </TouchableOpacity>
                </>
              )}
              {mediaUrl ? (
                <TouchableOpacity
                  style={styles.toolCircle}
                  onPress={() => {
                    setMediaUrl('');
                    setMediaType(null);
                  }}
                >
                  <Ionicons name="trash-outline" size={17} color="#EF4444" />
                </TouchableOpacity>
              ) : null}
            </View>
          </View>

          {!mediaUrl && (
            <View style={styles.swatchRow}>
              {BG_SWATCHES.map((hex) => (
                <TouchableOpacity
                  key={hex}
                  style={[
                    styles.swatch,
                    { backgroundColor: hex },
                    bgColor === hex && styles.swatchActive,
                  ]}
                  onPress={() => setBgColor(hex)}
                />
              ))}
            </View>
          )}

          <TextInput
            style={styles.input}
            placeholder="Type overlay text (appears on media)..."
            placeholderTextColor={WA.muted}
            value={overlayText}
            onChangeText={setOverlayText}
          />
          <TextInput
            style={styles.input}
            placeholder="Add a caption..."
            placeholderTextColor={WA.muted}
            value={caption}
            onChangeText={setCaption}
          />
          <TextInput
            style={styles.input}
            placeholder="Song / Audio overlay (optional)"
            placeholderTextColor={WA.muted}
            value={musicOverlay}
            onChangeText={setMusicOverlay}
          />

          <TouchableOpacity style={styles.publishBtn} onPress={publishStory} disabled={posting}>
            <Ionicons name="send" size={16} color="#000" />
            <Text style={styles.publishText}>{posting ? 'Posting...' : 'Post Status'}</Text>
          </TouchableOpacity>
        </View>
      )}

      {stories.map((story, idx) => {
        const author = story.profile?.username || story.profile?.display_name || 'vyber';
        const comments = commentsByStory[story.id] || [];
        const isMine = story.user_id === userId;
        const vid = isVideoUrl(story.media_url);

        return (
          <View key={story.id} style={styles.card}>
            <View style={styles.storyHeader}>
              <TouchableOpacity
                style={styles.authorRow}
                onPress={() => router.push(`/user/${story.user_id}`)}
              >
                <View style={styles.ring}>
                  {story.profile?.avatar_url ? (
                    <Image source={{ uri: story.profile.avatar_url }} style={styles.ringImg} />
                  ) : (
                    <View style={styles.ringFallback}>
                      <Text style={styles.ringInitial}>{author[0]?.toUpperCase() || 'V'}</Text>
                    </View>
                  )}
                </View>
                <View>
                  <Text style={styles.author}>@{author}</Text>
                  <Text style={styles.tapHint}>Tap name for profile · tap media to view</Text>
                </View>
              </TouchableOpacity>

              {isMine ? (
                <TouchableOpacity onPress={() => handleDeleteStory(story.id)}>
                  <Ionicons name="trash-outline" size={18} color="#EF4444" />
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  onPress={() =>
                    setSafetyTarget({ id: story.id, userId: story.user_id, label: `@${author}` })
                  }
                >
                  <Ionicons name="ellipsis-vertical" size={18} color={WA.muted} />
                </TouchableOpacity>
              )}
            </View>

            {story.media_url ? (
              vid && Platform.OS === 'web' ? (
                <View style={styles.mediaBox}>
                  <video
                    src={story.media_url}
                    controls
                    playsInline
                    style={{ width: '100%', height: 240, borderRadius: 12, objectFit: 'cover' }}
                  />
                </View>
              ) : (
                <TouchableOpacity
                  activeOpacity={0.9}
                  onPress={() => {
                    setViewerIndex(idx);
                    setViewerOpen(true);
                  }}
                >
                  <Image source={{ uri: story.media_url }} style={styles.previewImg} />
                </TouchableOpacity>
              )
            ) : (
              <TouchableOpacity
                activeOpacity={0.9}
                style={styles.textBanner}
                onPress={() => {
                  setViewerIndex(idx);
                  setViewerOpen(true);
                }}
              >
                <Text style={styles.bannerText}>{story.text_content || 'Live status'}</Text>
              </TouchableOpacity>
            )}

            {story.text_content && story.media_url ? (
              <Text style={styles.caption}>{story.text_content}</Text>
            ) : null}
            {story.music_overlay ? <Text style={styles.music}>♪ {story.music_overlay}</Text> : null}

            {comments.length > 0 && (
              <View style={{ gap: 6 }}>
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

            <View style={styles.replyRow}>
              <TextInput
                style={styles.replyInput}
                placeholder={`Reply to @${author}...`}
                placeholderTextColor={WA.muted}
                value={replyDrafts[story.id] || ''}
                onChangeText={(txt) => setReplyDrafts((prev) => ({ ...prev, [story.id]: txt }))}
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
                <Ionicons name="send" size={16} color="#000" />
              </TouchableOpacity>
            </View>
          </View>
        );
      })}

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
  container: { flex: 1, backgroundColor: WA.bg },
  center: { justifyContent: 'center', alignItems: 'center' },
  content: { padding: 14, paddingTop: 52, paddingBottom: 60 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  header: { color: WA.text, fontSize: 26, fontWeight: '800' },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: WA.accent,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  newBtnText: { color: '#000', fontWeight: '800', fontSize: 13 },
  modeRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  modeChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: WA.surface,
    borderWidth: 1,
    borderColor: WA.border,
  },
  modeChipActive: { backgroundColor: WA.accent, borderColor: WA.accent },
  modeText: { color: WA.text, fontSize: 12, fontWeight: '700' },
  editorCard: {
    backgroundColor: WA.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: WA.border,
    padding: 12,
    gap: 10,
    marginBottom: 16,
  },
  canvas: {
    height: 280,
    borderRadius: 14,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  editorToolbar: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    gap: 8,
  },
  toolCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(11, 20, 26, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlayWrap: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 10,
    maxWidth: '90%',
  },
  overlayPreview: { fontWeight: '800', textAlign: 'center' },
  swatchRow: { flexDirection: 'row', gap: 10, justifyContent: 'center' },
  swatch: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, borderColor: '#374151' },
  swatchActive: { borderWidth: 2, borderColor: '#FFFFFF' },
  input: {
    backgroundColor: WA.surfaceAlt,
    color: WA.text,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  publishBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: WA.accent,
    paddingVertical: 12,
    borderRadius: 999,
  },
  publishText: { color: '#000', fontWeight: '900', fontSize: 14 },
  card: {
    backgroundColor: WA.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: WA.border,
    padding: 12,
    marginBottom: 14,
    gap: 10,
  },
  storyHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ring: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: WA.accent,
    padding: 2,
  },
  ringImg: { width: '100%', height: '100%', borderRadius: 20 },
  ringFallback: {
    width: '100%',
    height: '100%',
    borderRadius: 20,
    backgroundColor: WA.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringInitial: { color: WA.text, fontWeight: '800', fontSize: 15 },
  author: { color: WA.text, fontWeight: '800', fontSize: 14 },
  tapHint: { color: WA.muted, fontSize: 11 },
  mediaBox: { width: '100%', borderRadius: 12, overflow: 'hidden' },
  previewImg: { width: '100%', height: 240, borderRadius: 12, backgroundColor: '#000' },
  textBanner: {
    height: 150,
    borderRadius: 12,
    backgroundColor: '#005C4B',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  bannerText: { color: '#FFFFFF', fontSize: 20, fontWeight: '800', textAlign: 'center' },
  caption: { color: WA.text, fontSize: 14 },
  music: { color: WA.accent, fontSize: 12, fontWeight: '700' },
  replyBubble: { backgroundColor: WA.surfaceAlt, padding: 9, borderRadius: 10 },
  replyAuthor: { color: WA.accent, fontSize: 11, fontWeight: '800' },
  replyBody: { color: WA.text, fontSize: 13, marginTop: 2 },
  replyRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  replyInput: {
    flex: 1,
    backgroundColor: '#2A3942',
    color: WA.text,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
  },
  sendBtn: {
    backgroundColor: WA.accent,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});