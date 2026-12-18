import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  Image,
  RefreshControl,
  Alert,
  Platform,
  Modal,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';

export default function StoriesScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [stories, setStories] = useState<any[]>([]);
  const [selectedStory, setSelectedStory] = useState<any | null>(null);
  const [comments, setComments] = useState<any[]>([]);

  // Composer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [textContent, setTextContent] = useState('');
  const [activityTag, setActivityTag] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [posting, setPosting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Comment state
  const [commentText, setCommentText] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [sendingComment, setSendingComment] = useState(false);

  const loadStories = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }
      setUserId(user.id);

      const { data: rows, error } = await supabase
        .from('stories')
        .select('*')
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false });

      if (error) throw error;

      const userIds = Array.from(new Set((rows || []).map((r) => r.user_id).filter(Boolean)));
      const { data: profiles } = userIds.length
        ? await supabase
            .from('profiles')
            .select('id, display_name, username, avatar_url')
            .in('id', userIds)
        : { data: [] };

      const pMap = new Map((profiles || []).map((p) => [p.id, p]));
      const hydrated = (rows || []).map((s) => ({
        ...s,
        profile: pMap.get(s.user_id) || null,
      }));

      setStories(hydrated);
    } catch (err: any) {
      Alert.alert('Couldn’t load stories', err?.message || 'Try refreshing.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadStories();
  }, [loadStories]);

  const loadComments = async (storyId: string) => {
    const { data, error } = await supabase
      .from('story_comments')
      .select('*')
      .eq('story_id', storyId)
      .order('created_at', { ascending: true });

    if (error) return;

    const uids = Array.from(new Set((data || []).map((c) => c.user_id).filter(Boolean)));
    const { data: profs } = uids.length
      ? await supabase.from('profiles').select('id, display_name, username').in('id', uids)
      : { data: [] };

    const pMap = new Map((profs || []).map((p) => [p.id, p]));
    setComments((data || []).map((c) => ({ ...c, profile: pMap.get(c.user_id) || null })));
  };

  const openStory = async (story: any) => {
    setSelectedStory(story);
    await loadComments(story.id);
  };

  const handlePhotoPick = async (event: any) => {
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
      Alert.alert('Upload failed', err?.message || 'Could not upload photo.');
    } finally {
      setUploading(false);
    }
  };

  const handlePostStory = async () => {
    if (!userId) return;
    if (!textContent.trim() && !mediaUrl) {
      Alert.alert('Add something first', 'Write a short update or upload a photo.');
      return;
    }

    setPosting(true);
    try {
      const { error } = await supabase.from('stories').insert({
        user_id: userId,
        text_content: textContent.trim() || null,
        activity_tag: activityTag.trim() || null,
        media_url: mediaUrl || null,
      });
      if (error) throw error;

      setTextContent('');
      setActivityTag('');
      setMediaUrl('');
      setComposerOpen(false);
      await loadStories();
    } catch (err: any) {
      Alert.alert('Could not post', err?.message || 'Try again.');
    } finally {
      setPosting(false);
    }
  };

  const handleAddComment = async () => {
    if (!userId || !selectedStory || !commentText.trim()) return;
    setSendingComment(true);
    try {
      const { error } = await supabase.from('story_comments').insert({
        story_id: selectedStory.id,
        user_id: userId,
        content: commentText.trim(),
        is_private: isPrivate,
      });
      if (error) throw error;

      setCommentText('');
      await loadComments(selectedStory.id);
    } catch (err: any) {
      Alert.alert('Comment failed', err?.message || 'Try again.');
    } finally {
      setSendingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    const { error } = await supabase.from('story_comments').delete().eq('id', commentId);
    if (!error && selectedStory) {
      await loadComments(selectedStory.id);
    }
  };

  const handleDeleteStory = async (storyId: string) => {
    const { error } = await supabase.from('stories').delete().eq('id', storyId);
    if (!error) {
      setSelectedStory(null);
      await loadStories();
    }
  };

  const getHoursLeft = (expiresAt: string) => {
    const ms = new Date(expiresAt).getTime() - Date.now();
    const hrs = Math.max(0, Math.ceil(ms / (1000 * 60 * 60)));
    return `${hrs}h left`;
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color="#1DB954" size="large" />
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
          tintColor="#1DB954"
        />
      }
    >
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.header}>Stories</Text>
          <Text style={styles.subHeader}>Moments disappear after 24 hours</Text>
        </View>
        <TouchableOpacity style={styles.addBtn} onPress={() => setComposerOpen(true)}>
          <Ionicons name="add" size={18} color="#000000" />
          <Text style={styles.addBtnText}>New Story</Text>
        </TouchableOpacity>
      </View>

      {stories.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons name="camera-outline" size={32} color="#71717A" />
          <Text style={styles.emptyTitle}>No active stories</Text>
          <Text style={styles.emptyText}>Share what you’re listening to or up to right now.</Text>
        </View>
      ) : (
        <View style={styles.grid}>
          {stories.map((story) => {
            const name = story.profile?.display_name || story.profile?.username || 'VYBE User';
            return (
              <TouchableOpacity
                key={story.id}
                style={styles.storyCard}
                onPress={() => openStory(story)}
                activeOpacity={0.85}
              >
                {story.media_url ? (
                  <Image source={{ uri: story.media_url }} style={styles.storyImage} />
                ) : (
                  <View style={styles.storyTextBg}>
                    <Text style={styles.storyPreviewText} numberOfLines={4}>
                      {story.text_content || 'Live moment'}
                    </Text>
                  </View>
                )}
                <View style={styles.storyFooter}>
                  <Text style={styles.storyAuthor} numberOfLines={1}>
                    {name}
                  </Text>
                  <Text style={styles.storyTime}>{getHoursLeft(story.expires_at)}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Composer Modal */}
      <Modal visible={composerOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Post a Story</Text>
              <TouchableOpacity onPress={() => setComposerOpen(false)}>
                <Ionicons name="close" size={22} color="#A1A1AA" />
              </TouchableOpacity>
            </View>

            {Platform.OS === 'web' && (
              <>
                <input
                  ref={fileInputRef as any}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={handlePhotoPick}
                />
                <TouchableOpacity
                  style={styles.photoBtn}
                  onPress={() => fileInputRef.current?.click()}
                  disabled={uploading}
                >
                  <Ionicons name="image-outline" size={18} color="#1DB954" />
                  <Text style={styles.photoBtnText}>
                    {uploading ? 'Uploading...' : mediaUrl ? 'Photo Attached ✓' : 'Add Photo'}
                  </Text>
                </TouchableOpacity>
              </>
            )}

            <TextInput
              style={[styles.input, { height: 84 }]}
              value={textContent}
              onChangeText={setTextContent}
              multiline
              placeholder="Say what’s happening..."
              placeholderTextColor="#71717A"
            />

            <TextInput
              style={styles.input}
              value={activityTag}
              onChangeText={setActivityTag}
              placeholder="Activity tag (e.g. Listening to Burna, Playing COD)"
              placeholderTextColor="#71717A"
            />

            <TouchableOpacity style={styles.postBtn} onPress={handlePostStory} disabled={posting}>
              <Text style={styles.postBtnText}>{posting ? 'Posting...' : 'Share for 24h'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Story Viewer & Comments Modal */}
      <Modal visible={!!selectedStory} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { maxHeight: '88%' }]}>
            {selectedStory && (
              <ScrollView>
                <View style={styles.modalHeader}>
                  <View>
                    <Text style={styles.modalTitle}>
                      {selectedStory.profile?.display_name ||
                        selectedStory.profile?.username ||
                        'VYBE User'}
                    </Text>
                    <Text style={styles.storyTime}>{getHoursLeft(selectedStory.expires_at)}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                    {selectedStory.user_id === userId && (
                      <TouchableOpacity onPress={() => handleDeleteStory(selectedStory.id)}>
                        <Ionicons name="trash-outline" size={20} color="#EF4444" />
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity onPress={() => setSelectedStory(null)}>
                      <Ionicons name="close" size={24} color="#FFFFFF" />
                    </TouchableOpacity>
                  </View>
                </View>

                {selectedStory.media_url ? (
                  <Image source={{ uri: selectedStory.media_url }} style={styles.viewerImage} />
                ) : null}

                {selectedStory.text_content ? (
                  <Text style={styles.viewerText}>{selectedStory.text_content}</Text>
                ) : null}

                {selectedStory.activity_tag ? (
                  <Text style={styles.activityPill}>♪ {selectedStory.activity_tag}</Text>
                ) : null}

                <Text style={styles.commentsHeading}>Comments ({comments.length})</Text>

                {comments.length === 0 ? (
                  <Text style={styles.noComments}>No replies yet. Be the first!</Text>
                ) : (
                  comments.map((c) => {
                    const canDelete = c.user_id === userId || selectedStory.user_id === userId;
                    return (
                      <View key={c.id} style={styles.commentItem}>
                        <View style={styles.commentTop}>
                          <Text style={styles.commentAuthor}>
                            @{c.profile?.username || 'user'}{' '}
                            {c.is_private ? '🔒 Private' : ''}
                          </Text>
                          {canDelete && (
                            <TouchableOpacity onPress={() => handleDeleteComment(c.id)}>
                              <Text style={{ color: '#EF4444', fontSize: 12 }}>Delete</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                        <Text style={styles.commentBody}>{c.content}</Text>
                      </View>
                    );
                  })
                )}

                <View style={styles.visibilityRow}>
                  <TouchableOpacity
                    style={[styles.visBtn, !isPrivate && styles.visBtnActive]}
                    onPress={() => setIsPrivate(false)}
                  >
                    <Text style={[styles.visText, !isPrivate && styles.visTextActive]}>
                      Public Comment
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.visBtn, isPrivate && styles.visBtnActive]}
                    onPress={() => setIsPrivate(true)}
                  >
                    <Text style={[styles.visText, isPrivate && styles.visTextActive]}>
                      🔒 Private Reply
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.commentInputRow}>
                  <TextInput
                    style={[styles.input, { flex: 1, marginBottom: 0 }]}
                    value={commentText}
                    onChangeText={setCommentText}
                    placeholder={isPrivate ? 'Only you & owner see this...' : 'Write a reply...'}
                    placeholderTextColor="#71717A"
                  />
                  <TouchableOpacity
                    style={styles.sendBtn}
                    onPress={handleAddComment}
                    disabled={sendingComment}
                  >
                    <Ionicons name="send" size={16} color="#000000" />
                  </TouchableOpacity>
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0F' },
  center: { justifyContent: 'center', alignItems: 'center' },
  content: { padding: 20, paddingTop: 58, paddingBottom: 48 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  header: { color: '#FFFFFF', fontSize: 28, fontWeight: '900' },
  subHeader: { color: '#A1A1AA', fontSize: 13 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#1DB954',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 20,
  },
  addBtnText: { color: '#000000', fontWeight: '800', fontSize: 13 },
  emptyCard: {
    backgroundColor: '#18181B',
    borderRadius: 18,
    padding: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#27272A',
    gap: 8,
  },
  emptyTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  emptyText: { color: '#A1A1AA', fontSize: 13, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  storyCard: {
    width: '48%',
    backgroundColor: '#18181B',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#1DB954',
  },
  storyImage: { width: '100%', height: 180 },
  storyTextBg: {
    height: 180,
    padding: 14,
    justifyContent: 'center',
    backgroundColor: '#14231A',
  },
  storyPreviewText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  storyFooter: { padding: 10 },
  storyAuthor: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  storyTime: { color: '#1DB954', fontSize: 11, fontWeight: '600', marginTop: 2 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    backgroundColor: '#18181B',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  photoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#0D0D0F',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 12,
  },
  photoBtnText: { color: '#1DB954', fontWeight: '700', fontSize: 14 },
  input: {
    backgroundColor: '#0D0D0F',
    color: '#FFFFFF',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 12,
    fontSize: 14,
  },
  postBtn: {
    backgroundColor: '#1DB954',
    padding: 14,
    borderRadius: 24,
    alignItems: 'center',
  },
  postBtnText: { color: '#000000', fontWeight: '800', fontSize: 15 },
  viewerImage: { width: '100%', height: 240, borderRadius: 14, marginBottom: 12 },
  viewerText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600', marginBottom: 8 },
  activityPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#14231A',
    color: '#1DB954',
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    marginBottom: 14,
  },
  commentsHeading: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', marginTop: 8, marginBottom: 8 },
  noComments: { color: '#71717A', fontSize: 13, marginBottom: 12 },
  commentItem: {
    backgroundColor: '#0D0D0F',
    padding: 10,
    borderRadius: 10,
    marginBottom: 8,
  },
  commentTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 3 },
  commentAuthor: { color: '#1DB954', fontSize: 12, fontWeight: '700' },
  commentBody: { color: '#FFFFFF', fontSize: 13 },
  visibilityRow: { flexDirection: 'row', gap: 8, marginTop: 8, marginBottom: 10 },
  visBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: '#0D0D0F',
    borderWidth: 1,
    borderColor: '#27272A',
  },
  visBtnActive: { borderColor: '#1DB954', backgroundColor: '#14231A' },
  visText: { color: '#A1A1AA', fontSize: 12, fontWeight: '700' },
  visTextActive: { color: '#1DB954' },
  commentInputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  sendBtn: {
    backgroundColor: '#1DB954',
    padding: 13,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
});