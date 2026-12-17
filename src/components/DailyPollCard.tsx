import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { supabase } from '../../lib/supabase';

interface Poll {
  id: string;
  question: string;
  options: string[];
}

export default function DailyPollCard() {
  const [poll, setPoll] = useState<Poll | null>(null);
  const [votes, setVotes] = useState<number[]>([]);
  const [myVote, setMyVote] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadPoll = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const { data: polls } = await supabase
        .from('polls')
        .select('*')
        .order('active_date', { ascending: false })
        .limit(1);

      if (!polls || polls.length === 0) {
        setLoading(false);
        return;
      }

      const activePoll = polls[0];
      setPoll(activePoll);

      const { data: voteRows } = await supabase
        .from('poll_votes')
        .select('user_id, option_index')
        .eq('poll_id', activePoll.id);

      const allVotes = voteRows || [];
      setVotes(allVotes.map((v) => v.option_index));

      if (user) {
        const mine = allVotes.find((v) => v.user_id === user.id);
        setMyVote(mine ? mine.option_index : null);
      }
    } catch (err) {
      console.error('Error loading poll:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPoll();
  }, []);

  const handleVote = async (optionIndex: number) => {
    if (!poll || submitting) return;
    setSubmitting(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { error } = await supabase.from('poll_votes').upsert(
        { poll_id: poll.id, user_id: user.id, option_index: optionIndex },
        { onConflict: 'poll_id,user_id' }
      );

      if (error) throw error;
      await loadPoll();
    } catch (err) {
      console.error('Error voting:', err);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.card}>
        <ActivityIndicator color="#1DB954" />
      </View>
    );
  }

  if (!poll) return null;

  const totalVotes = votes.length;

  return (
    <View style={styles.card}>
      <Text style={styles.kicker}>DAILY VYBE POLL</Text>
      <Text style={styles.question}>{poll.question}</Text>

      <View style={{ gap: 8, marginTop: 12 }}>
        {poll.options.map((option, idx) => {
          const count = votes.filter((v) => v === idx).length;
          const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
          const isSelected = myVote === idx;

          return (
            <TouchableOpacity
              key={option}
              style={[styles.option, isSelected && styles.optionSelected]}
              onPress={() => handleVote(idx)}
              disabled={submitting}
            >
              {myVote !== null && (
                <View
                  style={[
                    styles.bar,
                    { width: `${pct}%`, backgroundColor: isSelected ? '#1DB95433' : '#27272A' },
                  ]}
                />
              )}
              <Text style={[styles.optionText, isSelected && { color: '#1DB954', fontWeight: '700' }]}>
                {option}
              </Text>
              {myVote !== null && <Text style={styles.pctText}>{pct}%</Text>}
            </TouchableOpacity>
          );
        })}
      </View>

      {myVote !== null && (
        <Text style={styles.footer}>{totalVotes} {totalVotes === 1 ? 'vote' : 'votes'} today</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#18181B',
    borderRadius: 16,
    padding: 18,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  kicker: { color: '#1DB954', fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  question: { color: '#FFFFFF', fontSize: 17, fontWeight: '700', marginTop: 6 },
  option: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#27272A',
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    overflow: 'hidden',
    backgroundColor: '#0D0D0F',
  },
  optionSelected: { borderColor: '#1DB954' },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  optionText: { color: '#FFFFFF', fontSize: 14, fontWeight: '500' },
  pctText: { color: '#A1A1AA', fontSize: 13, fontWeight: '600' },
  footer: { color: '#71717A', fontSize: 12, marginTop: 10, textAlign: 'right' },
});