import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Switch,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../../lib/supabase';
import { VYBE_THEME } from '../../constants/vybeTheme';

type PrefKey =
  | 'push_posts'
  | 'push_comments'
  | 'push_messages'
  | 'push_calls'
  | 'push_tags'
  | 'push_stories';

const PREF_ITEMS: { key: PrefKey; label: string; desc: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'push_messages', label: 'Messages', desc: '1-on-1 DMs and connection requests', icon: 'chatbubble-outline' },
  { key: 'push_calls', label: 'Calls', desc: 'Incoming voice and video calls', icon: 'call-outline' },
  { key: 'push_stories', label: 'Stories', desc: 'Story replies and interactions', icon: 'ellipse-outline' },
  { key: 'push_posts', label: 'Posts', desc: 'New posts from people you match with', icon: 'grid-outline' },
  { key: 'push_comments', label: 'Comments', desc: 'Replies on your posts and polls', icon: 'chatbubbles-outline' },
  { key: 'push_tags', label: 'Tags', desc: 'When someone mentions you in a post', icon: 'at-outline' },
];

export default function NotificationSettingsScreen() {
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<Record<PrefKey, boolean>>({
    push_posts: true,
    push_comments: true,
    push_messages: true,
    push_calls: true,
    push_tags: true,
    push_stories: true,
  });

  const loadPrefs = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }
      setUserId(user.id);

      const { data, error } = await supabase
        .from('notification_settings')
        .select('push_posts, push_comments, push_messages, push_calls, push_tags, push_stories')
        .eq('user_id', user.id)
        .maybeSingle();

      if (error) throw error;
      if (data) {
        setPrefs({
          push_posts: Boolean(data.push_posts),
          push_comments: Boolean(data.push_comments),
          push_messages: Boolean(data.push_messages),
          push_calls: Boolean(data.push_calls),
          push_tags: Boolean(data.push_tags),
          push_stories: Boolean(data.push_stories),
        });
      }
    } catch (err: any) {
      Alert.alert('Settings error', err?.message || 'Could not load notification preferences.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPrefs();
  }, [loadPrefs]);

  const togglePref = async (key: PrefKey) => {
    if (!userId) return;
    const nextVal = !prefs[key];
    setPrefs((prev) => ({ ...prev, [key]: nextVal }));

    const { error } = await supabase
      .from('notification_settings')
      .upsert({ user_id: userId, [key]: nextVal, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });

    if (error) {
      setPrefs((prev) => ({ ...prev, [key]: !nextVal }));
      Alert.alert('Update failed', error.message);
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={VYBE_THEME.colors.accent} size="large" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 48 }}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={24} color={VYBE_THEME.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifications</Text>
        <View style={{ width: 32 }} />
      </View>

      <View style={styles.card}>
        {PREF_ITEMS.map((item, idx) => (
          <View
            key={item.key}
            style={[styles.row, idx < PREF_ITEMS.length - 1 && styles.rowBorder]}
          >
            <View style={styles.iconWrap}>
              <Ionicons name={item.icon} size={18} color={VYBE_THEME.colors.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{item.label}</Text>
              <Text style={styles.desc}>{item.desc}</Text>
            </View>
            <Switch
              value={prefs[item.key]}
              onValueChange={() => togglePref(item.key)}
              trackColor={{ false: '#2A3942', true: VYBE_THEME.colors.accent }}
              thumbColor="#FFFFFF"
            />
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: VYBE_THEME.colors.bg },
  center: { justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 50,
    paddingHorizontal: 14,
    paddingBottom: 12,
    backgroundColor: VYBE_THEME.colors.surfaceElevated,
    borderBottomWidth: 1,
    borderBottomColor: VYBE_THEME.colors.border,
    marginBottom: 16,
  },
  headerTitle: { color: VYBE_THEME.colors.text, fontSize: 17, fontWeight: '700' },
  iconBtn: { padding: 4 },
  card: {
    marginHorizontal: 16,
    backgroundColor: VYBE_THEME.colors.surface,
    borderRadius: VYBE_THEME.radii.card,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: VYBE_THEME.colors.border,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: VYBE_THEME.colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { color: VYBE_THEME.colors.text, fontSize: 15, fontWeight: '700' },
  desc: { color: VYBE_THEME.colors.textSecondary, fontSize: 12, marginTop: 1 },
});