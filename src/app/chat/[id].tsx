import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { supabase } from '../../../lib/supabase';

export default function ChatScreen() {
  const { id: otherUserId } = useLocalSearchParams<{ id: string }>();
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [otherProfile, setOtherProfile] = useState<any>(null);
  const [request, setRequest] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const loadChat = useCallback(async () => {
    if (!otherUserId) return;
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }
      setUserId(user.id);

      const [{ data: profile }, { data: reqRows }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', otherUserId).single(),
        supabase
          .from('connection_requests')
          .select('*')
          .or(
            `and(sender_id.eq.${user.id},receiver_id.eq.${otherUserId}),and(sender_id.eq.${otherUserId},receiver_id.eq.${user.id})`
          )
          .limit(1),
      ]);

      const activeRequest = reqRows?.[0] || null;
      setOtherProfile(profile);
      setRequest(activeRequest);

      if (activeRequest) {
        const { data: msgRows, error: msgErr } = await supabase
          .from('messages')
          .select('*')
          .eq('request_id', activeRequest.id)
          .order('created_at', { ascending: true });

        if (msgErr) throw msgErr;
        setMessages(msgRows || []);
      } else {
        setMessages([]);
      }
    } catch (err: any) {
      Alert.alert('Chat Error', err.message);
    } finally {
      setLoading(false);
    }
  }, [otherUserId]);

  useEffect(() => {
    loadChat();
  }, [loadChat]);

  const handleSend = async () => {
    if (!userId || !otherUserId) return;
    const text = draft.trim();
    if (!text) return;

    setSending(true);
    try {
      if (!request) {
        // One-message connection rule: send initial request
        const { error } = await supabase.from('connection_requests').insert({
          sender_id: userId,
          receiver_id: otherUserId,
          first_message: text,
          status: 'pending',
        });
        if (error) throw error;
      } else if (request.status === 'accepted') {
        const { error } = await supabase.from('messages').insert({
          request_id: request.id,
          sender_id: userId,
          content: text,
        });
        if (error) throw error;
      }
      setDraft('');
      await loadChat();
    } catch (err: any) {
      Alert.alert('Send Failed', err.message);
    } finally {
      setSending(false);
    }
  };

  const handleRespond = async (status: 'accepted' | 'declined') => {
    if (!request) return;
    try {
      const { error } = await supabase
        .from('connection_requests')
        .update({ status })
        .eq('id', request.id);
      if (error) throw error;

      if (status === 'accepted') {
        const { error: msgErr } = await supabase.from('messages').insert({
          request_id: request.id,
          sender_id: request.sender_id,
          content: request.first_message,
        });
        if (msgErr) throw msgErr;
      }
      await loadChat();
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color="#1DB954" size="large" />
      </View>
    );
  }

  const isReceiverPending = request?.status === 'pending' && request?.receiver_id === userId;
  const isAccepted = request?.status === 'accepted';

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>
          {otherProfile?.display_name || otherProfile?.username || 'Chat'}
        </Text>
      </View>

      <ScrollView style={styles.messages} contentContainerStyle={{ padding: 16 }}>
        {request?.status === 'pending' && (
          <View style={styles.requestCard}>
            <Text style={styles.requestLabel}>
              {isReceiverPending ? 'Connection Request' : 'Waiting for mutual accept'}
            </Text>
            <Text style={styles.requestBody}>“{request.first_message}”</Text>

            {isReceiverPending ? (
              <View style={styles.row}>
                <TouchableOpacity style={styles.acceptBtn} onPress={() => handleRespond('accepted')}>
                  <Text style={styles.acceptText}>Accept</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.declineBtn} onPress={() => handleRespond('declined')}>
                  <Text style={styles.declineText}>Decline</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <Text style={styles.hint}>
                One-message rule active: you can send more messages once they accept.
              </Text>
            )}
          </View>
        )}

        {request?.status === 'declined' && (
          <Text style={styles.hint}>This connection request was declined.</Text>
        )}

        {messages.map((m) => {
          const mine = m.sender_id === userId;
          return (
            <View key={m.id} style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}>
              <Text style={styles.bubbleText}>{m.content}</Text>
            </View>
          );
        })}
      </ScrollView>

      {(!request || isAccepted) && (
        <View style={styles.composer}>
          <TextInput
            style={styles.input}
            value={draft}
            onChangeText={setDraft}
            placeholder={!request ? 'Send your 1 intro message...' : 'Message...'}
            placeholderTextColor="#71717A"
          />
          <TouchableOpacity style={styles.sendBtn} onPress={handleSend} disabled={sending}>
            <Text style={styles.sendText}>{sending ? '...' : 'Send'}</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0F' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingTop: 56,
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#27272A',
  },
  backText: { color: '#1DB954', fontSize: 15, fontWeight: '700' },
  title: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  messages: { flex: 1 },
  requestCard: {
    backgroundColor: '#18181B',
    borderWidth: 1,
    borderColor: '#27272A',
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
  },
  requestLabel: { color: '#1DB954', fontSize: 12, fontWeight: '700', marginBottom: 6 },
  requestBody: { color: '#FFFFFF', fontSize: 15, marginBottom: 12 },
  row: { flexDirection: 'row', gap: 10 },
  acceptBtn: { backgroundColor: '#1DB954', paddingVertical: 10, paddingHorizontal: 18, borderRadius: 20 },
  acceptText: { color: '#000000', fontWeight: '700' },
  declineBtn: { borderWidth: 1, borderColor: '#EF4444', paddingVertical: 10, paddingHorizontal: 18, borderRadius: 20 },
  declineText: { color: '#EF4444', fontWeight: '700' },
  hint: { color: '#A1A1AA', fontSize: 13 },
  bubble: { maxWidth: '80%', padding: 12, borderRadius: 14, marginBottom: 10 },
  bubbleMine: { alignSelf: 'flex-end', backgroundColor: '#1DB954' },
  bubbleOther: { alignSelf: 'flex-start', backgroundColor: '#18181B', borderWidth: 1, borderColor: '#27272A' },
  bubbleText: { color: '#FFFFFF', fontSize: 14 },
  composer: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: '#27272A',
    backgroundColor: '#0D0D0F',
  },
  input: {
    flex: 1,
    backgroundColor: '#18181B',
    color: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  sendBtn: { backgroundColor: '#1DB954', paddingHorizontal: 18, borderRadius: 20, justifyContent: 'center' },
  sendText: { color: '#000000', fontWeight: '700' },
});