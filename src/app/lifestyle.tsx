import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TextInput, TouchableOpacity, StyleSheet,
  RefreshControl, Alert, ActivityIndicator,
} from 'react-native';
import { supabase } from '../../lib/supabase';

export default function LifestyleScreen() {
  const [posts, setPosts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [caption, setCaption] = useState('');
  const [musicOverlay, setMusicOverlay] = useState('');
  const [tagText, setTagText] = useState('afrobeats, night-owl');

  const loadFeed = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('lifestyle_posts')
        .select('*, profiles:user_id(display_name, username, avatar_url)')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setPosts(data || []);
    } catch (e: any) {
      Alert.alert('Feed Error', e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { loadFeed(); }, [loadFeed]);

  const publishPost = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || !caption.trim()) return;
    const tags = tagText.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
    const { error } = await supabase.from('lifestyle_posts').insert({
      user_id: user.id,
      caption: caption.trim(),
      music_overlay: musicOverlay.trim() || null,
      tags,
    });
    if (error) return Alert.alert('Post Failed', error.message);
    setCaption('');
    setMusicOverlay('');
    loadFeed();
  };

  if (loading) return <View style={styles.center}><ActivityIndicator color="#1DB954" /></View>;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadFeed(); }} tintColor="#1DB954" />}
    >
      <Text style={styles.title}>Lifestyle</Text>
      <View style={styles.composer}>
        <TextInput style={styles.input} placeholder="Drop a moment or fit check..." placeholderTextColor="#71717A" value={caption} onChangeText={setCaption} />
        <TextInput style={styles.input} placeholder="Music overlay (e.g. BNXN - Fi Mi Sile)" placeholderTextColor="#71717A" value={musicOverlay} onChangeText={setMusicOverlay} />
        <TextInput style={styles.input} placeholder="Tags (comma separated)" placeholderTextColor="#71717A" value={tagText} onChangeText={setTagText} />
        <TouchableOpacity style={styles.btn} onPress={publishPost}>
          <Text style={styles.btnText}>Post to Lifestyle</Text>
        </TouchableOpacity>
      </View>

      {posts.map((p) => (
        <View key={p.id} style={styles.card}>
          <Text style={styles.author}>@{p.profiles?.username || 'vybe_user'}</Text>
          <Text style={styles.caption}>{p.caption}</Text>
          {p.music_overlay ? <Text style={styles.music}>♪ {p.music_overlay}</Text> : null}
          <Text style={styles.tags}>{(p.tags || []).map((t: string) => `#${t}`).join('  ')}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0F' },
  center: { flex: 1, backgroundColor: '#0D0D0F', justifyContent: 'center', alignItems: 'center' },
  content: { padding: 20, paddingTop: 60, paddingBottom: 48 },
  title: { color: '#FFF', fontSize: 28, fontWeight: '900', marginBottom: 16 },
  composer: { backgroundColor: '#18181B', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: '#27272A', marginBottom: 20 },
  input: { backgroundColor: '#0D0D0F', color: '#FFF', borderRadius: 12, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: '#27272A' },
  btn: { backgroundColor: '#1DB954', padding: 13, borderRadius: 24, alignItems: 'center' },
  btnText: { color: '#000', fontWeight: '800' },
  card: { backgroundColor: '#18181B', borderRadius: 18, padding: 16, borderWidth: 1, borderColor: '#27272A', marginBottom: 14 },
  author: { color: '#A1A1AA', fontSize: 12, fontWeight: '700', marginBottom: 6 },
  caption: { color: '#FFF', fontSize: 15, fontWeight: '600' },
  music: { color: '#1DB954', fontSize: 13, fontWeight: '700', marginTop: 8 },
  tags: { color: '#71717A', fontSize: 12, marginTop: 8 },
});