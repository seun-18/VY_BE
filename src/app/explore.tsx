import React, { useEffect, useState, useCallback } from 'react';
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
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';
import { getBlockedUserIds } from '../../lib/safety';
import { scoreFeedItem, ViewerTaste } from '../../lib/ranking';
import SafetyModal from '../components/SafetyModal';
import { VYBE_THEME } from '../constants/vybeTheme';

type PollOption = {
  id: string;
  label: string;
  votes?: number;
};

export default function ExploreScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [polls, setPolls] = useState<any[]>([]);
  const [votesByPoll, setVotesByPoll] = useState<Record<string, string>>({});

  // Poll composer
  const [composerOpen, setComposerOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [optionsText, setOptionsText] = useState('Afrobeats, Alté, Amapiano');
  const [tagInput, setTagInput] = useState('music, vibes');
  const [creating, setCreating] = useState(false);

  // Safety modal
  const [safetyTarget, setSafetyTarget] = useState<{
    id: string;
    userId: string;
    label: string;
  } | null>(null);

  const loadExplore = useCallback(async () => {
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

      const [viewerRes, pollsRes, votesRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('interests, vibe_tags, game_tags, app_tags, now_playing_artist')
          .eq('id', user.id)
          .maybeSingle(),
        supabase
          .from('polls')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('poll_votes')
          .select('poll_id, option_id')
          .eq('user_id', user.id),
      ]);

      if (pollsRes.error) throw pollsRes.error;

      const viewerTaste: ViewerTaste = viewerRes.data || {};
      const filteredPolls = (pollsRes.data || []).filter(
        (p) => !blockedSet.has(p.user_id)
      );

      const profileIds = Array.from(
        new Set(filteredPolls.map((p) => p.user_id).filter(Boolean))
      );

      const { data: profiles } = profileIds.length
        ? await supabase
            .from('profiles')
            .select('id, display_name, username')
            .in('id', profileIds)
        : { data: [] };

      const pMap = new Map((profiles || []).map((p) => [p.id, p]));

      const rankedPolls = filteredPolls
        .map((p) => {
          const derivedTags: string[] = Array.isArray(p.tags)
            ? p.tags
            : String(p.question || '')
                .toLowerCase()
                .split(/\W+/)
                .filter((w) => w.length > 3);

          return {
            ...p,
            tags: derivedTags,
            profile: pMap.get(p.user_id) || null,
          };
        })
        .sort((a, b) => scoreFeedItem(viewerTaste, b) - scoreFeedItem(viewerTaste, a));

      const voteMap: Record<string, string> = {};
      (votesRes.data || []).forEach((v) => {
        voteMap[v.poll_id] = v.option_id;
      });

      setPolls(rankedPolls);
      setVotesByPoll(voteMap);
    } catch (err: any) {
      Alert.alert('Explore error', err?.message || 'Could not load polls.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadExplore();
  }, [loadExplore]);

  const handleCreatePoll = async () => {
    if (!userId || !question.trim()) {
      Alert.alert('Add a question', 'Enter a poll question first.');
      return;
    }

    const parsedOptions: PollOption[] = optionsText
      .split(',')
      .map((label, idx) => ({
        id: `opt-${idx}-${label.trim().toLowerCase().replace(/\W+/g, '-')}`,
        label: label.trim(),
        votes: 0,
      }))
      .filter((o) => o.label.length > 0);

    if (parsedOptions.length < 2) {
      Alert.alert('Need 2+ options', 'Separate poll choices with commas.');
      return;
    }

    const tags = tagInput
      .split(',')
      .map((t) => t.trim().toLowerCase().replace(/^#/, ''))
      .filter(Boolean);

    setCreating(true);
    try {
      const { error } = await supabase.from('polls').insert({
        user_id: userId,
        question: question.trim(),
        options: parsedOptions,
        tags,
      });
      if (error) throw error;

      setQuestion('');
      setComposerOpen(false);
      await loadExplore();
    } catch (err: any) {
      Alert.alert('Poll failed', err?.message || 'Try again.');
    } finally {
      setCreating(false);
    }
  };

  const handleVote = async (poll: any, optionId: string) => {
    if (!userId) return;

    const previousOption = votesByPoll[poll.id];
    setVotesByPoll((prev) => ({ ...prev, [poll.id]: optionId }));

    try {
      const { error } = await supabase.from('poll_votes').upsert(
        { poll_id: poll.id, user_id: userId, option_id: optionId },
        { onConflict: 'poll_id,user_id' }
      );
      if (error) throw error;

      const updatedOptions: PollOption[] = (poll.options || []).map((opt: PollOption) => {
        let count = opt.votes || 0;
        if (opt.id === previousOption && previousOption !== optionId) {
          count = Math.max(0, count - 1);
        }
        if (opt.id === optionId && previousOption !== optionId) {
          count += 1;
        }
        return { ...opt, votes: count };
      });

      await supabase.from('polls').update({ options: updatedOptions }).eq('id', poll.id);
      setPolls((prev) =>
        prev.map((p) => (p.id === poll.id ? { ...p, options: updatedOptions } : p))
      );
    } catch (err: any) {
      Alert.alert('Vote failed', err?.message || 'Try again.');
      await loadExplore();
    }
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
            loadExplore();
          }}
          tintColor={VYBE_THEME.colors.accent}
        />
      }
    >
      <View style={styles.topBar}>
        <View>
          <Text style={styles.header}>Explore</Text>
          <Text style={styles.subHeader}>Ranked to your taste & active vibes</Text>
        </View>
        <TouchableOpacity
          style={styles.createPill}
          onPress={() => setComposerOpen((v) => !v)}
        >
          <Ionicons name={composerOpen ? 'close' : 'add'} size={18} color="#000000" />
          <Text style={styles.createText}>{composerOpen ? 'Close' : 'Poll'}</Text>
        </TouchableOpacity>
      </View>

      {composerOpen && (
        <View style={styles.card}>
          <TextInput
            style={styles.input}
            placeholder="Ask a question..."
            placeholderTextColor={VYBE_THEME.colors.textMuted}
            value={question}
            onChangeText={setQuestion}
          />
          <TextInput
            style={styles.input}
            placeholder="Options (comma separated)"
            placeholderTextColor={VYBE_THEME.colors.textMuted}
            value={optionsText}
            onChangeText={setOptionsText}
          />
          <TextInput
            style={styles.input}
            placeholder="Taste tags (e.g. music, gaming, campus)"
            placeholderTextColor={VYBE_THEME.colors.textMuted}
            value={tagInput}
            onChangeText={setTagInput}
          />
          <TouchableOpacity
            style={styles.submitBtn}
            onPress={handleCreatePoll}
            disabled={creating}
          >
            <Text style={styles.submitText}>
              {creating ? 'Publishing...' : 'Publish Poll'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {polls.map((poll) => {
        const options: PollOption[] = Array.isArray(poll.options) ? poll.options : [];
        const totalVotes = options.reduce((sum, o) => sum + (o.votes || 0), 0);
        const chosenId = votesByPoll[poll.id];
        const author = poll.profile?.display_name || poll.profile?.username || 'VYBE Member';

        return (
          <View key={poll.id} style={styles.card}>
            <View style={styles.pollHeader}>
              <TouchableOpacity onPress={() => router.push(`/user/${poll.user_id}`)}>
                <Text style={styles.author}>@{poll.profile?.username || author}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  setSafetyTarget({
                    id: poll.id,
                    userId: poll.user_id,
                    label: `@${poll.profile?.username || author}`,
                  })
                }
              >
                <Ionicons
                  name="ellipsis-horizontal"
                  size={18}
                  color={VYBE_THEME.colors.textMuted}
                />
              </TouchableOpacity>
            </View>

            <Text style={styles.question}>{poll.question}</Text>

            <View style={{ gap: 8 }}>
              {options.map((opt) => {
                const votes = opt.votes || 0;
                const pct = totalVotes > 0 ? Math.round((votes / totalVotes) * 100) : 0;
                const selected = chosenId === opt.id;

                return (
                  <TouchableOpacity
                    key={opt.id}
                    style={[styles.optionRow, selected && styles.optionSelected]}
                    onPress={() => handleVote(poll, opt.id)}
                  >
                    <View
                      style={[
                        styles.optionFill,
                        { width: `${pct}%` },
                        selected && styles.optionFillSelected,
                      ]}
                    />
                    <Text style={styles.optionLabel}>{opt.label}</Text>
                    <Text style={styles.optionPct}>{pct}%</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.meta}>
              {totalVotes} {totalVotes === 1 ? 'vote' : 'votes'}
              {(poll.tags || []).length > 0
                ? ` · ${(poll.tags || []).slice(0, 3).map((t: string) => `#${t}`).join(' ')}`
                : ''}
            </Text>
          </View>
        );
      })}

      <SafetyModal
        visible={!!safetyTarget}
        onClose={() => setSafetyTarget(null)}
        reporterId={userId}
        targetType="poll"
        targetId={safetyTarget?.id || ''}
        targetUserId={safetyTarget?.userId || null}
        targetLabel={safetyTarget?.label}
        onBlocked={loadExplore}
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
    marginBottom: 18,
  },
  header: { color: VYBE_THEME.colors.text, fontSize: 28, fontWeight: '900' },
  subHeader: { color: VYBE_THEME.colors.textMuted, fontSize: 13 },
  createPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: VYBE_THEME.colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: VYBE_THEME.radii.pill,
  },
  createText: { color: '#000000', fontWeight: '800', fontSize: 13 },
  card: {
    backgroundColor: VYBE_THEME.colors.surface,
    borderRadius: VYBE_THEME.radii.card,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    padding: 16,
    marginBottom: 14,
  },
  pollHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  author: { color: VYBE_THEME.colors.accent, fontSize: 12, fontWeight: '800' },
  question: {
    color: VYBE_THEME.colors.text,
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 12,
  },
  input: {
    backgroundColor: VYBE_THEME.colors.bg,
    color: VYBE_THEME.colors.text,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    padding: 12,
    marginBottom: 10,
    fontSize: 14,
  },
  submitBtn: {
    backgroundColor: VYBE_THEME.colors.accent,
    padding: 13,
    borderRadius: VYBE_THEME.radii.pill,
    alignItems: 'center',
  },
  submitText: { color: '#000000', fontWeight: '900', fontSize: 14 },
  optionRow: {
    position: 'relative',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: VYBE_THEME.colors.bg,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    overflow: 'hidden',
  },
  optionSelected: { borderColor: VYBE_THEME.colors.accent },
  optionFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(148, 163, 184, 0.14)',
  },
  optionFillSelected: { backgroundColor: 'rgba(29, 185, 84, 0.24)' },
  optionLabel: { color: VYBE_THEME.colors.text, fontSize: 14, fontWeight: '700' },
  optionPct: { color: VYBE_THEME.colors.textMuted, fontSize: 12, fontWeight: '800' },
  meta: { color: VYBE_THEME.colors.textMuted, fontSize: 12, marginTop: 12 },
});