import React from 'react';
import { ScrollView, TouchableOpacity, View, Text, Image, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { VYBE_THEME } from '../constants/vybeTheme';

type StoryItem = {
  id: string;
  user_id: string;
  media_url?: string | null;
  profile?: { display_name?: string; username?: string; avatar_url?: string | null } | null;
};

type StoryStripProps = {
  stories: StoryItem[];
  seenIds: Set<string>;
  onAddStory: () => void;
  onOpenStory: (story: StoryItem) => void;
};

export default function StoryStrip({ stories, seenIds, onAddStory, onOpenStory }: StoryStripProps) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      <TouchableOpacity style={styles.item} onPress={onAddStory} activeOpacity={0.85}>
        <View style={[styles.ring, styles.addRing]}>
          <View style={styles.addInner}>
            <Ionicons name="add" size={24} color={VYBE_THEME.colors.text} />
          </View>
        </View>
        <Text style={styles.label} numberOfLines={1}>Your Story</Text>
      </TouchableOpacity>

      {stories.map((story) => {
        const seen = seenIds.has(story.id);
        const name = story.profile?.username || story.profile?.display_name || 'vyber';
        const avatar = story.profile?.avatar_url || story.media_url;

        return (
          <TouchableOpacity
            key={story.id}
            style={styles.item}
            onPress={() => onOpenStory(story)}
            activeOpacity={0.85}
          >
            <View style={[styles.ring, { borderColor: seen ? '#3F3F46' : VYBE_THEME.colors.snapYellow }]}>
              {avatar ? (
                <Image source={{ uri: avatar }} style={styles.avatar} />
              ) : (
                <View style={styles.fallback}>
                  <Text style={styles.fallbackText}>{name[0]?.toUpperCase() || 'V'}</Text>
                </View>
              )}
            </View>
            <Text style={styles.label} numberOfLines={1}>{name}</Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 4, paddingBottom: 14, gap: 14 },
  item: { width: 72, alignItems: 'center' },
  ring: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2.5,
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addRing: { borderColor: VYBE_THEME.colors.accent, borderStyle: 'dashed' },
  addInner: {
    width: '100%',
    height: '100%',
    borderRadius: 32,
    backgroundColor: VYBE_THEME.colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: { width: '100%', height: '100%', borderRadius: 32 },
  fallback: {
    width: '100%',
    height: '100%',
    borderRadius: 32,
    backgroundColor: VYBE_THEME.colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackText: { color: VYBE_THEME.colors.text, fontWeight: '800', fontSize: 18 },
  label: { color: VYBE_THEME.colors.textMuted, fontSize: 11, fontWeight: '600', marginTop: 6 },
});