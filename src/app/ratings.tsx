import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';

const CATEGORIES: Array<'movie' | 'show' | 'game' | 'music'> = [
  'movie',
  'show',
  'game',
  'music',
];

export default function RatingsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [ratings, setRatings] = useState<any[]>([]);

  const [category, setCategory] = useState<'movie' | 'show' | 'game' | 'music'>('movie');
  const [title, setTitle] = useState('');
  const [score, setScore] = useState(5);
  const [review, setReview] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadRatings = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }
      setUserId(user.id);

      const { data, error } = await supabase
        .from('ratings')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;

      const uids = Array.from(new Set((data || []).map((r) => r.user_id).filter(Boolean)));
      const { data: profs } = uids.length
        ? await supabase.from('profiles').select('id, username, display_name').in('id', uids)
        : { data: [] };
      const map = new Map((profs || []).map((p) => [p.id, p]));
      setRatings((data || []).map((r) => ({ ...r, profile: map.get(r.user_id) || null })));
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not load ratings.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadRatings();
  }, [loadRatings]);

  const handleSubmit = async () => {
    if (!userId || !title.trim()) {
      Alert.alert('Title required', 'Enter what you are rating.');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.from('ratings').insert({
        user_id: userId,
        category,
        title: title.trim(),
        score,
        review: review.trim() || null,
      });
      if (error) throw error;

      setTitle('');
      setReview('');
      setScore(5);
      await loadRatings();
    } catch (err: any) {
      Alert.alert('Could not save', err?.message || 'Try again.');
    } finally {
      setSubmitting(false);
    }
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
            loadRatings();
          }}
          tintColor="#1DB954"
        />
      }
    >
      <Text style={styles.header}>Ratings</Text>
      <Text style={styles.subHeader}>Score movies, shows, games, and music</Text>

      <View style={styles.composer}>
        <View style={styles.catRow}>
          {CATEGORIES.map((c) => {
            const active = category === c;
            return (
              <TouchableOpacity
                key={c}
                style={[styles.catChip, active && styles.catActive]}
                onPress={() => setCategory(c)}
              >
                <Text style={[styles.catText, active && styles.catTextActive]}>{c}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <TextInput
          style={styles.input}
          placeholder="Title (e.g. Kingdom, Sekiro, Rurouni Kenshin)"
          placeholderTextColor="#71717A"
          value={title}
          onChangeText={setTitle}
        />

        <View style={styles.starsRow}>
          {[1, 2, 3, 4, 5].map((n) => (
            <TouchableOpacity key={n} onPress={() => setScore(n)}>
              <Ionicons
                name={n <= score ? 'star' : 'star-outline'}
                size={24}
                color="#1DB954"
              />
            </TouchableOpacity>
          ))}
        </View>

        <TextInput
          style={styles.input}
          placeholder="Quick take (optional)"
          placeholderTextColor="#71717A"
          value={review}
          onChangeText={setReview}
        />

        <TouchableOpacity style={styles.submitBtn} onPress={handleSubmit} disabled={submitting}>
          <Text style={styles.submitText}>{submitting ? 'Posting...' : 'Post Rating'}</Text>
        </TouchableOpacity>
      </View>

      {ratings.map((item) => (
        <View key={item.id} style={styles.card}>
          <View style={styles.cardTop}>
            <Text style={styles.badge}>{item.category.toUpperCase()}</Text>
            <Text style={styles.scoreText}>{'★'.repeat(item.score)} ({item.score}/5)</Text>
          </View>
          <Text style={styles.itemTitle}>{item.title}</Text>
          {item.review ? <Text style={styles.review}>{item.review}</Text> : null}
          <Text style={styles.author}>@{item.profile?.username || 'vyber'}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0F' },
  center: { justifyContent: 'center', alignItems: 'center' },
  content: { padding: 20, paddingTop: 58, paddingBottom: 48 },
  header: { color: '#FFFFFF', fontSize: 28, fontWeight: '900' },
  subHeader: { color: '#A1A1AA', fontSize: 13, marginTop: 4, marginBottom: 16 },
  composer: {
    backgroundColor: '#18181B',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 20,
  },
  catRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  catChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#27272A',
    backgroundColor: '#0D0D0F',
    alignItems: 'center',
  },
  catActive: { borderColor: '#1DB954', backgroundColor: '#14231A' },
  catText: { color: '#A1A1AA', fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
  catTextActive: { color: '#1DB954' },
  input: {
    backgroundColor: '#0D0D0F',
    color: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#27272A',
    padding: 12,
    fontSize: 14,
    marginBottom: 12,
  },
  starsRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  submitBtn: { backgroundColor: '#1DB954', padding: 14, borderRadius: 24, alignItems: 'center' },
  submitText: { color: '#000000', fontWeight: '800', fontSize: 15 },
  card: {
    backgroundColor: '#18181B',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 12,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  badge: { color: '#1DB954', fontSize: 11, fontWeight: '800' },
  scoreText: { color: '#FACC15', fontSize: 12, fontWeight: '800' },
  itemTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  review: { color: '#D4D4D8', fontSize: 13, marginTop: 4 },
  author: { color: '#71717A', fontSize: 12, marginTop: 8 },
});