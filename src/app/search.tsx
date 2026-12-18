import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';
import { getBlockedUserIds } from '../../lib/safety';

export default function SearchScreen() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [people, setPeople] = useState<any[]>([]);
  const [posts, setPosts] = useState<any[]>([]);
  const [communities, setCommunities] = useState<any[]>([]);

  const runSearch = useCallback(async (raw: string) => {
    const q = raw.trim();
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const blocked = user ? await getBlockedUserIds(user.id) : new Set<string>();

      const pattern = `%${q}%`;

      const [peopleRes, postsRes, roomsRes] = await Promise.all([
        q
          ? supabase
              .from('profiles')
              .select('id, username, display_name, bio, now_playing_track')
              .or(`username.ilike.${pattern},display_name.ilike.${pattern},bio.ilike.${pattern}`)
              .limit(20)
          : supabase
              .from('profiles')
              .select('id, username, display_name, bio, now_playing_track')
              .limit(10),
        q
          ? supabase
              .from('lifestyle_posts')
              .select('id, user_id, caption, music_overlay, created_at')
              .ilike('caption', pattern)
              .order('created_at', { ascending: false })
              .limit(20)
          : supabase
              .from('lifestyle_posts')
              .select('id, user_id, caption, music_overlay, created_at')
              .order('created_at', { ascending: false })
              .limit(10),
        q
          ? supabase
              .from('communities')
              .select('id, name, topic, description')
              .or(`name.ilike.${pattern},topic.ilike.${pattern}`)
              .limit(20)
          : supabase
              .from('communities')
              .select('id, name, topic, description')
              .limit(10),
      ]);

      setPeople((peopleRes.data || []).filter((p) => !blocked.has(p.id)));
      setPosts((postsRes.data || []).filter((p) => !blocked.has(p.user_id)));
      setCommunities(roomsRes.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      runSearch(query);
    }, 220);
    return () => clearTimeout(timer);
  }, [query, runSearch]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.header}>Search</Text>
      <Text style={styles.subHeader}>Find people, lifestyle posts, and topic rooms</Text>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color="#71717A" />
        <TextInput
          style={styles.input}
          placeholder="Search handles, vibes, posts, rooms..."
          placeholderTextColor="#71717A"
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
        />
        {query.length > 0 && (
          <TouchableOpacity onPress={() => setQuery('')}>
            <Ionicons name="close-circle" size={18} color="#71717A" />
          </TouchableOpacity>
        )}
      </View>

      {loading ? (
        <ActivityIndicator color="#1DB954" style={{ marginTop: 24 }} />
      ) : (
        <>
          <Text style={styles.section}>People ({people.length})</Text>
          {people.map((p) => (
            <TouchableOpacity
              key={p.id}
              style={styles.card}
              onPress={() => router.push(`/chat/${p.id}`)}
            >
              <Text style={styles.cardTitle}>
                {p.display_name || p.username || 'VYBE Member'}
              </Text>
              <Text style={styles.meta}>@{p.username || 'user'}</Text>
              {p.now_playing_track ? (
                <Text style={styles.music}>♪ {p.now_playing_track}</Text>
              ) : null}
            </TouchableOpacity>
          ))}

          <Text style={styles.section}>Lifestyle Posts ({posts.length})</Text>
          {posts.map((post) => (
            <TouchableOpacity
              key={post.id}
              style={styles.card}
              onPress={() => router.push('/lifestyle')}
            >
              <Text style={styles.cardTitle}>{post.caption}</Text>
              {post.music_overlay ? (
                <Text style={styles.music}>♪ {post.music_overlay}</Text>
              ) : null}
            </TouchableOpacity>
          ))}

          <Text style={styles.section}>Communities ({communities.length})</Text>
          {communities.map((room) => (
            <TouchableOpacity
              key={room.id}
              style={styles.card}
              onPress={() => router.push('/communities')}
            >
              <Text style={styles.cardTitle}>{room.name}</Text>
              <Text style={styles.meta}>{room.topic}</Text>
            </TouchableOpacity>
          ))}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0F' },
  content: { padding: 20, paddingTop: 58, paddingBottom: 48 },
  header: { color: '#FFFFFF', fontSize: 28, fontWeight: '900' },
  subHeader: { color: '#A1A1AA', fontSize: 13, marginTop: 4, marginBottom: 16 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#18181B',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#27272A',
    paddingHorizontal: 14,
  },
  input: { flex: 1, color: '#FFFFFF', paddingVertical: 14, fontSize: 15 },
  section: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', marginTop: 22, marginBottom: 10 },
  card: {
    backgroundColor: '#18181B',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 10,
  },
  cardTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  meta: { color: '#A1A1AA', fontSize: 12, marginTop: 2 },
  music: { color: '#1DB954', fontSize: 12, fontWeight: '700', marginTop: 6 },
});