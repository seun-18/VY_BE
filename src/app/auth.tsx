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
import { Ionicons, FontAwesome } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';

const SPOTIFY_SCOPES =
  'user-read-email user-top-read user-read-recently-played user-read-currently-playing';

export default function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const getRedirectTo = (target: 'onboarding' | 'profile') =>
    typeof window !== 'undefined'
      ? `${window.location.origin}/${target}`
      : Linking.createURL(target);

  const handleOAuth = async (provider: 'google' | 'spotify') => {
    try {
      setLoading(true);
      const redirectTo = getRedirectTo('onboarding');
      const options =
        provider === 'spotify'
          ? { redirectTo, scopes: SPOTIFY_SCOPES }
          : {
              redirectTo,
              queryParams: { prompt: 'select_account' },
            };

      if (Platform.OS === 'web') {
        const { error } = await supabase.auth.signInWithOAuth({ provider, options });
        if (error) throw error;
        return;
      }

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { ...options, skipBrowserRedirect: true },
      });
      if (error) throw error;

      if (data?.url) {
        const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
        if (res.type === 'success') {
          router.replace('/onboarding');
        }
      }
    } catch (err: any) {
      console.error(`${provider} OAuth error:`, err);
      Alert.alert(
        `${provider === 'google' ? 'Google' : 'Spotify'} Sign-In Error`,
        err?.message || 'Authentication failed. Check Supabase & provider redirect URIs.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      Alert.alert('Missing fields', 'Enter both email and password.');
      return;
    }

    try {
      setLoading(true);
      if (mode === 'login') {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) throw error;

        const userId = data.user?.id;
        if (userId) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('onboarding_completed')
            .eq('id', userId)
            .maybeSingle();
          router.replace(profile?.onboarding_completed ? '/profile' : '/onboarding');
          return;
        }
        router.replace('/profile');
      } else {
        const redirectTo = getRedirectTo('onboarding');
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { emailRedirectTo: redirectTo },
        });
        if (error) throw error;

        if (data.session) {
          router.replace('/onboarding');
        } else {
          Alert.alert(
            'Verify your email',
            'Check your inbox for the verification link. Once verified, you will complete your VYBE profile questionnaire.'
          );
        }
      }
    } catch (err: any) {
      Alert.alert(mode === 'login' ? 'Login Failed' : 'Sign Up Failed', err?.message || 'Error.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.brandRow}>
        <Ionicons name="radio" size={32} color="#1DB954" />
        <Text style={styles.brand}>VYBE</Text>
      </View>
      <Text style={styles.subtitle}>
        Register with Google or Spotify, verify, then set your vibe.
      </Text>

      <TouchableOpacity
        style={styles.googleBtn}
        onPress={() => handleOAuth('google')}
        disabled={loading}
      >
        <FontAwesome name="google" size={18} color="#0D0D0F" />
        <Text style={styles.googleText}>Continue with Google</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.spotifyBtn}
        onPress={() => handleOAuth('spotify')}
        disabled={loading}
      >
        <FontAwesome name="spotify" size={20} color="#000000" />
        <Text style={styles.spotifyText}>Continue with Spotify</Text>
      </TouchableOpacity>

      <View style={styles.dividerRow}>
        <View style={styles.divider} />
        <Text style={styles.dividerText}>OR EMAIL</Text>
        <View style={styles.divider} />
      </View>

      <View style={styles.modeRow}>
        <TouchableOpacity
          style={[styles.modeBtn, mode === 'login' && styles.modeBtnActive]}
          onPress={() => setMode('login')}
        >
          <Ionicons
            name="log-in-outline"
            size={16}
            color={mode === 'login' ? '#FFFFFF' : '#A1A1AA'}
          />
          <Text style={[styles.modeText, mode === 'login' && styles.modeTextActive]}>
            Log In
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeBtn, mode === 'register' && styles.modeBtnActive]}
          onPress={() => setMode('register')}
        >
          <Ionicons
            name="person-add-outline"
            size={16}
            color={mode === 'register' ? '#FFFFFF' : '#A1A1AA'}
          />
          <Text style={[styles.modeText, mode === 'register' && styles.modeTextActive]}>
            Register
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.inputWrap}>
        <Ionicons name="mail-outline" size={18} color="#71717A" />
        <TextInput
          style={styles.input}
          placeholder="Email address"
          placeholderTextColor="#71717A"
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
      </View>

      <View style={styles.inputWrap}>
        <Ionicons name="lock-closed-outline" size={18} color="#71717A" />
        <TextInput
          style={styles.input}
          placeholder="Password"
          placeholderTextColor="#71717A"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />
      </View>

      <TouchableOpacity style={styles.submitBtn} onPress={handleEmailSubmit} disabled={loading}>
        {loading ? (
          <ActivityIndicator color="#000000" />
        ) : (
          <>
            <Ionicons
              name={mode === 'login' ? 'arrow-forward-circle' : 'checkmark-circle'}
              size={20}
              color="#000000"
            />
            <Text style={styles.submitText}>
              {mode === 'login' ? 'Log In' : 'Create Account & Verify'}
            </Text>
          </>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0F' },
  content: { padding: 24, paddingTop: 72, paddingBottom: 48 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brand: { color: '#1DB954', fontSize: 38, fontWeight: '900', letterSpacing: 1 },
  subtitle: { color: '#A1A1AA', fontSize: 14, marginTop: 8, marginBottom: 24, lineHeight: 20 },
  googleBtn: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: '#FFFFFF',
    padding: 15,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  googleText: { color: '#0D0D0F', fontWeight: '800', fontSize: 15 },
  spotifyBtn: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: '#1DB954',
    padding: 15,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spotifyText: { color: '#000000', fontWeight: '800', fontSize: 15 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 24 },
  divider: { flex: 1, height: 1, backgroundColor: '#27272A' },
  dividerText: { color: '#71717A', fontSize: 12, fontWeight: '700' },
  modeRow: {
    flexDirection: 'row',
    backgroundColor: '#18181B',
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 14,
  },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeBtnActive: { backgroundColor: '#27272A' },
  modeText: { color: '#A1A1AA', fontWeight: '700' },
  modeTextActive: { color: '#FFFFFF' },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#18181B',
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 12,
  },
  input: {
    flex: 1,
    color: '#FFFFFF',
    paddingVertical: 14,
    fontSize: 15,
  },
  submitBtn: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: '#1DB954',
    padding: 15,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  submitText: { color: '#000000', fontWeight: '800', fontSize: 15 },
});