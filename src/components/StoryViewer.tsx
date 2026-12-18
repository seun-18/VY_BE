import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  View,
  Text,
  Image,
  TouchableOpacity,
  Pressable,
  TextInput,
  StyleSheet,
  Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

type StoryViewerProps = {
  visible: boolean;
  stories: any[];
  initialIndex?: number;
  onClose: () => void;
  onReply?: (storyId: string, text: string) => Promise<void>;
};

export default function StoryViewer({
  visible,
  stories,
  initialIndex = 0,
  onClose,
  onReply,
}: StoryViewerProps) {
  const [index, setIndex] = useState(initialIndex);
  const [reply, setReply] = useState('');
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    setIndex(initialIndex);
  }, [initialIndex, visible]);

  useEffect(() => {
    if (!visible || !stories[index]) return;
    progress.setValue(0);

    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: 5000,
      useNativeDriver: false,
    });

    anim.start(({ finished }) => {
      if (finished) {
        if (index < stories.length - 1) setIndex((i) => i + 1);
        else onClose();
      }
    });

    return () => anim.stop();
  }, [visible, index, stories, onClose, progress]);

  const current = stories[index];
  if (!current) return null;

  const goPrev = () => setIndex((i) => Math.max(0, i - 1));
  const goNext = () => (index < stories.length - 1 ? setIndex((i) => i + 1) : onClose());

  const handleSendReply = async () => {
    if (!reply.trim() || !onReply) return;
    await onReply(current.id, reply.trim());
    setReply('');
  };

  return (
    <Modal visible={visible} transparent={false} animationType="fade">
      <View style={styles.root}>
        {current.media_url ? (
          <Image source={{ uri: current.media_url }} style={styles.fullMedia} />
        ) : (
          <View style={styles.textBg}>
            <Text style={styles.bigText}>{current.text_content || 'Live moment'}</Text>
          </View>
        )}

        {/* Tap zones */}
        <View style={styles.tapZones}>
          <Pressable style={{ flex: 1 }} onPress={goPrev} />
          <Pressable style={{ flex: 1 }} onPress={goNext} />
        </View>

        {/* Segmented Progress Bars */}
        <View style={styles.progressRow}>
          {stories.map((s, i) => (
            <View key={s.id} style={styles.track}>
              {i < index ? (
                <View style={[styles.fill, { width: '100%' }]} />
              ) : i === index ? (
                <Animated.View
                  style={[
                    styles.fill,
                    {
                      width: progress.interpolate({
                        inputRange: [0, 1],
                        outputRange: ['0%', '100%'],
                      }),
                    },
                  ]}
                />
              ) : null}
            </View>
          ))}
        </View>

        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.author}>
            @{current.profile?.username || current.profile?.display_name || 'vyber'}
          </Text>
          <TouchableOpacity onPress={onClose}>
            <Ionicons name="close" size={28} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        {/* Reply Bar */}
        <View style={styles.replyBar}>
          <TextInput
            style={styles.replyInput}
            placeholder="Send a reply..."
            placeholderTextColor="#D4D4D8"
            value={reply}
            onChangeText={setReply}
          />
          <TouchableOpacity style={styles.sendBtn} onPress={handleSendReply}>
            <Ionicons name="paper-plane" size={18} color="#000000" />
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  fullMedia: { ...StyleSheet.absoluteFillObject, resizeMode: 'cover' },
  textBg: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28, backgroundColor: '#12261B' },
  bigText: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', textAlign: 'center' },
  tapZones: { ...StyleSheet.absoluteFillObject, flexDirection: 'row' },
  progressRow: { position: 'absolute', top: 50, left: 12, right: 12, flexDirection: 'row', gap: 5 },
  track: { flex: 1, height: 3, backgroundColor: 'rgba(255,255,255,0.3)', borderRadius: 2, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: '#FFFC00' },
  header: { position: 'absolute', top: 64, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  author: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  replyBar: { position: 'absolute', bottom: 32, left: 16, right: 16, flexDirection: 'row', gap: 10, alignItems: 'center' },
  replyInput: {
    flex: 1,
    color: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.45)',
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 14,
  },
  sendBtn: { backgroundColor: '#1DB954', padding: 12, borderRadius: 999 },
});