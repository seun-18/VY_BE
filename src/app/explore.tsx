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
} from 'react-native';
import { router } from 'expo-router';
import { supabase } from '../../lib/supabase';

export default function ExploreScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [polls, setPolls] = useState<any[]>([]);
  const [pollVotes, setPollVotes] = useState<any[]>([]);

  const loadExplorePolls = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }
      setUserId(user.id);

      const [{ data: allPolls, error: pollsErr }, { data: votes, error: votesErr }] =
        await Promise.all([
          supabase
            .from('polls')
            .select('*, profiles:user_id(display_name, username, avatar_url)')
            .order('created_at', { ascending: false }),
          supabase.from('poll_votes').select('*'),
        ]);

      if (pollsErr) throw pollsErr;
      if (votesErr) throw votesErr;

      if (allPolls) setPolls(allPolls);
      if (votes) setPollVotes(votes);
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
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#1DB954" />
      }
    >
      <Text style={styles.header}>Explore</Text>
      <Text style={styles.subHeader}>Live polls from the VYBE community</Text>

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

              {(poll.options as string[]).map((opt: string, idx: number) => {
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
              })}

              <Text style={styles.totalVotes}>
                {totalVotes} {totalVotes === 1 ? 'vote' : 'votes'}
              </Text>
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
  header: { fontSize: 28, fontWeight: '800', color: '#FFFFFF', marginBottom: 4 },
  subHeader: { fontSize: 14, color: '#A1A1AA', marginBottom: 24 },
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
  avatar: { width: 36, height: 36, borderRadius: 18 },
  avatarPlaceholder: {
    backgroundColor: '#27272A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInitial: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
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
  totalVotes: { color: '#71717A', fontSize: 12, marginTop: 4 },
});