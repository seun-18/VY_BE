import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Switch,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { router } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { VYBE_THEME } from '../constants/vybeTheme';

export default function SupportScreen() {
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const [notifyRequests, setNotifyRequests] = useState(true);
  const [notifyMessages, setNotifyMessages] = useState(true);
  const [notifyStories, setNotifyStories] = useState(true);

  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [reports, setReports] = useState<any[]>([]);

  const loadData = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }
      setUserId(user.id);

      const { data: profile } = await supabase
        .from('profiles')
        .select('is_admin, notify_requests, notify_messages, notify_stories')
        .eq('id', user.id)
        .maybeSingle();

      if (profile) {
        setIsAdmin(Boolean(profile.is_admin));
        setNotifyRequests(profile.notify_requests ?? true);
        setNotifyMessages(profile.notify_messages ?? true);
        setNotifyStories(profile.notify_stories ?? true);

        if (profile.is_admin) {
          const { data: repRows } = await supabase
            .from('reports')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(30);
          setReports(repRows || []);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const updatePrefs = async (next: {
    notify_requests?: boolean;
    notify_messages?: boolean;
    notify_stories?: boolean;
  }) => {
    if (!userId) return;
    await supabase.from('profiles').update(next).eq('id', userId);
  };

  const sendTicket = async () => {
    if (!userId || !subject.trim() || !message.trim()) {
      Alert.alert('Missing fields', 'Add a subject and message.');
      return;
    }
    setSubmitting(true);
    try {
      const { error } = await supabase.from('support_tickets').insert({
        user_id: userId,
        subject: subject.trim(),
        message: message.trim(),
      });
      if (error) throw error;
      setSubject('');
      setMessage('');
      Alert.alert('Sent', 'Support has received your ticket.');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not submit ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  const resolveReport = async (id: string, status: 'reviewed' | 'resolved') => {
    await supabase.from('reports').update({ status }).eq('id', id);
    await loadData();
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={VYBE_THEME.colors.accent} size="large" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.header}>Help & Settings</Text>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Notifications</Text>
        <View style={styles.toggleRow}>
          <Text style={styles.toggleLabel}>Vibe requests</Text>
          <Switch
            value={notifyRequests}
            onValueChange={(v) => {
              setNotifyRequests(v);
              updatePrefs({ notify_requests: v });
            }}
          />
        </View>
        <View style={styles.toggleRow}>
          <Text style={styles.toggleLabel}>Messages & calls</Text>
          <Switch
            value={notifyMessages}
            onValueChange={(v) => {
              setNotifyMessages(v);
              updatePrefs({ notify_messages: v });
            }}
          />
        </View>
        <View style={styles.toggleRow}>
          <Text style={styles.toggleLabel}>Story replies</Text>
          <Switch
            value={notifyStories}
            onValueChange={(v) => {
              setNotifyStories(v);
              updatePrefs({ notify_stories: v });
            }}
          />
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Help & Support</Text>
        <Text style={styles.guidelines}>
          Community Guidelines: Keep rooms respectful, no spam or impersonation, and use Block & Report anytime.
        </Text>
        <TextInput
          style={styles.input}
          placeholder="Subject"
          placeholderTextColor={VYBE_THEME.colors.textMuted}
          value={subject}
          onChangeText={setSubject}
        />
        <TextInput
          style={[styles.input, { height: 90 }]}
          placeholder="Describe what happened..."
          placeholderTextColor={VYBE_THEME.colors.textMuted}
          multiline
          value={message}
          onChangeText={setMessage}
        />
        <TouchableOpacity style={styles.btn} onPress={sendTicket} disabled={submitting}>
          <Text style={styles.btnText}>{submitting ? 'Sending...' : 'Submit Ticket'}</Text>
        </TouchableOpacity>
      </View>

      {isAdmin && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Admin Moderation Queue ({reports.length})</Text>
          {reports.map((r) => (
            <View key={r.id} style={styles.reportRow}>
              <Text style={styles.reportTitle}>
                {r.target_type.toUpperCase()} · {r.status}
              </Text>
              <Text style={styles.reportReason}>{r.reason}</Text>
              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={styles.smallBtn}
                  onPress={() => resolveReport(r.id, 'reviewed')}
                >
                  <Text style={styles.smallBtnText}>Reviewed</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.smallBtn}
                  onPress={() => resolveReport(r.id, 'resolved')}
                >
                  <Text style={styles.smallBtnText}>Resolve</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: VYBE_THEME.colors.bg },
  center: { justifyContent: 'center', alignItems: 'center' },
  content: { padding: 20, paddingTop: 58, paddingBottom: 56, gap: 16 },
  header: { color: VYBE_THEME.colors.text, fontSize: 28, fontWeight: '900' },
  card: {
    backgroundColor: VYBE_THEME.colors.surface,
    borderRadius: VYBE_THEME.radii.card,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    padding: 16,
    gap: 10,
  },
  sectionTitle: { color: VYBE_THEME.colors.text, fontSize: 16, fontWeight: '800' },
  toggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  toggleLabel: { color: VYBE_THEME.colors.text, fontSize: 14 },
  guidelines: { color: VYBE_THEME.colors.textMuted, fontSize: 13, lineHeight: 19 },
  input: {
    backgroundColor: VYBE_THEME.colors.bg,
    color: VYBE_THEME.colors.text,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    padding: 12,
    fontSize: 14,
  },
  btn: {
    backgroundColor: VYBE_THEME.colors.accent,
    padding: 14,
    borderRadius: 999,
    alignItems: 'center',
  },
  btnText: { color: '#000000', fontWeight: '900', fontSize: 14 },
  reportRow: { borderTopWidth: 1, borderTopColor: VYBE_THEME.colors.border, paddingTop: 10, gap: 4 },
  reportTitle: { color: VYBE_THEME.colors.accent, fontSize: 12, fontWeight: '800' },
  reportReason: { color: VYBE_THEME.colors.text, fontSize: 13 },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  smallBtn: {
    borderWidth: 1,
    borderColor: VYBE_THEME.colors.border,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  smallBtnText: { color: VYBE_THEME.colors.text, fontSize: 12, fontWeight: '700' },
});