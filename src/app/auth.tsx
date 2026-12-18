import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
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

export default function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [loading, setLoading] = useState(false);

  // Step 1: Account
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');

  // Step 2: Matching tags (35 / 25 / 40)
  const [interests, setInterests] = useState<string[]>([]);
  const [vibeTags, setVibeTags] = useState<string[]>([]);
  const [gameTags, setGameTags] = useState<string[]>([]);

  // Step 3: Spotify sync toggle
  const [connectSpotifyOnFinish, setConnectSpotifyOnFinish] = useState(true);

  const toggleTag = (
    value: string,
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    const key = value.toLowerCase();
    setter(list.includes(key) ? list.filter((x) => x !== key) : [...list, key]);
  };

  const handleLogin = async () => {
    try {
      setLoading(true);
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
      router.replace('/profile');
    } catch (err: any) {
      Alert.alert('Login Failed', err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterAndOnboard = async () => {
    const cleanUsername = username.toLowerCase().trim();
    if (!email.trim() || !password || !cleanUsername) {
      Alert.alert('Missing details', 'Email, password, and a unique username are required.');
      return;
    }

    try {
      setLoading(true);

      // Check username uniqueness before creating account
      const { data: existing } = await supabase
        .from('profiles')
        .select('id')
        .eq('username', cleanUsername)
        .limit(1);

      if (existing && existing.length > 0) {
        Alert.alert('Username taken', 'Pick another username before registering.');
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            display_name: displayName.trim() || cleanUsername,
            username: cleanUsername,
          },
        },
      });
      if (error) throw error;

      const userId = data.user?.id;
      if (userId) {
        const { error: profErr } = await supabase
          .from('profiles')
          .upsert({
            id: userId,
            display_name: displayName.trim() || cleanUsername,
            username: cleanUsername,
            interests,
            vibe_tags: vibeTags,
            game_tags: gameTags,
            onboarding_completed: true,
            updated_at: new Date().toISOString(),
          });

        if (profErr) {
          if (profErr.code === '23505') {
            Alert.alert('Already taken', 'That username is already in use.');
            return;
          }
          throw profErr;
        }
      }

      if (connectSpotifyOnFinish) {
        const redirectTo =
          typeof window !== 'undefined'
            ? `${window.location.origin}/profile`
            : 'vybe://profile';

        const { error: spErr } = await supabase.auth.signInWithOAuth({
          provider: 'spotify',
          options: {
            scopes: 'user-read-email user-top-read user-read-recently-played user-read-currently-playing',
            redirectTo,
          },
        });
        if (spErr) throw spErr;
        return;
      }

      router.replace('/profile');
    } catch (err: any) {
      Alert.alert('Registration Failed', err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleOAuth = async (provider: 'google' | 'spotify') => {
    try {
      setLoading(true);
      const redirectTo =
        typeof window !== 'undefined'
          ? `${window.location.origin}/profile`
          : Linking.createURL('auth-callback');

      if (Platform.OS === 'web') {
        const { error } = await supabase.auth.signInWithOAuth({
          provider,
          options: {
            redirectTo,
            ...(provider === 'spotify'
              ? {
                  scopes:
                    'user-read-email user-top-read user-read-recently-played user-read-currently-playing',
                }
              : {}),
          },
        });
        if (error) throw error;
        return;
      }

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (error) throw error;
      if (data.url) {
        await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
        router.replace('/profile');
      }
    } catch (err: any) {
      Alert.alert('OAuth Error', err.message);
    } finally {
      setLoading(false);
    }
  };

  const renderChips = (
    label: string,
    options: string[],
    selected: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => (
    <View style={{ marginBottom: 18 }}>
      <Text style={styles.label}>{label}</Text>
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

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>VYBE</Text>
      <Text style={styles.subtitle}>
        {mode === 'login'
          ? 'Sign back into your frequency'
          : `Create your account · Step ${step} of 3`}
      </Text>

      <View style={styles.modeRow}>
        <TouchableOpacity
          style={[styles.modeBtn, mode === 'login' && styles.modeBtnActive]}
          onPress={() => {
            setMode('login');
            setStep(1);
          }}
        >
          <Text style={[styles.modeText, mode === 'login' && styles.modeTextActive]}>
            Log In
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeBtn, mode === 'register' && styles.modeBtnActive]}
          onPress={() => setMode('register')}
        >
          <Text style={[styles.modeText, mode === 'register' && styles.modeTextActive]}>
            Register
          </Text>
        </TouchableOpacity>
      </View>

      {mode === 'login' ? (
        <>
          <TextInput
            style={styles.input}
            placeholder="Email"
            placeholderTextColor="#71717A"
            autoCapitalize="none"
            value={email}
            onChangeText={setEmail}
          />
          <TextInput
            style={styles.input}
            placeholder="Password"
            placeholderTextColor="#71717A"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
          />

          <TouchableOpacity style={styles.primaryBtn} onPress={handleLogin} disabled={loading}>
            {loading ? (
              <ActivityIndicator color="#000" />
            ) : (
              <Text style={styles.primaryBtnText}>Log In</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => handleOAuth('google')}
            disabled={loading}
          >
            <Text style={styles.secondaryBtnText}>Continue with Google</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.spotifyBtn}
            onPress={() => handleOAuth('spotify')}
            disabled={loading}
          >
            <Text style={styles.primaryBtnText}>Continue with Spotify</Text>
          </TouchableOpacity>
        </>
      ) : step === 1 ? (
        <>
          <TextInput
            style={styles.input}
            placeholder="Display Name"
            placeholderTextColor="#71717A"
            value={displayName}
            onChangeText={setDisplayName}
          />
          <TextInput
            style={styles.input}
            placeholder="Unique Username (e.g. seun_vybe)"
            placeholderTextColor="#71717A"
            autoCapitalize="none"
            value={username}
            onChangeText={setUsername}
          />
          <TextInput
            style={styles.input}
            placeholder="Email"
            placeholderTextColor="#71717A"
            autoCapitalize="none"
            value={email}
            onChangeText={setEmail}
          />
          <TextInput
            style={styles.input}
            placeholder="Password (min 6 chars)"
            placeholderTextColor="#71717A"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
          />

          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => {
              if (!email.trim() || !password || !username.trim()) {
                Alert.alert('Required', 'Fill in username, email, and password first.');
                return;
              }
              setStep(2);
            }}
          >
            <Text style={styles.primaryBtnText}>Next: Vibes, Interests & Games</Text>
          </TouchableOpacity>
        </>
      ) : step === 2 ? (
        <>
          {renderChips('Interests (35% match weight)', INTEREST_OPTIONS, interests, setInterests)}
          {renderChips('Vibe / Personality (25% match weight)', VIBE_OPTIONS, vibeTags, setVibeTags)}
          {renderChips('Games & Apps (40% match weight w/ Spotify)', GAME_OPTIONS, gameTags, setGameTags)}

          <View style={styles.navRow}>
            <TouchableOpacity style={styles.ghostBtn} onPress={() => setStep(1)}>
              <Text style={styles.ghostBtnText}>Back</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.primaryBtn, { flex: 1 }]} onPress={() => setStep(3)}>
              <Text style={styles.primaryBtnText}>Next: Spotify</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Connect Spotify for 40% Activity Matching</Text>
            <Text style={styles.cardBody}>
              We sync your top artists so VYBE matches you with people on your actual rotation.
            </Text>
            <TouchableOpacity
              style={[
                styles.togglePill,
                connectSpotifyOnFinish && styles.togglePillActive,
              ]}
              onPress={() => setConnectSpotifyOnFinish((prev) => !prev)}
            >
              <Text
                style={[
                  styles.togglePillText,
                  connectSpotifyOnFinish && styles.togglePillTextActive,
                ]}
              >
                {connectSpotifyOnFinish ? '✓ Connect Spotify after sign up' : 'Skip Spotify for now'}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.navRow}>
            <TouchableOpacity style={styles.ghostBtn} onPress={() => setStep(2)}>
              <Text style={styles.ghostBtnText}>Back</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.primaryBtn, { flex: 1 }]}
              onPress={handleRegisterAndOnboard}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#000" />
              ) : (
                <Text style={styles.primaryBtnText}>Finish Registration</Text>
              )}
            </TouchableOpacity>
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0F' },
  content: { padding: 24, paddingTop: 64, paddingBottom: 48 },
  brand: { color: '#1DB954', fontSize: 34, fontWeight: '900', letterSpacing: 1 },
  subtitle: { color: '#A1A1AA', fontSize: 14, marginTop: 4, marginBottom: 20 },
  modeRow: {
    flexDirection: 'row',
    backgroundColor: '#18181B',
    padding: 4,
    borderRadius: 14,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  modeBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  modeBtnActive: { backgroundColor: '#27272A' },
  modeText: { color: '#A1A1AA', fontWeight: '700' },
  modeTextActive: { color: '#FFFFFF' },
  label: { color: '#D4D4D8', fontSize: 13, fontWeight: '700', marginBottom: 8 },
  input: {
    backgroundColor: '#18181B',
    color: '#FFFFFF',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 12,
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
  chipTextActive: { color: '#000000', fontWeight: '700' },
  primaryBtn: {
    backgroundColor: '#1DB954',
    padding: 16,
    borderRadius: 28,
    alignItems: 'center',
    marginTop: 6,
  },
  primaryBtnText: { color: '#000000', fontWeight: '800', fontSize: 15 },
  secondaryBtn: {
    backgroundColor: '#18181B',
    padding: 15,
    borderRadius: 28,
    alignItems: 'center',
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  secondaryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  spotifyBtn: {
    backgroundColor: '#1DB954',
    padding: 15,
    borderRadius: 28,
    alignItems: 'center',
    marginTop: 12,
  },
  card: {
    backgroundColor: '#18181B',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#27272A',
    padding: 18,
    marginBottom: 16,
  },
  cardTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', marginBottom: 6 },
  cardBody: { color: '#A1A1AA', fontSize: 13, lineHeight: 19, marginBottom: 14 },
  togglePill: {
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#27272A',
    backgroundColor: '#0D0D0F',
  },
  togglePillActive: { borderColor: '#1DB954', backgroundColor: '#1A2E22' },
  togglePillText: { color: '#E4E4E7', fontWeight: '700', fontSize: 13 },
  togglePillTextActive: { color: '#1DB954' },
  navRow: { flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 8 },
  ghostBtn: {
    paddingVertical: 15,
    paddingHorizontal: 18,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  ghostBtnText: { color: '#D4D4D8', fontWeight: '700' },
});