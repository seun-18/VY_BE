import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  Image,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

type Props = {
  visible: boolean;
  stories: any[];
  initialIndex?: number;
  onClose: () => void;
  onReply: (storyId: string, text: string) => Promise<void> | void;
};

const isVideoUrl = (url?: string | null) =>
  !!url && /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url);

export default function StoryViewer({
  visible,
  stories,
  initialIndex = 0,
  onClose,
  onReply,
}: Props) {
  const [index, setIndex] = useState(initialIndex);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    setIndex(Math.max(0, Math.min(initialIndex, Math.max(0, stories.length - 1))));
  }, [initialIndex, stories.length, visible]);

  const current = stories[index];
  const isVideo = isVideoUrl(current?.media_url);

  useEffect(() => {
    if (!visible || !current || isVideo) return;
    const timer = setTimeout(() => {
      if (index + 1 < stories.length) {
        setIndex((prev) => prev + 1);
      } else {
        onClose();
      }
    }, 6500);
    return () => clearTimeout(timer);
  }, [visible, current, isVideo, index, stories.length, onClose]);

  if (!visible || !current) return null;

  const author = current.profile?.username || current.profile?.display_name || 'vyber';

  const handlePrev = () => {
    if (index > 0) setIndex((prev) => prev - 1);
  };

  const handleNext = () => {
    if (index + 1 < stories.length) {
      setIndex((prev) => prev + 1);
    } else {
      onClose();
    }
  };

  const submitReply = async () => {
    const clean = replyText.trim();
    if (!clean || sending) return;
    setSending(true);
    try {
      await onReply(current.id, clean);
      setReplyText('');
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={visible} animationType="fade" transparent={false} onRequestClose={onClose}>
      <View style={styles.root}>
        {/* Segmented Progress Bars */}
        <View style={styles.barsRow}>
          {stories.map((s, i) => (
            <View key={s.id || i} style={styles.barTrack}>
              <View
                style={[
                  styles.barFill,
                  { width: i < index ? '100%' : i === index ? '65%' : '0%' },
                ]}
              />
            </View>
          ))}
        </View>

        {/* Top Header */}
        <View style={styles.header}>
          <View style={styles.authorRow}>
            {current.profile?.avatar_url ? (
              <Image source={{ uri: current.profile.avatar_url }} style={styles.avatar} />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarText}>{author[0]?.toUpperCase() || 'V'}</Text>
              </View>
            )}
            <View>
              <Text style={styles.author}>@{author}</Text>
              {current.music_overlay ? (
                <Text style={styles.music}>♪ {current.music_overlay}</Text>
              ) : null}
            </View>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={26} color="#E9EDEF" />
          </TouchableOpacity>
        </View>

        {/* Media Stage */}
        <View style={styles.stage}>
          {current.media_url && isVideo && Platform.OS === 'web' ? (
            <video
              src={current.media_url}
              autoPlay
              controls
              playsInline
              onEnded={handleNext}
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          ) : current.media_url ? (
            <Image
              source={{ uri: current.media_url }}
              style={styles.image}
              resizeMode="contain"
            />
          ) : (
            <View style={styles.textStage}>
              <Text style={styles.bigText}>{current.text_content || 'Live status'}</Text>
            </View>
          )}

          {current.media_url && current.text_content ? (
            <View style={styles.captionOverlay}>
              <Text style={styles.captionText}>{current.text_content}</Text>
            </View>
          ) : null}

          {/* Left/Right Tap Zones */}
          <View style={styles.tapZones} pointerEvents="box-none">
            <TouchableOpacity style={styles.tapHalf} onPress={handlePrev} />
            <TouchableOpacity style={styles.tapHalf} onPress={handleNext} />
          </View>
        </View>

        {/* Reply Composer */}
        <View style={styles.replyBar}>
          <TextInput
            style={styles.input}
            placeholder={`Reply to @${author}...`}
            placeholderTextColor="#8696A0"
            value={replyText}
            onChangeText={setReplyText}
          />
          <TouchableOpacity style={styles.sendBtn} onPress={submitReply} disabled={sending}>
            <Ionicons name="send" size={18} color="#000" />
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0B141A', justifyContent: 'space-between' },
  barsRow: {
    flexDirection: 'row',
    gap: 4,
    paddingTop: 48,
    paddingHorizontal: 12,
  },
  barTrack: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)' },
  barFill: { height: '100%', borderRadius: 2, backgroundColor: '#00A884' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 36, height: 36, borderRadius: 18 },
  avatarFallback: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#202C33',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#E9EDEF', fontWeight: '800' },
  author: { color: '#E9EDEF', fontWeight: '800', fontSize: 14 },
  music: { color: '#00A884', fontSize: 11, fontWeight: '700' },
  closeBtn: { padding: 4 },
  stage: { flex: 1, position: 'relative', justifyContent: 'center', alignItems: 'center' },
  image: { width: '100%', height: '100%' },
  textStage: {
    flex: 1,
    width: '100%',
    backgroundColor: '#005C4B',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  bigText: { color: '#FFFFFF', fontSize: 28, fontWeight: '800', textAlign: 'center' },
  captionOverlay: {
    position: 'absolute',
    bottom: 18,
    left: 16,
    right: 16,
    backgroundColor: 'rgba(11, 20, 26, 0.72)',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  captionText: { color: '#E9EDEF', fontSize: 15, textAlign: 'center', fontWeight: '600' },
  tapZones: { ...StyleSheet.absoluteFillObject, flexDirection: 'row' },
  tapHalf: { flex: 1 },
  replyBar: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    backgroundColor: '#111B21',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    backgroundColor: '#2A3942',
    color: '#E9EDEF',
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14,
  },
  sendBtn: {
    backgroundColor: '#00A884',
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
});