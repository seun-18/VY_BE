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
import { VYBE_THEME } from '../../constants/vybeTheme';

type CallPhase = 'idle' | 'calling' | 'ringing' | 'connecting' | 'connected';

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

  // Always-on E2EE key state
  const [myPrivateKey, setMyPrivateKey] = useState<CryptoKey | null>(null);
  const [smartIcebreakers, setSmartIcebreakers] = useState<string[]>([]);

  // WebRTC call state
  const [callMode, setCallMode] = useState<'none' | 'audio' | 'video'>('none');
  const [callPhase, setCallPhase] = useState<CallPhase>('idle');
  const [callStatus, setCallStatus] = useState('');
  const [incomingOffer, setIncomingOffer] = useState<{
    sdp: RTCSessionDescriptionInit;
    mode: 'audio' | 'video';
  } | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const channelRef = useRef<any>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const remoteDescSetRef = useRef(false);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);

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
            return { ...m, displayContent: 'Encrypted message', isEncrypted: true };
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
    if (!otherUserId || request) return;
    let active = true;
    const fallback = [
      otherProfile?.now_playing_track
        ? `What do you think of ${otherProfile.now_playing_track}?`
        : 'What are you listening to or playing this week?',
      'Want to hop in a quick room later?',
      'Drop one track or game worth checking out.',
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

  const teardownMedia = useCallback(() => {
    pcRef.current?.close();
    pcRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    pendingIceRef.current = [];
    remoteDescSetRef.current = false;
    setCallMode('none');
    setCallPhase('idle');
    setCallStatus('');
    setIncomingOffer(null);
  }, []);

  const flushPendingIce = useCallback(async (pc: RTCPeerConnection) => {
    const queued = [...pendingIceRef.current];
    pendingIceRef.current = [];
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale candidate
      }
    }
  }, []);

  const createPeer = useCallback(
    async (mode: 'audio' | 'video') => {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: mode === 'video',
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;

      const iceServers: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
      const turnUrl = process.env.EXPO_PUBLIC_TURN_URL;
      if (turnUrl) {
        iceServers.push({
          urls: turnUrl,
          username: process.env.EXPO_PUBLIC_TURN_USERNAME,
          credential: process.env.EXPO_PUBLIC_TURN_PASSWORD,
        });
      }

      const pc = new RTCPeerConnection({ iceServers });
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.ontrack = (event) => {
        if (remoteVideoRef.current && event.streams[0]) {
          remoteVideoRef.current.srcObject = event.streams[0];
        }
        setCallPhase('connected');
        setCallStatus('Connected');
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === 'connected') {
          setCallPhase('connected');
          setCallStatus('Connected');
        } else if (state === 'failed' || state === 'disconnected') {
          setCallStatus('Connection lost - check TURN/network');
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && channelRef.current) {
          channelRef.current.send({
            type: 'broadcast',
            event: 'ice',
            payload: { from: userId, candidate: event.candidate.toJSON() },
          });
        }
      };

      return pc;
    },
    [userId]
  );

  // Persistent call signaling channel so incoming calls ring and queue early ICE
  useEffect(() => {
    if (!userId || !otherUserId) return;
    const roomId = [userId, otherUserId].sort().join(':');
    const channel = supabase
      .channel(`vybe-call:${roomId}`, {
        config: { broadcast: { self: false, ack: true } },
      })
      .on('broadcast', { event: 'offer' }, ({ payload }: any) => {
        if (payload.from === userId) return;
        remoteDescSetRef.current = false;
        setIncomingOffer({ sdp: payload.sdp, mode: payload.mode || 'audio' });
        setCallPhase('ringing');
        setCallStatus('Incoming call');
      })
      .on('broadcast', { event: 'answer' }, async ({ payload }: any) => {
        if (payload.from === userId || !pcRef.current) return;
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        remoteDescSetRef.current = true;
        await flushPendingIce(pcRef.current);
        setCallPhase('connecting');
        setCallStatus('Connecting...');
      })
      .on('broadcast', { event: 'ice' }, async ({ payload }: any) => {
        if (payload.from === userId || !payload.candidate) return;
        if (!pcRef.current || !remoteDescSetRef.current) {
          pendingIceRef.current.push(payload.candidate);
          return;
        }
        try {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(payload.candidate));
        } catch {
          // ignore invalid candidate
        }
      })
      .on('broadcast', { event: 'hangup' }, ({ payload }: any) => {
        if (payload.from === userId) return;
        teardownMedia();
      })
      .subscribe();

    channelRef.current = channel;
    return () => {
      teardownMedia();
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [userId, otherUserId, teardownMedia, flushPendingIce]);

  const startCall = async (mode: 'audio' | 'video') => {
    if (request?.status !== 'accepted') {
      Alert.alert('Mutual consent required', 'Both users must accept before calling.');
      return;
    }
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !navigator.mediaDevices) {
      Alert.alert('WebRTC active on web', 'Open on a browser with mic/camera permission.');
      return;
    }
    try {
      remoteDescSetRef.current = false;
      pendingIceRef.current = [];
      setCallMode(mode);
      setCallPhase('calling');
      setCallStatus('Calling...');
      const pc = await createPeer(mode);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await channelRef.current?.send({
        type: 'broadcast',
        event: 'offer',
        payload: { from: userId, sdp: offer, mode },
      });
    } catch (err: any) {
      Alert.alert('Call failed', err?.message || 'Could not start call.');
      teardownMedia();
    }
  };

  const acceptIncomingCall = async () => {
    if (!incomingOffer) return;
    try {
      const mode = incomingOffer.mode;
      remoteDescSetRef.current = false;
      setCallMode(mode);
      setCallPhase('connecting');
      setCallStatus('Connecting...');
      const pc = await createPeer(mode);
      await pc.setRemoteDescription(new RTCSessionDescription(incomingOffer.sdp));
      remoteDescSetRef.current = true;
      await flushPendingIce(pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await channelRef.current?.send({
        type: 'broadcast',
        event: 'answer',
        payload: { from: userId, sdp: answer },
      });
      setIncomingOffer(null);
      setCallPhase('connecting');
      setCallStatus('Connecting...');
    } catch (err: any) {
      Alert.alert('Answer failed', err?.message || 'Could not join call.');
      teardownMedia();
    }
  };

  const endCall = () => {
    channelRef.current?.send({
      type: 'broadcast',
      event: 'hangup',
      payload: { from: userId },
    });
    teardownMedia();
  };

  const handleSend = async () => {
    if (!userId || !otherUserId) return;
    const text = draft.trim();
    if (!text) return;

    setSending(true);
    try {
      let outboundContent = text;
      if (myPrivateKey && otherProfile?.public_key) {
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
      Alert.alert('Send failed', err?.message || 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  const handleRespond = async (status: 'accepted' | 'declined') => {
    if (!request) return;
    const { error } = await supabase
      .from('connection_requests')
      .update({ status })
      .eq('id', request.id);
    if (error) {
      Alert.alert('Error', error.message);
      return;
    }
    if (status === 'accepted') {
      await supabase.from('messages').insert({
        request_id: request.id,
        sender_id: request.sender_id,
        content: request.first_message,
      });
    }
    await loadChat();
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={VYBE_THEME.colors.accent} size="large" />
      </View>
    );
  }

  const isReceiverPending = request?.status === 'pending' && request?.receiver_id === userId;
  const isAccepted = request?.status === 'accepted';
  const otherLabel = otherProfile?.display_name || otherProfile?.username || 'Chat';
  const isLocked = Boolean(myPrivateKey && otherProfile?.public_key);

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={24} color={VYBE_THEME.colors.text} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.headerInfo} onPress={() => router.push(`/user/${otherUserId}`)}>
          <View style={styles.nameRow}>
            <Text style={styles.title} numberOfLines={1}>
              {otherLabel}
            </Text>
            {isLocked && (
              <Ionicons name="lock-closed" size={13} color={VYBE_THEME.colors.accent} />
            )}
          </View>
          <Text style={styles.subtitle}>Tap for contact info</Text>
        </TouchableOpacity>

        {isAccepted && (
          <View style={styles.callActions}>
            <TouchableOpacity style={styles.callBtn} onPress={() => startCall('audio')}>
              <Ionicons name="call-outline" size={18} color={VYBE_THEME.colors.text} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.callBtn} onPress={() => startCall('video')}>
              <Ionicons name="videocam-outline" size={18} color={VYBE_THEME.colors.text} />
            </TouchableOpacity>
          </View>
        )}
        <TouchableOpacity onPress={() => setSafetyOpen(true)} style={styles.iconBtn}>
          <Ionicons name="ellipsis-vertical" size={19} color={VYBE_THEME.colors.text} />
        </TouchableOpacity>
      </View>

      {/* Incoming Call Banner */}
      {incomingOffer && callPhase === 'ringing' && (
        <View style={styles.incomingBanner}>
          <View style={styles.inlineRow}>
            <Ionicons
              name={incomingOffer.mode === 'video' ? 'videocam' : 'call'}
              size={18}
              color={VYBE_THEME.colors.accent}
            />
            <Text style={styles.callStatusText}>
              Incoming {incomingOffer.mode} call from {otherLabel}
            </Text>
          </View>
          <View style={styles.row}>
            <TouchableOpacity style={styles.acceptBtn} onPress={acceptIncomingCall}>
              <Text style={styles.acceptText}>Answer</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.declineBtn} onPress={endCall}>
              <Text style={styles.declineText}>Decline</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Active Call Banner */}
      {callMode !== 'none' && callPhase !== 'ringing' && (
        <View style={styles.callBanner}>
          <Text style={styles.callStatusText}>
            {callMode.toUpperCase()} CALL · {callStatus || 'Connecting'}
          </Text>
          {Platform.OS === 'web' && callMode === 'video' && (
            <View style={styles.videoRow}>
              <video
                ref={localVideoRef as any}
                autoPlay
                muted
                playsInline
                style={{ width: 140, borderRadius: 10 }}
              />
              <video
                ref={remoteVideoRef as any}
                autoPlay
                playsInline
                style={{ width: 140, borderRadius: 10 }}
              />
            </View>
          )}
          <TouchableOpacity style={styles.hangupBtn} onPress={endCall}>
            <Ionicons name="call" size={15} color="#FFFFFF" />
            <Text style={styles.hangupText}>End</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Messages */}
      <ScrollView style={styles.messages} contentContainerStyle={{ padding: 14 }}>
        {isLocked && (
          <View style={styles.e2eeNotice}>
            <Ionicons name="lock-closed" size={12} color={VYBE_THEME.colors.accent} />
            <Text style={styles.e2eeNoticeText}>Messages are end-to-end encrypted</Text>
          </View>
        )}

        {!request && (
          <TouchableOpacity
            style={styles.profilePreviewBtn}
            onPress={() => router.push(`/user/${otherUserId}`)}
          >
            <Ionicons name="person-circle-outline" size={16} color={VYBE_THEME.colors.accent} />
            <Text style={styles.profilePreviewText}>
              View full profile before sending VYBE
            </Text>
          </TouchableOpacity>
        )}

        {request?.status === 'pending' && (
          <View style={styles.requestCard}>
            <Text style={styles.requestLabel}>
              {isReceiverPending ? 'CONNECTION REQUEST' : 'WAITING FOR ACCEPT'}
            </Text>
            <Text style={styles.requestBody}>{request.first_message}</Text>
            <TouchableOpacity
              style={styles.profilePreviewBtn}
              onPress={() => router.push(`/user/${otherUserId}`)}
            >
              <Ionicons name="person-circle-outline" size={16} color={VYBE_THEME.colors.accent} />
              <Text style={styles.profilePreviewText}>
                View full profile before sending VYBE
              </Text>
            </TouchableOpacity>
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
              <Text style={styles.hint}>Chat and calls unlock once accepted.</Text>
            )}
          </View>
        )}

        {messages.map((m) => {
          const mine = m.sender_id === userId;
          return (
            <View key={m.id} style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}>
              <Text style={styles.bubbleText}>{m.displayContent ?? m.content}</Text>
              {m.isEncrypted && (
                <View style={styles.cipherRow}>
                  <Ionicons name="lock-closed" size={10} color="#A7F3D0" />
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
              <Ionicons name="sparkles-outline" size={13} color={VYBE_THEME.colors.accent} />
              <Text style={styles.icebreakerText}>{line}</Text>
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
            placeholder={!request ? 'Send an intro message...' : 'Message'}
            placeholderTextColor={VYBE_THEME.colors.textMuted}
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
  container: { flex: 1, backgroundColor: VYBE_THEME.colors.bg },
  center: { justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 50,
    paddingHorizontal: 12,
    paddingBottom: 12,
    backgroundColor: VYBE_THEME.colors.surfaceElevated,
    borderBottomWidth: 1,
    borderBottomColor: VYBE_THEME.colors.border,
  },
  iconBtn: { padding: 4 },
  headerInfo: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { color: VYBE_THEME.colors.text, fontSize: 16, fontWeight: '700' },
  subtitle: { color: VYBE_THEME.colors.textSecondary, fontSize: 11 },
  callActions: { flexDirection: 'row', gap: 6 },
  callBtn: {
    backgroundColor: VYBE_THEME.colors.surface,
    padding: 8,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
  },
  incomingBanner: {
    backgroundColor: VYBE_THEME.colors.surfaceElevated,
    borderBottomWidth: 1,
    borderBottomColor: VYBE_THEME.colors.accent,
    padding: 14,
    gap: 10,
    alignItems: 'center',
  },
  callBanner: {
    backgroundColor: '#0C241E',
    borderBottomWidth: 1,
    borderBottomColor: VYBE_THEME.colors.accent,
    padding: 14,
    alignItems: 'center',
    gap: 10,
  },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  callStatusText: { color: VYBE_THEME.colors.text, fontWeight: '700', fontSize: 13 },
  videoRow: { flexDirection: 'row', gap: 10 },
  hangupBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: VYBE_THEME.colors.danger,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 20,
  },
  hangupText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  messages: { flex: 1 },
  e2eeNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: VYBE_THEME.colors.accentSoft,
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    marginBottom: 14,
  },
  e2eeNoticeText: { color: VYBE_THEME.colors.accent, fontSize: 11, fontWeight: '600' },
  profilePreviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: VYBE_THEME.colors.surface,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  profilePreviewText: { color: VYBE_THEME.colors.accent, fontSize: 13, fontWeight: '700' },
  requestCard: {
    backgroundColor: VYBE_THEME.colors.surface,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    gap: 8,
  },
  requestLabel: { color: VYBE_THEME.colors.accent, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  requestBody: { color: VYBE_THEME.colors.text, fontSize: 15 },
  row: { flexDirection: 'row', gap: 10 },
  acceptBtn: {
    backgroundColor: VYBE_THEME.colors.accent,
    paddingVertical: 9,
    paddingHorizontal: 18,
    borderRadius: 20,
  },
  acceptText: { color: '#000000', fontWeight: '800', fontSize: 13 },
  declineBtn: {
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.danger,
    paddingVertical: 9,
    paddingHorizontal: 18,
    borderRadius: 20,
  },
  declineText: { color: VYBE_THEME.colors.danger, fontWeight: '700', fontSize: 13 },
  hint: { color: VYBE_THEME.colors.textSecondary, fontSize: 12 },
  bubble: {
    maxWidth: '80%',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 14,
    marginBottom: 8,
  },
  bubbleMine: {
    alignSelf: 'flex-end',
    backgroundColor: VYBE_THEME.colors.surfaceBubbleOut,
    borderTopRightRadius: 3,
  },
  bubbleOther: {
    alignSelf: 'flex-start',
    backgroundColor: VYBE_THEME.colors.surfaceBubbleIn,
    borderTopLeftRadius: 3,
  },
  bubbleText: { color: VYBE_THEME.colors.text, fontSize: 14, lineHeight: 20 },
  cipherRow: { marginTop: 3, alignSelf: 'flex-end' },
  icebreakerScroll: { maxHeight: 46, paddingHorizontal: 12, marginBottom: 4 },
  icebreakerRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  icebreakerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: VYBE_THEME.colors.surface,
    borderColor: VYBE_THEME.colors.border,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  icebreakerText: { color: VYBE_THEME.colors.text, fontSize: 12, fontWeight: '600' },
  composer: {
    flexDirection: 'row',
    gap: 8,
    padding: 10,
    backgroundColor: VYBE_THEME.colors.bg,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    backgroundColor: VYBE_THEME.colors.surfaceElevated,
    color: VYBE_THEME.colors.text,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 24,
    fontSize: 15,
  },
  sendBtn: {
    backgroundColor: VYBE_THEME.colors.accent,
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
});