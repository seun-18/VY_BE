import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Modal,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';

type OnlineMember = {
  user_id: string;
  username: string;
  display_name: string;
  status: 'online' | 'available_to_call';
};

export default function CommunitiesScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [myProfile, setMyProfile] = useState<any>(null);

  const [onlineMembers, setOnlineMembers] = useState<OnlineMember[]>([]);
  const [callAvailable, setCallAvailable] = useState(true);
  const presenceChannelRef = useRef<any>(null);

  const [communities, setCommunities] = useState<any[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [roomTopic, setRoomTopic] = useState('');
  const [roomDesc, setRoomDesc] = useState('');
  const [creatingRoom, setCreatingRoom] = useState(false);

  const [activeRoom, setActiveRoom] = useState<any | null>(null);
  const [roomMessages, setRoomMessages] = useState<any[]>([]);
  const [msgDraft, setMsgDraft] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const roomChannelRef = useRef<any>(null);

  const loadCommunities = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }
      setUserId(user.id);

      const [{ data: profile }, { data: rooms, error }] = await Promise.all([
        supabase.from('profiles').select('id, username, display_name').eq('id', user.id).maybeSingle(),
        supabase.from('communities').select('*').order('created_at', { ascending: false }),
      ]);
      if (error) throw error;

      setMyProfile(profile);
      setCommunities(rooms || []);
    } catch (err: any) {
      Alert.alert('Couldn’t load rooms', err?.message || 'Try refreshing.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadCommunities();
  }, [loadCommunities]);

  // Realtime Presence ("Who's Online" + available to call)
  useEffect(() => {
    if (!userId) return;

    const channel = supabase.channel('vybe-presence', {
      config: { presence: { key: userId } },
    });
    presenceChannelRef.current = channel;

    const syncMembers = () => {
      const state = channel.presenceState() as Record<string, any[]>;
      const list: OnlineMember[] = [];
      Object.entries(state).forEach(([uid, metas]) => {
        const latest = metas?.[metas.length - 1];
        if (latest) {
          list.push({
            user_id: uid,
            username: latest.username || 'vyber',
            display_name: latest.display_name || latest.username || 'VYBE User',
            status: latest.status || 'online',
          });
        }
      });
      setOnlineMembers(list);
    };

    channel
      .on('presence', { event: 'sync' }, syncMembers)
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            user_id: userId,
            username: myProfile?.username || 'vyber',
            display_name: myProfile?.display_name || myProfile?.username || 'VYBE User',
            status: callAvailable ? 'available_to_call' : 'online',
          });
        }
      });

    return () => {
      supabase.removeChannel(channel);
      presenceChannelRef.current = null;
    };
  }, [userId, myProfile?.username, myProfile?.display_name, callAvailable]);

  const loadRoomMessages = async (communityId: string) => {
    const { data, error } = await supabase
      .from('community_messages')
      .select('*')
      .eq('community_id', communityId)
      .order('created_at', { ascending: true })
      .limit(100);
    if (error) return;

    const uids = Array.from(new Set((data || []).map((m) => m.user_id).filter(Boolean)));
    const { data: profs } = uids.length
      ? await supabase.from('profiles').select('id, username, display_name').in('id', uids)
      : { data: [] };
    const pMap = new Map((profs || []).map((p) => [p.id, p]));
    setRoomMessages((data || []).map((m) => ({ ...m, profile: pMap.get(m.user_id) || null })));
  };

  const openRoom = async (room: any) => {
    setActiveRoom(room);
    await loadRoomMessages(room.id);

    if (roomChannelRef.current) {
      supabase.removeChannel(roomChannelRef.current);
    }

    const ch = supabase
      .channel(`community-room:${room.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'community_messages', filter: `community_id=eq.${room.id}` },
        async () => {
          await loadRoomMessages(room.id);
        }
      )
      .subscribe();
    roomChannelRef.current = ch;
  };

  const closeRoom = () => {
    if (roomChannelRef.current) {
      supabase.removeChannel(roomChannelRef.current);
      roomChannelRef.current = null;
    }
    setActiveRoom(null);
    setRoomMessages([]);
  };

  const handleSendRoomMessage = async () => {
    if (!userId || !activeRoom || !msgDraft.trim()) return;
    setSendingMsg(true);
    try {
      const { error } = await supabase.from('community_messages').insert({
        community_id: activeRoom.id,
        user_id: userId,
        content: msgDraft.trim(),
      });
      if (error) throw error;
      setMsgDraft('');
      await loadRoomMessages(activeRoom.id);
    } catch (err: any) {
      Alert.alert('Send failed', err?.message || 'Try again.');
    } finally {
      setSendingMsg(false);
    }
  };

  const handleCreateRoom = async () => {
    if (!userId || !roomName.trim() || !roomTopic.trim()) {
      Alert.alert('Missing details', 'Add a room name and topic.');
      return;
    }
    setCreatingRoom(true);
    try {
      const { error } = await supabase.from('communities').insert({
        name: roomName.trim(),
        topic: roomTopic.trim(),
        description: roomDesc.trim() || null,
        created_by: userId,
      });
      if (error) throw error;
      setRoomName('');
      setRoomTopic('');
      setRoomDesc('');
      setCreateOpen(false);
      await loadCommunities();
    } catch (err: any) {
      Alert.alert('Couldn’t create room', err?.message || 'Try another name.');
    } finally {
      setCreatingRoom(false);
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
            loadCommunities();
          }}
          tintColor="#1DB954"
        />
      }
    >
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.header}>Communities</Text>
          <Text style={styles.subHeader}>Open group rooms & live presence</Text>
        </View>
        <TouchableOpacity style={styles.addBtn} onPress={() => setCreateOpen(true)}>
          <Ionicons name="add" size={18} color="#000000" />
          <Text style={styles.addBtnText}>New Room</Text>
        </TouchableOpacity>
      </View>

      {/* Who's Online Strip */}
      <View style={styles.presenceCard}>
        <View style={styles.presenceTop}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={styles.onlineDot} />
            <Text style={styles.presenceTitle}>Who’s Online ({onlineMembers.length})</Text>
          </View>
          <TouchableOpacity
            style={[styles.availPill, callAvailable && styles.availPillActive]}
            onPress={() => setCallAvailable((prev) => !prev)}
          >
            <Text style={[styles.availText, callAvailable && styles.availTextActive]}>
              {callAvailable ? 'Open to Calls' : 'Online Only'}
            </Text>
          </TouchableOpacity>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {onlineMembers.length === 0 ? (
            <Text style={styles.emptySmall}>You’re the first one in the lobby.</Text>
          ) : (
            onlineMembers.map((m) => (
              <TouchableOpacity
                key={m.user_id}
                style={styles.memberChip}
                onPress={() => {
                  if (m.user_id !== userId) router.push(`/chat/${m.user_id}`);
                }}
              >
                <View
                  style={[
                    styles.miniDot,
                    { backgroundColor: m.status === 'available_to_call' ? '#1DB954' : '#60A5FA' },
                  ]}
                />
                <Text style={styles.memberName}>@{m.username}</Text>
                {m.status === 'available_to_call' && (
                  <Ionicons name="call" size={12} color="#1DB954" />
                )}
              </TouchableOpacity>
            ))
          )}
        </ScrollView>
      </View>

      {/* Topic Rooms */}
      {communities.map((room) => (
        <TouchableOpacity key={room.id} style={styles.roomCard} onPress={() => openRoom(room)}>
          <View style={styles.roomTop}>
            <Text style={styles.roomName}>{room.name}</Text>
            <View style={styles.topicBadge}>
              <Text style={styles.topicText}>{room.topic}</Text>
            </View>
          </View>
          {room.description ? <Text style={styles.roomDesc}>{room.description}</Text> : null}
          <Text style={styles.joinHint}>Tap to join open chat →</Text>
        </TouchableOpacity>
      ))}

      {/* Create Room Modal */}
      <Modal visible={createOpen} transparent animationType="slide">
        <View style={styles.backdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Create Topic Room</Text>
              <TouchableOpacity onPress={() => setCreateOpen(false)}>
                <Ionicons name="close" size={22} color="#A1A1AA" />
              </TouchableOpacity>
            </View>
            <TextInput
              style={styles.input}
              placeholder="Room name"
              placeholderTextColor="#71717A"
              value={roomName}
              onChangeText={setRoomName}
            />
            <TextInput
              style={styles.input}
              placeholder="Topic (e.g. Music, Football, Movies)"
              placeholderTextColor="#71717A"
              value={roomTopic}
              onChangeText={setRoomTopic}
            />
            <TextInput
              style={[styles.input, { height: 76 }]}
              placeholder="What do members talk about here?"
              placeholderTextColor="#71717A"
              multiline
              value={roomDesc}
              onChangeText={setRoomDesc}
            />
            <TouchableOpacity style={styles.primaryBtn} onPress={handleCreateRoom} disabled={creatingRoom}>
              <Text style={styles.primaryBtnText}>{creatingRoom ? 'Creating...' : 'Create Room'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Open Group Chat Modal */}
      <Modal visible={!!activeRoom} transparent animationType="fade">
        <View style={styles.backdrop}>
          <View style={[styles.modalCard, { height: '84%' }]}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>{activeRoom?.name}</Text>
                <Text style={styles.subHeader}>Anyone in this room can message freely</Text>
              </View>
              <TouchableOpacity onPress={closeRoom}>
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ flex: 1, marginBottom: 12 }}>
              {roomMessages.map((m) => {
                const mine = m.user_id === userId;
                return (
                  <View key={m.id} style={[styles.msgBubble, mine && styles.msgMine]}>
                    <Text style={[styles.msgAuthor, mine && { color: '#000000' }]}>
                      @{m.profile?.username || 'member'}
                    </Text>
                    <Text style={[styles.msgBody, mine && { color: '#000000' }]}>{m.content}</Text>
                  </View>
                );
              })}
            </ScrollView>

            <View style={styles.composerRow}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                placeholder="Message the room..."
                placeholderTextColor="#71717A"
                value={msgDraft}
                onChangeText={setMsgDraft}
              />
              <TouchableOpacity style={styles.sendBtn} onPress={handleSendRoomMessage} disabled={sendingMsg}>
                <Ionicons name="send" size={16} color="#000000" />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0F' },
  center: { justifyContent: 'center', alignItems: 'center' },
  content: { padding: 20, paddingTop: 58, paddingBottom: 48 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  header: { color: '#FFFFFF', fontSize: 28, fontWeight: '900' },
  subHeader: { color: '#A1A1AA', fontSize: 13 },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#1DB954', paddingVertical: 10, paddingHorizontal: 14, borderRadius: 20 },
  addBtnText: { color: '#000000', fontWeight: '800', fontSize: 13 },
  presenceCard: { backgroundColor: '#18181B', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: '#27272A', marginBottom: 18 },
  presenceTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  onlineDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#1DB954' },
  presenceTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  availPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, borderWidth: 1, borderColor: '#3F3F46' },
  availPillActive: { borderColor: '#1DB954', backgroundColor: '#14231A' },
  availText: { color: '#A1A1AA', fontSize: 11, fontWeight: '700' },
  availTextActive: { color: '#1DB954' },
  emptySmall: { color: '#71717A', fontSize: 13 },
  memberChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#0D0D0F', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: '#27272A' },
  miniDot: { width: 7, height: 7, borderRadius: 4 },
  memberName: { color: '#E4E4E7', fontSize: 12, fontWeight: '700' },
  roomCard: { backgroundColor: '#18181B', borderRadius: 18, padding: 16, borderWidth: 1, borderColor: '#27272A', marginBottom: 12 },
  roomTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  roomName: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  topicBadge: { backgroundColor: '#14231A', borderWidth: 1, borderColor: '#1DB954', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  topicText: { color: '#1DB954', fontSize: 11, fontWeight: '800' },
  roomDesc: { color: '#A1A1AA', fontSize: 13, marginBottom: 8 },
  joinHint: { color: '#1DB954', fontSize: 12, fontWeight: '700' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: '#18181B', borderRadius: 20, padding: 18, borderWidth: 1, borderColor: '#27272A' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  input: { backgroundColor: '#0D0D0F', color: '#FFFFFF', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#27272A', marginBottom: 12, fontSize: 14 },
  primaryBtn: { backgroundColor: '#1DB954', padding: 14, borderRadius: 24, alignItems: 'center' },
  primaryBtnText: { color: '#000000', fontWeight: '800', fontSize: 15 },
  msgBubble: { maxWidth: '82%', backgroundColor: '#0D0D0F', borderWidth: 1, borderColor: '#27272A', borderRadius: 14, padding: 10, marginBottom: 8, alignSelf: 'flex-start' },
  msgMine: { backgroundColor: '#1DB954', borderColor: '#1DB954', alignSelf: 'flex-end' },
  msgAuthor: { color: '#1DB954', fontSize: 11, fontWeight: '800', marginBottom: 2 },
  msgBody: { color: '#FFFFFF', fontSize: 14 },
  composerRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  sendBtn: { backgroundColor: '#1DB954', padding: 13, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
});