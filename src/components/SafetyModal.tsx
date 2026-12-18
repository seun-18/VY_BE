import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';

const REPORT_REASONS = [
  'Spam or scams',
  'Harassment or hate',
  'Inappropriate content',
  'Fake profile',
];

type SafetyModalProps = {
  visible: boolean;
  onClose: () => void;
  reporterId: string | null;
  targetType: 'user' | 'post' | 'story' | 'poll' | 'message';
  targetId: string;
  targetUserId?: string | null;
  targetLabel?: string;
  onBlocked?: () => void;
};

export default function SafetyModal({
  visible,
  onClose,
  reporterId,
  targetType,
  targetId,
  targetUserId,
  targetLabel,
  onBlocked,
}: SafetyModalProps) {
  const [reason, setReason] = useState(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleReport = async () => {
    if (!reporterId) return;
    setSubmitting(true);
    try {
      const combinedReason = details.trim() ? `${reason}: ${details.trim()}` : reason;
      const { error } = await supabase.from('reports').insert({
        reporter_id: reporterId,
        target_type: targetType,
        target_id: targetId,
        reason: combinedReason,
      });
      if (error) throw error;

      setDetails('');
      Alert.alert('Report submitted', 'Our safety team will review this.');
      onClose();
    } catch (err: any) {
      Alert.alert('Could not report', err?.message || 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBlock = async () => {
    if (!reporterId || !targetUserId || reporterId === targetUserId) return;
    setSubmitting(true);
    try {
      const { error } = await supabase.from('blocks').upsert(
        { blocker_id: reporterId, blocked_id: targetUserId },
        { onConflict: 'blocker_id,blocked_id' }
      );
      if (error) throw error;

      Alert.alert('Blocked', `${targetLabel || 'This user'} won’t appear in your feed or chats.`);
      onBlocked?.();
      onClose();
    } catch (err: any) {
      Alert.alert('Could not block', err?.message || 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>Safety & Moderation</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={22} color="#A1A1AA" />
            </TouchableOpacity>
          </View>

          {targetLabel ? <Text style={styles.subtitle}>Target: {targetLabel}</Text> : null}

          <Text style={styles.label}>Why are you reporting this?</Text>
          <View style={styles.reasonsWrap}>
            {REPORT_REASONS.map((r) => {
              const active = reason === r;
              return (
                <TouchableOpacity
                  key={r}
                  style={[styles.reasonChip, active && styles.reasonActive]}
                  onPress={() => setReason(r)}
                >
                  <Text style={[styles.reasonText, active && styles.reasonTextActive]}>{r}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TextInput
            style={styles.input}
            placeholder="Extra context (optional)"
            placeholderTextColor="#71717A"
            value={details}
            onChangeText={setDetails}
          />

          <TouchableOpacity style={styles.reportBtn} onPress={handleReport} disabled={submitting}>
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.reportBtnText}>Submit Report</Text>
            )}
          </TouchableOpacity>

          {targetUserId && targetUserId !== reporterId && (
            <TouchableOpacity style={styles.blockBtn} onPress={handleBlock} disabled={submitting}>
              <Ionicons name="ban-outline" size={16} color="#EF4444" />
              <Text style={styles.blockBtnText}>Block {targetLabel || 'User'}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    backgroundColor: '#18181B',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  title: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  subtitle: { color: '#A1A1AA', fontSize: 13, marginBottom: 12 },
  label: { color: '#E4E4E7', fontSize: 13, fontWeight: '700', marginBottom: 8 },
  reasonsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  reasonChip: {
    backgroundColor: '#0D0D0F',
    borderWidth: 1,
    borderColor: '#27272A',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
  },
  reasonActive: { borderColor: '#EF4444', backgroundColor: '#2A1215' },
  reasonText: { color: '#D4D4D8', fontSize: 12, fontWeight: '600' },
  reasonTextActive: { color: '#FCA5A5', fontWeight: '800' },
  input: {
    backgroundColor: '#0D0D0F',
    color: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#27272A',
    padding: 12,
    fontSize: 14,
    marginBottom: 12,
  },
  reportBtn: {
    backgroundColor: '#EF4444',
    padding: 13,
    borderRadius: 24,
    alignItems: 'center',
    marginBottom: 10,
  },
  reportBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  blockBtn: {
    flexDirection: 'row',
    gap: 6,
    borderWidth: 1,
    borderColor: '#EF4444',
    padding: 12,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blockBtnText: { color: '#EF4444', fontWeight: '800', fontSize: 14 },
});