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

  // Client-side E2EE state
  const [myPrivateKey, setMyPrivateKey] = useState<CryptoKey | null>(null);
  const [e2eeEnabled, setE2eeEnabled] = useState(false);

  // Smart icebreakers
  const [smartIcebreakers, setSmartIcebreakers] = useState<string[]>([]);

  // WebRTC call state (web preview; native requires react-native-webrtc or LiveKit/Agora)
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
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }
      setUserId(user.id);

      // Ensure current device has an ECDH keypair and publish public_key if missing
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
        <ActivityIndicator color="#1DB954" size="large" />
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
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title} numberOfLines={1}>
          {otherLabel}
        </Text>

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
            color={e2eeEnabled ? '#00A884' : '#A1A1AA'}
          />
          <Text style={[styles.lockText, e2eeEnabled && { color: '#00A884' }]}>
            {e2eeEnabled ? 'E2EE' : 'Off'}
          </Text>
        </TouchableOpacity>

        {isAccepted && (
          <View style={styles.callActions}>
            <TouchableOpacity style={styles.callBtn} onPress={() => startCall('audio')}>
              <Text style={styles.callBtnText}>Call</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.callBtn} onPress={() => startCall('video')}>
              <Text style={styles.callBtnText}>Video</Text>
            </TouchableOpacity>
          </View>
        )}
        <TouchableOpacity onPress={() => setSafetyOpen(true)} style={styles.safetyBtn}>
          <Ionicons name="flag-outline" size={18} color="#EF4444" />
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

      <ScrollView style={styles.messages} contentContainerStyle={{ padding: 16 }}>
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
              <Text style={[styles.bubbleText, mine && { color: '#000000' }]}>
                {m.displayContent ?? m.content}
              </Text>
              {m.isEncrypted && (
                <View style={styles.cipherRow}>
                  <Ionicons name="lock-closed" size={10} color={mine ? '#052E16' : '#00A884'} />
                  <Text style={[styles.cipherLabel, mine && { color: '#052E16' }]}>Encrypted</Text>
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
                  : 'Message...'
            }
            placeholderTextColor="#71717A"
          />
          <TouchableOpacity style={styles.sendBtn} onPress={handleSend} disabled={sending}>
            <Text style={styles.sendText}>{sending ? '...' : 'Send'}</Text>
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
  container: { flex: 1, backgroundColor: '#0D0D0F' },
  center: { justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 54,
    paddingHorizontal: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#27272A',
  },
  backText: { color: '#1DB954', fontSize: 15, fontWeight: '700' },
  title: { flex: 1, color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  lockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#18181B',
    borderWidth: 1,
    borderColor: '#27272A',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 14,
  },
  lockBtnActive: { borderColor: '#00A884', backgroundColor: '#0E241E' },
  lockBtnDisabled: { opacity: 0.6 },
  lockText: { color: '#A1A1AA', fontSize: 11, fontWeight: '800' },
  callActions: { flexDirection: 'row', gap: 6 },
  callBtn: {
    backgroundColor: '#18181B',
    borderWidth: 1,
    borderColor: '#1DB954',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
  },
  callBtnText: { color: '#1DB954', fontSize: 12, fontWeight: '800' },
  safetyBtn: {
    padding: 6,
    borderRadius: 14,
    backgroundColor: '#18181B',
    borderWidth: 1,
    borderColor: '#27272A',
  },
  callBanner: {
    backgroundColor: '#14231A',
    borderBottomWidth: 1,
    borderBottomColor: '#1DB954',
    padding: 14,
    alignItems: 'center',
    gap: 10,
  },
  callStatusText: { color: '#1DB954', fontWeight: '800', fontSize: 13 },
  videoRow: { flexDirection: 'row', gap: 10 },
  hangupBtn: { backgroundColor: '#EF4444', paddingHorizontal: 18, paddingVertical: 8, borderRadius: 20 },
  hangupText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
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
  acceptText: { color: '#000000', fontWeight: '800' },
  declineBtn: { borderWidth: 1, borderColor: '#EF4444', paddingVertical: 10, paddingHorizontal: 18, borderRadius: 20 },
  declineText: { color: '#EF4444', fontWeight: '800' },
  hint: { color: '#A1A1AA', fontSize: 13 },
  bubble: { maxWidth: '80%', padding: 12, borderRadius: 14, marginBottom: 10 },
  bubbleMine: { alignSelf: 'flex-end', backgroundColor: '#1DB954' },
  bubbleOther: { alignSelf: 'flex-start', backgroundColor: '#18181B', borderWidth: 1, borderColor: '#27272A' },
  bubbleText: { color: '#FFFFFF', fontSize: 14 },
  cipherRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4, alignSelf: 'flex-end' },
  cipherLabel: { fontSize: 10, fontWeight: '700', color: '#00A884' },
  icebreakerScroll: { maxHeight: 46, paddingHorizontal: 14, marginBottom: 4 },
  icebreakerRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  icebreakerChip: {
    backgroundColor: '#18181B',
    borderColor: '#27272A',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  icebreakerText: { color: '#1DB954', fontSize: 12, fontWeight: '700' },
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
  sendText: { color: '#000000', fontWeight: '800' },
});