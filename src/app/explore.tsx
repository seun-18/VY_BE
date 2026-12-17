import React, { useEffect, useState } from 'react';
import DailyPollCard from '../components/DailyPollCard';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { supabase } from '../../lib/supabase';

interface VybeMatch {
  matched_user_id: string;
  display_name: string | null;
  username: string | null;
  bio: string | null;
  shared_count: number;
  shared_entities: string[];
}

export default function ExploreScreen() {
  const [matches, setMatches] = useState<VybeMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadMatches = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data, error } = await supabase.rpc('get_vybe_matches', {
        current_user_id: user.id,
      });

      if (error) throw error;
      setMatches(data || []);
    } catch (err) {
      console.error('Error loading matches:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const [sentIds, setSentIds] = useState<string[]>([]);

const sendVybe = async (receiverId: string, icebreaker: string) => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { error } = await supabase.from('vybe_requests').insert({
      sender_id: user.id,
      receiver_id: receiverId,
      icebreaker,
    });

    if (error && error.code !== '23505') throw error; // Ignore duplicate if already sent
    setSentIds((prev) => [...prev, receiverId]);
  } catch (err) {
    console.error('Error sending vybe:', err);
  }
};



  useEffect(() => {
    loadMatches();
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    loadMatches();
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color="#1DB954" size="large" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.header}>Your Matches</Text>
      <Text style={styles.subheader}>People who share your current rotation</Text>

      <FlatList
        data={matches}
        keyExtractor={(item) => item.matched_user_id}
        ListHeaderComponent={<DailyPollCard/>}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#1DB954" />
        }
        contentContainerStyle={{ paddingBottom: 40 }}
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No matches yet</Text>
            <Text style={styles.emptyText}>
              Invite a friend to sign up and connect Spotify so you can test matching live!
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <View>
                <Text style={styles.name}>{item.display_name || item.username || 'VYBE User'}</Text>
                {item.username ? <Text style={styles.username}>@{item.username}</Text> : null}
              </View>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{item.shared_count} shared</Text>
              </View>
            </View>

            {item.bio ? <Text style={styles.bio}>{item.bio}</Text> : null}

            <Text style={styles.icebreaker}>
              You both have {item.shared_entities[0]} in rotation
            </Text>

            <View style={styles.tagsWrap}>
              {item.shared_entities.slice(0, 5).map((entity) => (
                <View key={entity} style={styles.tag}>
                  <Text style={styles.tagText}>{entity}</Text>
                </View>
              ))}
            </View>

              <TouchableOpacity
  style={[
    styles.connectButton,
    sentIds.includes(item.matched_user_id) && { backgroundColor: '#27272A' },
  ]}
  disabled={sentIds.includes(item.matched_user_id)}
  onPress={() =>
    sendVybe(
      item.matched_user_id,
      `You both have ${item.shared_entities[0]} in rotation`
    )
  }
>
  <Text
    style={[
      styles.connectButtonText,
      sentIds.includes(item.matched_user_id) && { color: '#1DB954' },
    ]}
  >
    {sentIds.includes(item.matched_user_id) ? 'Vybe Sent ✓' : 'Send a Vybe'}
  </Text>
</TouchableOpacity>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0F', paddingHorizontal: 20, paddingTop: 60 },
  centered: { flex: 1, backgroundColor: '#0D0D0F', justifyContent: 'center', alignItems: 'center' },
  header: { fontSize: 28, fontWeight: '800', color: '#FFFFFF' },
  subheader: { fontSize: 14, color: '#A1A1AA', marginTop: 4, marginBottom: 20 },
  card: {
    backgroundColor: '#18181B',
    borderRadius: 16,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  name: { fontSize: 18, fontWeight: '700', color: '#FFFFFF' },
  username: { fontSize: 13, color: '#71717A', marginTop: 2 },
  badge: { backgroundColor: '#1DB95422', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  badgeText: { color: '#1DB954', fontSize: 12, fontWeight: '700' },
  bio: { color: '#D4D4D8', fontSize: 14, marginTop: 10, lineHeight: 20 },
  icebreaker: { color: '#1DB954', fontSize: 13, fontWeight: '600', marginTop: 12 },
  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  tag: { backgroundColor: '#27272A', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16 },
  tagText: { color: '#FFFFFF', fontSize: 12, fontWeight: '500' },
  connectButton: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 12,
    borderRadius: 24,
    alignItems: 'center',
    marginTop: 16,
  },
  connectButtonText: { color: '#000000', fontWeight: '700', fontSize: 14 },
  emptyCard: {
    backgroundColor: '#18181B',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#27272A',
    marginTop: 20,
  },
  emptyTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '700', marginBottom: 6 },
  emptyText: { color: '#A1A1AA', fontSize: 14, textAlign: 'center', lineHeight: 20 },
});

