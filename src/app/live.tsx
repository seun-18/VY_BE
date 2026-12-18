import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';
import { VYBE_THEME } from '../constants/vybeTheme';

export default function LiveScreen() {
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [streams, setStreams] = useState<any[]>([]);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Music');
  const [activeStream, setActiveStream] = useState<any | null>(null);
  const [chatLines, setChatLines] = useState<Array<{ id: string; text: string }>>([]);
  const [draft, setDraft] = useState('');
  const channelRef = useRef<any>(null);

  const loadStreams = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }
      setUserId(user.id);

      const { data } = await supabase
        .from('live_streams')
        .select('*')
        .eq('is_live', true)
        .order('started_at', { ascending: false });
      setStreams(data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStreams();
  }, [loadStreams]);

  const startStream = async () => {
    if (!userId || !title.trim()) {
      Alert.alert('Title needed', 'Give your live room a name.');
      return;
    }
    const { data, error } = await supabase
      .from('live_streams')
      .insert({ host_id: userId, title: title.trim(), category, is_live: true })
      .select()
      .single();
    if (error) {
      Alert.alert('Error', error.message);
      return;
    }
    setTitle('');
    await loadStreams();
    joinStream(data);
  };

  const joinStream = (stream: any) => {
    if (channelRef.current) supabase.removeChannel(channelRef.current);
    setActiveStream(stream);
    setChatLines([]);

    const ch = supabase
      .channel(`vybe-live:${stream.id}`)
      .on('broadcast', { event: 'chat' }, ({ payload }: any) => {
        setChatLines((prev) => [...prev.slice(-60), { id: String(Date.now() + Math.random()), text: payload.text }]);
      })
      .subscribe();
    channelRef.current = ch;
  };

  const sendLiveChat = async () => {
    if (!channelRef.current || !draft.trim()) return;
    await channelRef.current.send({
      type: 'broadcast',
      event: 'chat',
      payload: { text: draft.trim() },
    });
    setDraft('');
  };

  const endStream = async (streamId: string) => {
    await supabase.from('live_streams').update({ is_live: false }).eq('id', streamId);
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }
    setActiveStream(null);
    await loadStreams();
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={VYBE_THEME.colors.accent} size="large" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.header}>Live & Group Rooms</Text>
      <Text style={styles.sub}>Music sessions, gaming lobbies, and open group calls</Text>

      <View style={styles.card}>
        <TextInput
          style={styles.input}
          placeholder="Start a live room (e.g. Late Night Afrobeats)"
          placeholderTextColor={VYBE_THEME.colors.textMuted}
          value={title}
          onChangeText={setTitle}
        />
        <View style={styles.catRow}>
          {['Music', 'Gaming', 'Hangout'].map((c) => (
            <TouchableOpacity
              key={c}
              style={[styles.catChip, category === c && styles.catActive]}
              onPress={() => setCategory(c)}
            >
              <Text style={[styles.catText, category === c && { color: '#000' }]}>{c}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity style={styles.btn} onPress={startStream}>
          <Text style={styles.btnText}>Go Live</Text>
        </TouchableOpacity>
      </View>

      {streams.map((s) => (
        <TouchableOpacity key={s.id} style={styles.streamCard} onPress={() => joinStream(s)}>
          <View style={styles.livePill}>
            <Ionicons name="radio" size={14} color="#EF4444" />
            <Text style={styles.liveText}>LIVE · {s.category}</Text>
          </View>
          <Text style={styles.streamTitle}>{s.title}</Text>
        </TouchableOpacity>
      ))}

      {activeStream && (
        <View style={styles.card}>
          <View style={styles.roomTop}>
            <Text style={styles.streamTitle}>{activeStream.title}</Text>
            {activeStream.host_id === userId && (
              <TouchableOpacity onPress={() => endStream(activeStream.id)}>
                <Text style={{ color: '#EF4444', fontWeight: '800' }}>End</Text>
              </TouchableOpacity>
            )}
          </View>
          <Text style={styles.sub}>
            Group call signaling active (connect LiveKit/Agora token endpoint for multi-peer SFU video).
          </Text>
          {chatLines.map((line) => (
            <Text key={line.id} style={styles.chatLine}>{line.text}</Text>
          ))}
          <View style={styles.row}>
            <TextInput
              style={[styles.input, { flex: 1, marginBottom: 0 }]}
              placeholder="Say something in the room..."
              placeholderTextColor={VYBE_THEME.colors.textMuted}
              value={draft}
              onChangeText={setDraft}
            />
            <TouchableOpacity style={styles.sendBtn} onPress={sendLiveChat}>
              <Ionicons name="send" size={16} color="#000" />
            </TouchableOpacity>
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: VYBE_THEME.colors.bg },
  center: { justifyContent: 'center', alignItems: 'center' },
  content: { padding: 20, paddingTop: 58, paddingBottom: 56, gap: 14 },
  header: { color: VYBE_THEME.colors.text, fontSize: 28, fontWeight: '900' },
  sub: { color: VYBE_THEME.colors.textMuted, fontSize: 13 },
  card: { backgroundColor: VYBE_THEME.colors.surface, borderRadius: VYBE_THEME.radii.card, borderWidth: 1, borderColor: VYBE_THEME.colors.border, padding: 16, gap: 10 },
  input: { backgroundColor: VYBE_THEME.colors.bg, color: VYBE_THEME.colors.text, borderRadius: 12, borderWidth: 1, borderColor: VYBE_THEME.colors.border, padding: 12, fontSize: 14 },
  catRow: { flexDirection: 'row', gap: 8 },
  catChip: { flex: 1, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: VYBE_THEME.colors.border, alignItems: 'center' },
  catActive: { backgroundColor: VYBE_THEME.colors.accent, borderColor: VYBE_THEME.colors.accent },
  catText: { color: VYBE_THEME.colors.text, fontWeight: '700', fontSize: 12 },
  btn: { backgroundColor: VYBE_THEME.colors.accent, padding: 14, borderRadius: 999, alignItems: 'center' },
  btnText: { color: '#000', fontWeight: '900' },
  streamCard: { backgroundColor: VYBE_THEME.colors.surface, borderRadius: 16, borderWidth: 1, borderColor: VYBE_THEME.colors.border, padding: 14, gap: 6 },
  livePill: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveText: { color: '#EF4444', fontSize: 11, fontWeight: '800' },
  streamTitle: { color: VYBE_THEME.colors.text, fontSize: 16, fontWeight: '800' },
  roomTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chatLine: { color: VYBE_THEME.colors.text, fontSize: 13, backgroundColor: VYBE_THEME.colors.bg, padding: 8, borderRadius: 10 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  sendBtn: { backgroundColor: VYBE_THEME.colors.accent, padding: 12, borderRadius: 12 },
});