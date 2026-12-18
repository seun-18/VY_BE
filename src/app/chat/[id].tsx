import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import { ensureKeyPair, encryptMessage, decryptMessage } from '../../../lib/e2ee';
import SafetyModal from '../../components/SafetyModal';

export default function ChatScreen() {
  const { id: otherUserId } = useLocalSearchParams<{ id: string }>();
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [otherProfile, setOtherProfile] = useState<any>(null);
  const [request, setRequest] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);

  const [myPrivateKey, setMyPrivateKey] = useState<CryptoKey | null>(null);
  const [e2eeEnabled, setE2eeEnabled] = useState(false);
  const [smartIcebreakers, setSmartIcebreakers] = useState<string[]>([]);

  const [callMode, setCallMode] = useState<'none' | 'audio' | 'video'>('none');
  const [callStatus, setCallStatus] = useState<string>('');
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const channelRef = useRef<any>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);

  const canUseE2ee = Boolean(myPrivateKey && otherProfile?.public_key);

  const decryptRows = useCallback(
    async (rows: any[], privKey: CryptoKey | null, peerPubKey: string | null | undefined) => {
      if (!rows.length) return [];
      return Promise.all(
        rows.map(async (m) => {
          const raw = String(m.content || '');
          if (!raw.startsWith('e2ee:')) {
            return { ...m, displayContent: raw, isEncrypted: false };
          }
          if (!privKey || !peerPubKey) {
            return { ...m, displayContent: '[Encrypted DM — key unavailable]', isEncrypted: true };
          }
          const plain = await decryptMessage(raw, privKey, peerPubKey);
          return { ...m, displayContent: plain, isEncrypted: true };
        })
      );
    },
    []
  );

  const loadChat = useCallback(async () => {
    if (!otherUserId) return;
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }
      setUserId(user.id);

      let activePrivKey = myPrivateKey;
      const keyPair = await ensureKeyPair();
      if (keyPair) {
        activePrivKey = keyPair.privateKey;
        setMyPrivateKey(keyPair.privateKey);

        const { data: myProf } = await supabase
          .from('profiles')
          .select('public_key')
          .eq('id', user.id)
          .maybeSingle();

        if (!myProf?.public_key && keyPair.publicKeyJson) {
          await supabase
            .from('profiles')
            .update({ public_key: keyPair.publicKeyJson })
            .eq('id', user.id);
        }
      }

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

        const hydrated = await decryptRows(msgRows || [], activePrivKey, profile?.public_key);
        setMessages(hydrated);
      } else {
        setMessages([]);
      }
    } catch (err: any) {
      Alert.alert('Chat Error', err?.message || 'Could not load chat.');
    } finally {
      setLoading(false);
    }
  }, [otherUserId, myPrivateKey, decryptRows]);

  useEffect(() => {
    loadChat();
  }, [loadChat]);

  useEffect(() => {
    if (!canUseE2ee) setE2eeEnabled(false);
  }, [canUseE2ee]);

  useEffect(() => {
    if (!otherUserId || request) return;
    let active = true;

    const fallback = [
      otherProfile?.now_playing_track
        ? `Saw you're spinning ${otherProfile.now_playing_track} — what's your top track right now?`
        : 'Hey! Our vibe tags line up — what are you locked into this week?',
      'Squad up for a quick match or chill in a room later?',
      'Drop one song, show, or game you’d rate 5/5.',
    ];
    setSmartIcebreakers(fallback);

    supabase.functions
      .invoke('smart-icebreakers', { body: { targetUserId: otherUserId } })
      .then(({ data, error }) => {
        if (!active || error || !Array.isArray(data?.icebreakers) || !data.icebreakers.length) return;
        setSmartIcebreakers(data.icebreakers);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [otherUserId, request, otherProfile?.now_playing_track]);

  const endCall = useCallback(() => {
    pcRef.current?.close();
    pcRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }
    setCallMode('none');
    setCallStatus('');
  }, []);

  useEffect(() => () => endCall(), [endCall]);

  const startCall = async (mode: 'audio' | 'video') => {
    if (request?.status !== 'accepted') {
      Alert.alert('Mutual consent required', 'Both users must accept before calling.');
      return;
    }
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !navigator.mediaDevices) {
      Alert.alert('Call signaling ready', 'Browser WebRTC active on web; add LiveKit/Agora for native.');
      return;
    }

    try {
      setCallMode(mode);
      setCallStatus('Requesting media...');

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: mode === 'video',
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;

      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      pc.ontrack = (event) => {
        if (remoteVideoRef.current && event.streams[0]) {
          remoteVideoRef.current.srcObject = event.streams[0];
        }
      };

      const roomId = [userId, otherUserId].sort().join(':');
      const channel = supabase.channel(`vybe-call:${roomId}`);
      channelRef.current = channel;

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          channel.send({
            type: 'broadcast',
            event: 'ice',
            payload: { from: userId, candidate: event.candidate },
          });
        }
      };

      channel
        .on('broadcast', { event: 'offer' }, async ({ payload }: any) => {
          if (payload.from === userId) return;
          setCallStatus('Incoming call...');
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          channel.send({
            type: 'broadcast',
            event: 'answer',
            payload: { from: userId, sdp: answer },
          });
          setCallStatus('Connected');
        })
        .on('broadcast', { event: 'answer' }, async ({ payload }: any) => {
          if (payload.from === userId) return;
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          setCallStatus('Connected');
        })
        .on('broadcast', { event: 'ice' }, async ({ payload }: any) => {
          if (payload.from === userId || !payload.candidate) return;
          await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
        })
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            setCallStatus('Calling...');
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            channel.send({
              type: 'broadcast',
              event: 'offer',
              payload: { from: userId, sdp: offer, mode },
            });
          }
        });
    } catch (err: any) {
      Alert.alert('Call Failed', err?.message || 'Could not start call.');
      endCall();
    }
  };

  const toggleE2ee = () => {
    if (!canUseE2ee) {
      Alert.alert(
        'Encryption unavailable',
        'Both you and this user need browser E2EE keys active before locking DMs.'
      );
      return;
    }
    setE2eeEnabled((prev) => !prev);
  };

  const handleSend = async () => {
    if (!userId || !otherUserId) return;
    const text = draft.trim();
    if (!text) return;

    setSending(true);
    try {
      let outboundContent = text;
      if (e2eeEnabled && myPrivateKey && otherProfile?.public_key) {
        outboundContent = await encryptMessage(text, myPrivateKey, otherProfile.public_key);
      }

      if (!request) {
        const { error } = await supabase.from('connection_requests').insert({
          sender_id: userId,
          receiver_id: otherUserId,
          first_message: outboundContent,
          status: 'pending',
        });
        if (error) throw error;
      } else if (request.status === 'accepted') {
        const { error } = await supabase.from('messages').insert({
          request_id: request.id,
          sender_id: userId,
          content: outboundContent,
        });
        if (error) throw error;
      }
      setDraft('');
      await loadChat();
    } catch (err: any) {
      Alert.alert('Send Failed', err?.message || 'Could not send message.');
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
      Alert.alert('Error', err?.message || 'Could not update request.');
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color="#00A884" size="large" />
      </View>
    );
  }

  const isReceiverPending = request?.status === 'pending' && request?.receiver_id === userId;
  const isAccepted = request?.status === 'accepted';
  const otherLabel = otherProfile?.display_name || otherProfile?.username || 'Chat';

  const pendingPreview = (() => {
    const raw = String(request?.first_message || '');
    if (!raw.startsWith('e2ee:')) return raw;
    const matched = messages.find((m) => m.content === raw);
    return matched?.displayContent || '[Encrypted intro message]';
  })();

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color="#E9EDEF" />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.headerInfo}
          onPress={() => router.push(`/user/${otherUserId}`)}
        >
          <Text style={styles.title} numberOfLines={1}>
            {otherLabel}
          </Text>
          <Text style={styles.subtitle}>tap for contact info</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={toggleE2ee}
          style={[
            styles.lockBtn,
            e2eeEnabled && styles.lockBtnActive,
            !canUseE2ee && styles.lockBtnDisabled,
          ]}
        >
          <Ionicons
            name={e2eeEnabled ? 'lock-closed' : 'lock-open-outline'}
            size={15}
            color={e2eeEnabled ? '#00A884' : '#8696A0'}
          />
          <Text style={[styles.lockText, e2eeEnabled && { color: '#00A884' }]}>
            {e2eeEnabled ? 'E2EE' : 'Off'}
          </Text>
        </TouchableOpacity>

        {isAccepted && (
          <View style={styles.callActions}>
            <TouchableOpacity style={styles.callBtn} onPress={() => startCall('audio')}>
              <Ionicons name="call" size={16} color="#E9EDEF" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.callBtn} onPress={() => startCall('video')}>
              <Ionicons name="videocam" size={16} color="#E9EDEF" />
            </TouchableOpacity>
          </View>
        )}
        <TouchableOpacity onPress={() => setSafetyOpen(true)} style={styles.safetyBtn}>
          <Ionicons name="ellipsis-vertical" size={18} color="#E9EDEF" />
        </TouchableOpacity>
      </View>

      {callMode !== 'none' && (
        <View style={styles.callBanner}>
          <Text style={styles.callStatusText}>
            {callMode.toUpperCase()} CALL · {callStatus || 'Connecting'}
          </Text>
          {Platform.OS === 'web' && callMode === 'video' && (
            <View style={styles.videoRow}>
              <video ref={localVideoRef as any} autoPlay muted playsInline style={{ width: 140, borderRadius: 10 }} />
              <video ref={remoteVideoRef as any} autoPlay playsInline style={{ width: 140, borderRadius: 10 }} />
            </View>
          )}
          <TouchableOpacity style={styles.hangupBtn} onPress={endCall}>
            <Text style={styles.hangupText}>End Call</Text>
          </TouchableOpacity>
        </View>
      )}

      <ScrollView style={styles.messages} contentContainerStyle={{ padding: 14 }}>
        {request?.status === 'pending' && (
          <View style={styles.requestCard}>
            <Text style={styles.requestLabel}>
              {isReceiverPending ? 'Connection Request' : 'Waiting for mutual accept'}
            </Text>
            <Text style={styles.requestBody}>“{pendingPreview}”</Text>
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
                One-message rule active: full chat and calls unlock after they accept.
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
              <Text style={styles.bubbleText}>{m.displayContent ?? m.content}</Text>
              {m.isEncrypted && (
                <View style={styles.cipherRow}>
                  <Ionicons name="lock-closed" size={10} color="#A7F3D0" />
                  <Text style={styles.cipherLabel}>Encrypted</Text>
                </View>
              )}
            </View>
          );
        })}
      </ScrollView>

      {!request && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.icebreakerScroll}
          contentContainerStyle={styles.icebreakerRow}
        >
          {smartIcebreakers.map((line, i) => (
            <TouchableOpacity key={i} onPress={() => setDraft(line)} style={styles.icebreakerChip}>
              <Text style={styles.icebreakerText}>✨ {line}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {(!request || isAccepted) && (
        <View style={styles.composer}>
          <TextInput
            style={styles.input}
            value={draft}
            onChangeText={setDraft}
            placeholder={
              !request
                ? e2eeEnabled
                  ? 'Send encrypted intro...'
                  : 'Send your 1 intro message...'
                : e2eeEnabled
                  ? 'Encrypted message...'
                  : 'Message'
            }
            placeholderTextColor="#8696A0"
          />
          <TouchableOpacity style={styles.sendBtn} onPress={handleSend} disabled={sending}>
            <Ionicons name="send" size={18} color="#000000" />
          </TouchableOpacity>
        </View>
      )}

      <SafetyModal
        visible={safetyOpen}
        onClose={() => setSafetyOpen(false)}
        reporterId={userId}
        targetType="user"
        targetId={String(otherUserId || '')}
        targetUserId={String(otherUserId || '')}
        targetLabel={otherLabel}
        onBlocked={() => router.replace('/inbox')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B141A' },
  center: { justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 50,
    paddingHorizontal: 14,
    paddingBottom: 12,
    backgroundColor: '#202C33',
  },
  headerInfo: { flex: 1 },
  title: { color: '#E9EDEF', fontSize: 16, fontWeight: '700' },
  subtitle: { color: '#8696A0', fontSize: 11 },
  lockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#111B21',
    borderWidth: 1,
    borderColor: '#2A3942',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 14,
  },
  lockBtnActive: { borderColor: '#00A884', backgroundColor: '#0E241E' },
  lockBtnDisabled: { opacity: 0.6 },
  lockText: { color: '#8696A0', fontSize: 11, fontWeight: '800' },
  callActions: { flexDirection: 'row', gap: 6 },
  callBtn: {
    backgroundColor: '#111B21',
    padding: 8,
    borderRadius: 18,
  },
  safetyBtn: { padding: 4 },
  callBanner: {
    backgroundColor: '#0E241E',
    borderBottomWidth: 1,
    borderBottomColor: '#00A884',
    padding: 14,
    alignItems: 'center',
    gap: 10,
  },
  callStatusText: { color: '#00A884', fontWeight: '800', fontSize: 13 },
  videoRow: { flexDirection: 'row', gap: 10 },
  hangupBtn: { backgroundColor: '#EF4444', paddingHorizontal: 18, paddingVertical: 8, borderRadius: 20 },
  hangupText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  messages: { flex: 1 },
  requestCard: {
    backgroundColor: '#111B21',
    borderWidth: 1,
    borderColor: '#222E35',
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
  },
  requestLabel: { color: '#00A884', fontSize: 12, fontWeight: '700', marginBottom: 6 },
  requestBody: { color: '#E9EDEF', fontSize: 15, marginBottom: 12 },
  row: { flexDirection: 'row', gap: 10 },
  acceptBtn: { backgroundColor: '#00A884', paddingVertical: 10, paddingHorizontal: 18, borderRadius: 20 },
  acceptText: { color: '#000000', fontWeight: '800' },
  declineBtn: { borderWidth: 1, borderColor: '#EF4444', paddingVertical: 10, paddingHorizontal: 18, borderRadius: 20 },
  declineText: { color: '#EF4444', fontWeight: '800' },
  hint: { color: '#8696A0', fontSize: 13 },
  bubble: { maxWidth: '80%', padding: 11, borderRadius: 12, marginBottom: 8 },
  bubbleMine: { alignSelf: 'flex-end', backgroundColor: '#005C4B', borderTopRightRadius: 2 },
  bubbleOther: { alignSelf: 'flex-start', backgroundColor: '#202C33', borderTopLeftRadius: 2 },
  bubbleText: { color: '#E9EDEF', fontSize: 14, lineHeight: 20 },
  cipherRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4, alignSelf: 'flex-end' },
  cipherLabel: { fontSize: 10, fontWeight: '700', color: '#A7F3D0' },
  icebreakerScroll: { maxHeight: 46, paddingHorizontal: 12, marginBottom: 4 },
  icebreakerRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  icebreakerChip: {
    backgroundColor: '#111B21',
    borderColor: '#222E35',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  icebreakerText: { color: '#00A884', fontSize: 12, fontWeight: '700' },
  composer: {
    flexDirection: 'row',
    gap: 8,
    padding: 10,
    backgroundColor: '#0B141A',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    backgroundColor: '#2A3942',
    color: '#E9EDEF',
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 24,
    fontSize: 15,
  },
  sendBtn: {
    backgroundColor: '#00A884',
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
});