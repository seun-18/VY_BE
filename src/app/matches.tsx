import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Image,
  RefreshControl,
} from 'react-native';
import { router } from 'expo-router';
import { supabase } from '../../lib/supabase';

export default function MatchesScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [matches, setMatches] = useState<any[]>([]);

  const loadMatches = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }

      const { data, error } = await supabase.rpc('get_vybe_matches', {
        target_user_id: user.id,
      });
      if (error) throw error;
      setMatches(data || []);
    } catch (err) {
      console.error('Matches error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadMatches();
  }, [loadMatches]);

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
            loadMatches();
          }}
          tintColor="#1DB954"
        />
      }
    >
      <Text style={styles.header}>Matches</Text>
      <Text style={styles.subHeader}>Interests (35%) · Vibe (25%) · Activity (40%)</Text>

      {matches.length === 0 ? (
        <Text style={styles.emptyText}>No matches yet. Check back as more users join.</Text>
      ) : (
        matches.map((m) => {
          const shared = [
            ...(m.shared_activity_tags || []),
            ...(m.shared_interests || []),
            ...(m.shared_vibe_tags || []),
          ];

          return (
            <View key={m.matched_user_id} style={styles.card}>
              {m.banner_url ? (
                <Image source={{ uri: m.banner_url }} style={styles.cardBanner} />
              ) : null}

              <View style={styles.cardBody}>
                <View style={styles.topRow}>
                  <View style={styles.userRow}>
                    {m.avatar_url ? (
                      <Image source={{ uri: m.avatar_url }} style={styles.avatar} />
                    ) : (
                      <View style={[styles.avatar, styles.avatarPlaceholder]}>
                        <Text style={styles.avatarInitial}>
                          {(m.display_name || m.username || 'V')[0].toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View>
                      <Text style={styles.name}>{m.display_name || m.username || 'VYBE User'}</Text>
                      {m.username ? <Text style={styles.handle}>@{m.username}</Text> : null}
                    </View>
                  </View>

                  <View style={styles.scoreBadge}>
                    <Text style={styles.scoreText}>{m.match_score}%</Text>
                  </View>
                </View>

                {m.now_playing_track ? (
                  <View style={styles.nowPlayingPill}>
                    <Text style={styles.nowPlayingText} numberOfLines={1}>
                      ♪ Listening: {m.now_playing_track} — {m.now_playing_artist || 'Spotify'}
                    </Text>
                  </View>
                ) : null}

                {m.bio ? <Text style={styles.bio}>{m.bio}</Text> : null}

                <Text style={styles.sharedLabel}>
                  {shared.length > 0 ? `Shared: ${shared.join(', ')}` : 'New vibe to discover'}
                </Text>

                <TouchableOpacity
                  style={styles.chatBtn}
                  onPress={() => router.push(`/chat/${m.matched_user_id}`)}
                >
                  <Text style={styles.chatBtnText}>Send Vibe Request</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0F' },
  center: { justifyContent: 'center', alignItems: 'center' },
  content: { padding: 20, paddingTop: 60, paddingBottom: 48 },
  header: { fontSize: 28, fontWeight: '900', color: '#FFFFFF', marginBottom: 4 },
  subHeader: { fontSize: 13, color: '#A1A1AA', marginBottom: 20 },
  emptyText: { color: '#71717A', fontSize: 14 },
  card: {
    backgroundColor: '#18181B',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 16,
    overflow: 'hidden',
  },
  cardBanner: { width: '100%', height: 92 },
  cardBody: { padding: 16 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#27272A' },
  avatarPlaceholder: { justifyContent: 'center', alignItems: 'center' },
  avatarInitial: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  name: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  handle: { color: '#71717A', fontSize: 12 },
  scoreBadge: {
    backgroundColor: '#1A2E22',
    borderWidth: 1,
    borderColor: '#1DB954',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  scoreText: { color: '#1DB954', fontWeight: '900', fontSize: 13 },
  nowPlayingPill: {
    backgroundColor: '#14231A',
    borderWidth: 1,
    borderColor: '#1DB954',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 10,
  },
  nowPlayingText: { color: '#1DB954', fontSize: 12, fontWeight: '700' },
  bio: { color: '#D4D4D8', fontSize: 13, marginBottom: 8 },
  sharedLabel: { color: '#A1A1AA', fontSize: 12, marginBottom: 12 },
  chatBtn: { backgroundColor: '#1DB954', paddingVertical: 11, borderRadius: 20, alignItems: 'center' },
  chatBtnText: { color: '#000000', fontWeight: '800', fontSize: 14 },
});