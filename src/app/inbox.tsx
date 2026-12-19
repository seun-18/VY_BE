import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { router } from 'expo-router';
import { supabase } from '../../lib/supabase';

interface VybeRequest {
  id: string;
  sender_id: string;
  receiver_id: string;
  status: 'pending' | 'accepted' | 'declined';
  icebreaker: string | null;
  created_at: string;
  sender?: { display_name: string | null; username: string | null };
  receiver?: { display_name: string | null; username: string | null };
}

export default function InboxScreen() {
  const [userId, setUserId] = useState<string | null>(null);
  const [requests, setRequests] = useState<VybeRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadInbox = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);

      const { data, error } = await supabase
        .from('vybe_requests')
        .select(`
          id, sender_id, receiver_id, status, icebreaker, created_at,
          sender:profiles!vybe_requests_sender_id_fkey(display_name, username),
          receiver:profiles!vybe_requests_receiver_id_fkey(display_name, username)
        `)
        .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`)
        .neq('status', 'declined')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setRequests((data as any) || []);
    } catch (err) {
      console.error('Error loading inbox:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadInbox();
  }, []);

  const updateStatus = async (requestId: string, status: 'accepted' | 'declined') => {
    try {
      const { error } = await supabase
        .from('vybe_requests')
        .update({ status })
        .eq('id', requestId);

      if (error) throw error;
      loadInbox();
    } catch (err) {
      console.error('Error updating request:', err);
    }
  };

  const pendingIncoming = requests.filter(
    (r) => r.status === 'pending' && r.receiver_id === userId
  );
  const acceptedMatches = requests.filter((r) => r.status === 'accepted');

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color="#1DB954" size="large" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.header}>Inbox</Text>

      <FlatList
        data={[]}
        renderItem={() => null}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadInbox();
            }}
            tintColor="#1DB954"
          />
        }
        ListHeaderComponent={
          <>
            <Text style={styles.sectionTitle}>
              Pending Requests ({pendingIncoming.length})
            </Text>
            {pendingIncoming.length === 0 ? (
              <Text style={styles.emptyText}>No new Vybe requests yet.</Text>
            ) : (
              pendingIncoming.map((item) => (
                <View key={item.id} style={styles.card}>
                  <Text style={styles.name}>
                    {item.sender?.display_name || item.sender?.username || 'VYBE User'}
                  </Text>
                  {item.icebreaker ? (
                    <Text style={styles.icebreaker}>{item.icebreaker}</Text>
                  ) : null}
                  <View style={styles.actionsRow}>
                    <TouchableOpacity
                      style={styles.acceptButton}
                      onPress={() => updateStatus(item.id, 'accepted')}
                    >
                      <Text style={styles.acceptText}>Accept</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.declineButton}
                      onPress={() => updateStatus(item.id, 'declined')}
                    >
                      <Text style={styles.declineText}>Decline</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}

            <Text style={[styles.sectionTitle, { marginTop: 28 }]}>
              Active Chats ({acceptedMatches.length})
            </Text>
            {acceptedMatches.length === 0 ? (
              <Text style={styles.emptyText}>
                Accept a request to start chatting!
              </Text>
            ) : (
              acceptedMatches.map((item) => {
                const other = item.sender_id === userId ? item.receiver : item.sender;
                const otherName = other?.display_name || other?.username || 'VYBE Match';
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={styles.chatCard}
                    onPress={() =>
                      router.push({
                        pathname: '/chat/[id]',
                        params: { id: item.id, name: otherName },
                      })
                    }
                  >
                    <View>
                      <Text style={styles.name}>{otherName}</Text>
                      <Text style={styles.chatSub}>Tap to open chat</Text>
                    </View>
                    <Text style={styles.arrow}>→</Text>
                  </TouchableOpacity>
                );
              })
            )}
          </>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0F', paddingHorizontal: 20, paddingTop: 60 },
  centered: { flex: 1, backgroundColor: '#0D0D0F', justifyContent: 'center', alignItems: 'center' },
  header: { fontSize: 28, fontWeight: '800', color: '#FFFFFF', marginBottom: 20 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#FFFFFF', marginBottom: 12 },
  emptyText: { color: '#71717A', fontSize: 14, marginBottom: 8 },
  card: {
    backgroundColor: '#18181B',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  name: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  icebreaker: { color: '#1DB954', fontSize: 13, marginTop: 6 },
  actionsRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  acceptButton: {
    flex: 1,
    backgroundColor: '#1DB954',
    paddingVertical: 10,
    borderRadius: 20,
    alignItems: 'center',
  },
  acceptText: { color: '#000000', fontWeight: '700', fontSize: 14 },
  declineButton: {
    flex: 1,
    backgroundColor: '#27272A',
    paddingVertical: 10,
    borderRadius: 20,
    alignItems: 'center',
  },
  declineText: { color: '#E4E4E7', fontWeight: '600', fontSize: 14 },
  chatCard: {
    backgroundColor: '#18181B',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#27272A',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  chatSub: { color: '#71717A', fontSize: 13, marginTop: 2 },
  arrow: { color: '#1DB954', fontSize: 18, fontWeight: '700' },
});