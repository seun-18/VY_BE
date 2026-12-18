import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { router } from 'expo-router';
import { supabase } from '../../lib/supabase';

const INTEREST_OPTIONS = [
  'Afrobeats', 'Amapiano', 'Hip-Hop', 'R&B', 'Gaming', 'Anime',
  'Tech', 'Film', 'Fitness', 'Football', 'Art', 'Fashion',
];

const VIBE_OPTIONS = [
  'Chill', 'Night Owl', 'Hype', 'Deep Talks', 'Creative', 'Competitive', 'Low-Key',
];

const GAME_OPTIONS = [
  'Call of Duty', 'Free Fire', 'GTA V', 'Minecraft', 'eFootball', 'Valorant',
];

export default function OnboardingScreen() {
  const [checking, setChecking] = useState(true);
  const [saving, setSaving] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [providerToken, setProviderToken] = useState<string | null>(null);
  const [isSpotifySession, setIsSpotifySession] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  const [vibeTags, setVibeTags] = useState<string[]>([]);
  const [gameTags, setGameTags] = useState<string[]>([]);

  useEffect(() => {
    let active = true;

    const init = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) {
        router.replace('/auth');
        return;
      }

      const user = session.user;
      if (!active) return;
      setUserId(user.id);
      setProviderToken(session.provider_token || null);

      const spotifyLinked =
        user.app_metadata?.providers?.includes('spotify') ||
        user.app_metadata?.provider === 'spotify' ||
        user.identities?.some((id) => id.provider === 'spotify') ||
        false;
      setIsSpotifySession(spotifyLinked);

      const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

      if (profile?.onboarding_completed) {
        router.replace('/profile');
        return;
      }

      setDisplayName(
        profile?.display_name ||
          user.user_metadata?.full_name ||
          user.user_metadata?.name ||
          ''
      );
      setUsername((profile?.username || '').toLowerCase().trim());
      setBio(profile?.bio || '');
      setInterests((profile?.interests || []).map((t: string) => t.toLowerCase()));
      setVibeTags((profile?.vibe_tags || []).map((t: string) => t.toLowerCase()));
      setGameTags((profile?.game_tags || []).map((t: string) => t.toLowerCase()));
      setChecking(false);
    };

    init();
    return () => {
      active = false;
    };
  }, []);

  const toggleTag = (
    value: string,
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    const key = value.toLowerCase();
    setter(list.includes(key) ? list.filter((x) => x !== key) : [...list, key]);
  };

  const handleComplete = async () => {
    if (!userId) return;
    const cleanUsername = username.toLowerCase().trim().replace(/[^a-z0-9_]/g, '');
    if (!cleanUsername) {
      Alert.alert('Username required', 'Choose a unique username (letters, numbers, or _).');
      return;
    }

    try {
      setSaving(true);

      const { data: taken } = await supabase
        .from('profiles')
        .select('id')
        .eq('username', cleanUsername)
        .neq('id', userId)
        .limit(1);

      if (taken && taken.length > 0) {
        Alert.alert('Username taken', 'That username is already used by another account.');
        return;
      }

      const { error } = await supabase.from('profiles').upsert({
        id: userId,
        display_name: displayName.trim() || cleanUsername,
        username: cleanUsername,
        bio: bio.trim(),
        interests,
        vibe_tags: vibeTags,
        game_tags: gameTags,
        onboarding_completed: true,
        updated_at: new Date().toISOString(),
      });

      if (error) {
        if (error.code === '23505') {
          Alert.alert('Already taken', 'That username is already in use.');
          return;
        }
        throw error;
      }

      if (isSpotifySession && providerToken) {
        try {
          await supabase.functions.invoke('sync-spotify-vybe', {
            body: { spotifyAccessToken: providerToken },
          });
        } catch (e) {
          console.warn('Initial Spotify sync skipped:', e);
        }
      }

      router.replace('/profile');
    } catch (err: any) {
      Alert.alert('Onboarding Error', err?.message || 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  const renderChips = (
    title: string,
    options: string[],
    selected: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => (
    <View style={{ marginBottom: 20 }}>
      <Text style={styles.label}>{title}</Text>
      <View style={styles.chipsWrap}>
        {options.map((opt) => {
          const key = opt.toLowerCase();
          const active = selected.includes(key);
          return (
            <TouchableOpacity
              key={opt}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => toggleTag(opt, selected, setter)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{opt}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );

  if (checking) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color="#1DB954" size="large" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.badge}>VERIFIED · STEP 1 OF 1</Text>
      <Text style={styles.title}>Set Your VYBE Profile</Text>
      <Text style={styles.subtitle}>
        Matching weights: Interests (35%), Vibe (25%), Activity — Spotify & Games (40%).
      </Text>

      <Text style={styles.label}>Display Name</Text>
      <TextInput
        style={styles.input}
        value={displayName}
        onChangeText={setDisplayName}
        placeholder="Your name"
        placeholderTextColor="#71717A"
      />

      <Text style={styles.label}>Unique Username</Text>
      <TextInput
        style={styles.input}
        value={username}
        onChangeText={setUsername}
        autoCapitalize="none"
        placeholder="e.g. seun_vybe"
        placeholderTextColor="#71717A"
      />

      <Text style={styles.label}>Bio</Text>
      <TextInput
        style={[styles.input, { height: 76 }]}
        value={bio}
        onChangeText={setBio}
        multiline
        placeholder="Short intro..."
        placeholderTextColor="#71717A"
      />

      {renderChips('Interests (35%)', INTEREST_OPTIONS, interests, setInterests)}
      {renderChips('Vibe / Personality (25%)', VIBE_OPTIONS, vibeTags, setVibeTags)}
      {renderChips('Games & Apps (40% w/ Spotify)', GAME_OPTIONS, gameTags, setGameTags)}

      <TouchableOpacity style={styles.primaryBtn} onPress={handleComplete} disabled={saving}>
        {saving ? (
          <ActivityIndicator color="#000000" />
        ) : (
          <Text style={styles.primaryBtnText}>Enter VYBE</Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0F' },
  center: { justifyContent: 'center', alignItems: 'center' },
  content: { padding: 24, paddingTop: 64, paddingBottom: 48 },
  badge: { color: '#1DB954', fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', marginTop: 4 },
  subtitle: { color: '#A1A1AA', fontSize: 13, marginTop: 4, marginBottom: 22, lineHeight: 19 },
  label: { color: '#E4E4E7', fontSize: 13, fontWeight: '700', marginBottom: 8 },
  input: {
    backgroundColor: '#18181B',
    color: '#FFFFFF',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 14,
    fontSize: 15,
  },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    backgroundColor: '#18181B',
    borderWidth: 1,
    borderColor: '#27272A',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
  },
  chipActive: { backgroundColor: '#1DB954', borderColor: '#1DB954' },
  chipText: { color: '#E4E4E7', fontSize: 13, fontWeight: '600' },
  chipTextActive: { color: '#000000', fontWeight: '800' },
  primaryBtn: {
    backgroundColor: '#1DB954',
    padding: 16,
    borderRadius: 28,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnText: { color: '#000000', fontWeight: '900', fontSize: 16 },
});