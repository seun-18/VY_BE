import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Image,
  RefreshControl,
  TextInput,
} from 'react-native';
import { router } from 'expo-router';
import { supabase } from '../../lib/supabase';

export default function ExploreScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [polls, setPolls] = useState<any[]>([]);
  const [pollVotes, setPollVotes] = useState<any[]>([]);
  const [comments, setComments] = useState<any[]>([]);
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [postingComment, setPostingComment] = useState<string | null>(null);

  const loadExplorePolls = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }
      setUserId(user.id);

      const [
        { data: allPolls, error: pollsErr },
        { data: votes, error: votesErr },
        { data: allComments, error: commentsErr },
      ] = await Promise.all([
        supabase
          .from('polls')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase.from('poll_votes').select('*'),
        supabase
          .from('poll_comments')
          .select('*')
          .order('created_at', { ascending: true }),
      ]);

      if (pollsErr) throw pollsErr;
      if (votesErr) throw votesErr;
      if (commentsErr) console.warn('Comments load warning:', commentsErr.message);

      const authorIds = Array.from(
        new Set(
          [
            ...(allPolls || []).map((p) => p.user_id),
            ...(allComments || []).map((c) => c.user_id),
          ].filter(Boolean)
        )
      );

      const { data: authorProfiles } = authorIds.length
        ? await supabase
            .from('profiles')
            .select('id, display_name, username, avatar_url')
            .in('id', authorIds)
        : { data: [] };

      const profileMap = new Map(
        (authorProfiles || []).map((p) => [p.id, p])
      );

      const hydratedPolls = (allPolls || []).map((p) => ({
        ...p,
        profiles: profileMap.get(p.user_id) || null,
      }));

      const hydratedComments = (allComments || []).map((c) => ({
        ...c,
        profiles: profileMap.get(c.user_id) || null,
      }));

      setPolls(hydratedPolls);
      setPollVotes(votes || []);
      setComments(hydratedComments);
    } catch (err: any) {
      console.error('Explore load error:', err);
      Alert.alert('Error loading polls', err.message || 'Could not load Explore feed.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadExplorePolls();
  }, [loadExplorePolls]);

  const onRefresh = () => {
    setRefreshing(true);
    loadExplorePolls();
  };

  const handleVote = async (pollId: string, optionIndex: number) => {
    if (!userId) return;
    try {
      const { error } = await supabase.from('poll_votes').insert({
        poll_id: pollId,
        user_id: userId,
        option_index: optionIndex,
      });

      if (error) {
        if (error.code === '23505') {
          Alert.alert('Already voted', 'You already voted on this poll.');
          return;
        }
        throw error;
      }

      await loadExplorePolls();
    } catch (err: any) {
      Alert.alert('Vote Error', err.message || 'Could not submit your vote.');
    }
  };

  const handlePostComment = async (pollId: string) => {
    if (!userId) return;
    const text = (commentInputs[pollId] || '').trim();
    if (!text) return;

    setPostingComment(pollId);
    try {
      const { error } = await supabase.from('poll_comments').insert({
        poll_id: pollId,
        user_id: userId,
        content: text,
      });

      if (error) throw error;

      setCommentInputs((prev) => ({ ...prev, [pollId]: '' }));
      setExpandedComments((prev) => ({ ...prev, [pollId]: true }));
      await loadExplorePolls();
    } catch (err: any) {
      Alert.alert('Comment Error', err.message || 'Could not post comment.');
    } finally {
      setPostingComment(null);
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.centered]}>
        <ActivityIndicator color="#1DB954" size="large" />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      alwaysBounceVertical={true}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor="#1DB954"
          colors={['#1DB954']}
          progressBackgroundColor="#18181B"
        />
      }
    >
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.header}>Explore</Text>
          <Text style={styles.subHeader}>Live polls from the VYBE community</Text>
        </View>
        <TouchableOpacity style={styles.refreshBtn} onPress={onRefresh} disabled={refreshing}>
          <Text style={styles.refreshBtnText}>{refreshing ? '...' : 'Refresh'}</Text>
        </TouchableOpacity>
      </View>

      {polls.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No polls yet</Text>
          <Text style={styles.emptyText}>
            Head to your Profile to post the first poll!
          </Text>
          <TouchableOpacity
            style={styles.ctaButton}
            onPress={() => router.push('/profile')}
          >
            <Text style={styles.ctaButtonText}>Go to Profile</Text>
          </TouchableOpacity>
        </View>
      ) : (
        polls.map((poll) => {
          const votesForPoll = pollVotes.filter((v) => v.poll_id === poll.id);
          const totalVotes = votesForPoll.length;
          const userVote = votesForPoll.find((v) => v.user_id === userId);
          const pollComments = comments.filter((c) => c.poll_id === poll.id);
          const isExpanded = !!expandedComments[poll.id];

          const authorName =
            poll.profiles?.display_name || poll.profiles?.username || 'VYBE User';
          const authorHandle = poll.profiles?.username
            ? `@${poll.profiles.username}`
            : '';

          return (
            <View key={poll.id} style={styles.pollCard}>
              <View style={styles.authorRow}>
                {poll.profiles?.avatar_url ? (
                  <Image
                    source={{ uri: poll.profiles.avatar_url }}
                    style={styles.avatar}
                  />
                ) : (
                  <View style={[styles.avatar, styles.avatarPlaceholder]}>
                    <Text style={styles.avatarInitial}>
                      {authorName[0]?.toUpperCase() || 'V'}
                    </Text>
                  </View>
                )}
                <View>
                  <Text style={styles.authorName}>{authorName}</Text>
                  {authorHandle ? (
                    <Text style={styles.authorHandle}>{authorHandle}</Text>
                  ) : null}
                </View>
              </View>

              <Text style={styles.pollQuestion}>{poll.question}</Text>

              {(Array.isArray(poll.options) ? poll.options : []).map(
                (opt: string, idx: number) => {
                  const optVotes = votesForPoll.filter(
                    (v) => v.option_index === idx
                  ).length;
                  const pct =
                    totalVotes > 0 ? Math.round((optVotes / totalVotes) * 100) : 0;
                  const isSelected = userVote?.option_index === idx;

                  return (
                    <TouchableOpacity
                      key={idx}
                      style={[
                        styles.pollOptionBtn,
                        isSelected && styles.pollOptionSelected,
                      ]}
                      onPress={() => handleVote(poll.id, idx)}
                    >
                      <Text style={styles.pollOptionText}>{opt}</Text>
                      <Text style={styles.pollOptionPct}>
                        {pct}% ({optVotes})
                      </Text>
                    </TouchableOpacity>
                  );
                }
              )}

              <View style={styles.pollFooter}>
                <Text style={styles.totalVotes}>
                  {totalVotes} {totalVotes === 1 ? 'vote' : 'votes'}
                </Text>
                <TouchableOpacity
                  onPress={() =>
                    setExpandedComments((prev) => ({
                      ...prev,
                      [poll.id]: !prev[poll.id],
                    }))
                  }
                >
                  <Text style={styles.commentToggle}>
                    {pollComments.length}{' '}
                    {pollComments.length === 1 ? 'comment' : 'comments'}{' '}
                    {isExpanded ? '▲' : '▼'}
                  </Text>
                </TouchableOpacity>
              </View>

              {isExpanded && (
                <View style={styles.commentsSection}>
                  {pollComments.length === 0 ? (
                    <Text style={styles.noCommentsText}>No comments yet. Say something!</Text>
                  ) : (
                    pollComments.map((comment) => {
                      const cAuthor =
                        comment.profiles?.username
                          ? `@${comment.profiles.username}`
                          : comment.profiles?.display_name || 'VYBE User';
                      return (
                        <View key={comment.id} style={styles.commentItem}>
                          <Text style={styles.commentAuthor}>{cAuthor}</Text>
                          <Text style={styles.commentBody}>{comment.content}</Text>
                        </View>
                      );
                    })
                  )}

                  <View style={styles.commentInputRow}>
                    <TextInput
                      style={styles.commentInput}
                      value={commentInputs[poll.id] || ''}
                      onChangeText={(text) =>
                        setCommentInputs((prev) => ({ ...prev, [poll.id]: text }))
                      }
                      placeholder="Add a comment..."
                      placeholderTextColor="#71717A"
                    />
                    <TouchableOpacity
                      style={styles.commentSendBtn}
                      onPress={() => handlePostComment(poll.id)}
                      disabled={postingComment === poll.id}
                    >
                      <Text style={styles.commentSendText}>
                        {postingComment === poll.id ? '...' : 'Post'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0F' },
  centered: { justifyContent: 'center', alignItems: 'center' },
  content: { padding: 24, paddingTop: 60, paddingBottom: 40 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 24,
  },
  header: { fontSize: 28, fontWeight: '800', color: '#FFFFFF', marginBottom: 4 },
  subHeader: { fontSize: 14, color: '#A1A1AA' },
  refreshBtn: {
    backgroundColor: '#18181B',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  refreshBtnText: { color: '#1DB954', fontSize: 13, fontWeight: '600' },
  emptyCard: {
    backgroundColor: '#18181B',
    padding: 24,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#27272A',
    alignItems: 'center',
  },
  emptyTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '700', marginBottom: 6 },
  emptyText: { color: '#71717A', fontSize: 14, textAlign: 'center', marginBottom: 16 },
  ctaButton: {
    backgroundColor: '#1DB954',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 24,
  },
  ctaButtonText: { color: '#000000', fontWeight: '700', fontSize: 14 },
  pollCard: {
    backgroundColor: '#18181B',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 16,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#27272A' },
  avatarPlaceholder: {
    backgroundColor: '#27272A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInitial: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  authorName: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  authorHandle: { color: '#71717A', fontSize: 12 },
  pollQuestion: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 12,
  },
  pollOptionBtn: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#27272A',
    padding: 12,
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  pollOptionSelected: {
    borderColor: '#1DB954',
    backgroundColor: '#1A2E22',
  },
  pollOptionText: { color: '#FFFFFF', fontSize: 14, fontWeight: '500' },
  pollOptionPct: { color: '#1DB954', fontSize: 13, fontWeight: '600' },
  pollFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  totalVotes: { color: '#71717A', fontSize: 12 },
  commentToggle: { color: '#A1A1AA', fontSize: 12, fontWeight: '600' },
  commentsSection: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#27272A',
  },
  noCommentsText: { color: '#71717A', fontSize: 13, marginBottom: 10 },
  commentItem: {
    backgroundColor: '#0D0D0F',
    padding: 10,
    borderRadius: 10,
    marginBottom: 8,
  },
  commentAuthor: { color: '#1DB954', fontSize: 12, fontWeight: '700', marginBottom: 2 },
  commentBody: { color: '#FFFFFF', fontSize: 13 },
  commentInputRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  commentInput: {
    flex: 1,
    backgroundColor: '#0D0D0F',
    color: '#FFFFFF',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    fontSize: 13,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  commentSendBtn: {
    backgroundColor: '#1DB954',
    paddingHorizontal: 16,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  commentSendText: { color: '#000000', fontSize: 13, fontWeight: '700' },
});