import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Platform,
  Animated,
} from 'react-native';
import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Ionicons, FontAwesome } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';

const SPOTIFY_SCOPES =
  'user-read-email user-top-read user-read-recently-played user-read-currently-playing';

export default function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(16)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 420, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, friction: 8, tension: 65, useNativeDriver: true }),
    ]).start();

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.08, duration: 1200, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1200, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [fadeAnim, slideAnim, pulseAnim]);

  useEffect(() => {
    let mounted = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;
      if (event === 'SIGNED_IN' && session?.user) {
        const { data: prof } = await supabase
          .from('profiles')
          .select('onboarding_completed')
          .eq('id', session.user.id)
          .maybeSingle();
        router.replace(prof?.onboarding_completed ? '/profile' : '/onboarding');
      }
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const getRedirectTo = (target: 'onboarding' | 'profile') =>
    typeof window !== 'undefined'
      ? `${window.location.origin}/${target}`
      : Linking.createURL(target);

  const handleOAuth = async (provider: 'google' | 'spotify') => {
    setBannerMsg(null);
    try {
      setLoading(true);
      const redirectTo = getRedirectTo('onboarding');

      if (Platform.OS === 'web') {
        const { error } = await supabase.auth.signInWithOAuth({
          provider,
          options: {
            redirectTo,
            ...(provider === 'spotify'
              ? { scopes: SPOTIFY_SCOPES }
              : { queryParams: { prompt: 'select_account' } }),
          },
        });
        if (error) throw error;
        return;
      }

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          ...(provider === 'spotify'
            ? { scopes: SPOTIFY_SCOPES }
            : { queryParams: { prompt: 'select_account' } }),
        },
      });
      if (error) throw error;

      if (data?.url) {
        const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
        if (res.type === 'success') {
          router.replace('/onboarding');
        }
      }
    } catch (err: any) {
      const label = provider === 'google' ? 'Google' : 'Spotify';
      setBannerMsg({
        type: 'error',
        text: err?.message || `Couldn't connect with ${label}. Please try again.`,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async () => {
    setBannerMsg(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setBannerMsg({ type: 'error', text: 'Please enter both your email and password.' });
      return;
    }
    if (password.length < 6) {
      setBannerMsg({ type: 'error', text: 'Use a password with at least 6 characters.' });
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

        const uid = data.user?.id;
        if (uid) {
          const { data: prof } = await supabase
            .from('profiles')
            .select('onboarding_completed')
            .eq('id', uid)
            .maybeSingle();
          router.replace(prof?.onboarding_completed ? '/profile' : '/onboarding');
          return;
        }
        router.replace('/onboarding');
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
          setBannerMsg({
            type: 'info',
            text: 'Check your inbox for your verification link. Once verified, your profile setup opens automatically.',
          });
        }
      }
    } catch (err: any) {
      setBannerMsg({
        type: 'error',
        text: err?.message || 'Something went wrong. Check your details and try again.',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
        <View style={styles.heroCard}>
          <Animated.View style={[styles.logoOrb, { transform: [{ scale: pulseAnim }] }]}>
            <Ionicons name="sparkles" size={28} color="#000000" />
          </Animated.View>
          <Text style={styles.brand}>VYBE</Text>
          <Text style={styles.tagline}>
            Meet people who actually listen to what you listen to, play what you play, and match your energy.
          </Text>
        </View>

        {bannerMsg && (
          <View
            style={[
              styles.banner,
              bannerMsg.type === 'error' ? styles.bannerError : styles.bannerInfo,
            ]}
          >
            <Ionicons
              name={bannerMsg.type === 'error' ? 'alert-circle' : 'mail-unread'}
              size={18}
              color={bannerMsg.type === 'error' ? '#FCA5A5' : '#86EFAC'}
            />
            <Text style={styles.bannerText}>{bannerMsg.text}</Text>
          </View>
        )}

        <TouchableOpacity
          style={styles.googleBtn}
          onPress={() => handleOAuth('google')}
          disabled={loading}
          activeOpacity={0.85}
        >
          <FontAwesome name="google" size={18} color="#0D0D0F" />
          <Text style={styles.googleText}>Continue with Google</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.spotifyBtn}
          onPress={() => handleOAuth('spotify')}
          disabled={loading}
          activeOpacity={0.85}
        >
          <FontAwesome name="spotify" size={20} color="#000000" />
          <Text style={styles.spotifyText}>Continue with Spotify</Text>
        </TouchableOpacity>

        <View style={styles.dividerRow}>
          <View style={styles.divider} />
          <Text style={styles.dividerText}>or use email</Text>
          <View style={styles.divider} />
        </View>

        <View style={styles.modeRow}>
          <TouchableOpacity
            style={[styles.modeBtn, mode === 'register' && styles.modeBtnActive]}
            onPress={() => {
              setBannerMsg(null);
              setMode('register');
            }}
          >
            <Text style={[styles.modeText, mode === 'register' && styles.modeTextActive]}>
              Join VYBE
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.modeBtn, mode === 'login' && styles.modeBtnActive]}
            onPress={() => {
              setBannerMsg(null);
              setMode('login');
            }}
          >
            <Text style={[styles.modeText, mode === 'login' && styles.modeTextActive]}>
              Welcome Back
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.inputWrap}>
          <Ionicons name="mail-outline" size={18} color="#71717A" />
          <TextInput
            style={styles.input}
            placeholder="you@example.com"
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
            placeholder="Password (6+ characters)"
            placeholderTextColor="#71717A"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
          />
        </View>

        <TouchableOpacity
          style={styles.submitBtn}
          onPress={handleEmailSubmit}
          disabled={loading}
          activeOpacity={0.88}
        >
          {loading ? (
            <ActivityIndicator color="#000000" />
          ) : (
            <Text style={styles.submitText}>
              {mode === 'register' ? 'Create My Account' : 'Sign In'}
            </Text>
          )}
        </TouchableOpacity>
      </Animated.View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0F' },
  content: { padding: 22, paddingTop: 56, paddingBottom: 48 },
  heroCard: {
    backgroundColor: '#141A17',
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    borderColor: '#1F3A2B',
    marginBottom: 20,
  },
  logoOrb: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#1DB954',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  brand: { color: '#FFFFFF', fontSize: 34, fontWeight: '900', letterSpacing: 0.6 },
  tagline: { color: '#A1A1AA', fontSize: 14, lineHeight: 21, marginTop: 6 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 16,
    marginBottom: 14,
    borderWidth: 1,
  },
  bannerError: { backgroundColor: '#2A1215', borderColor: '#7F1D1D' },
  bannerInfo: { backgroundColor: '#12261B', borderColor: '#166534' },
  bannerText: { flex: 1, color: '#F4F4F5', fontSize: 13, lineHeight: 18 },
  googleBtn: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: '#FFFFFF',
    paddingVertical: 15,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  googleText: { color: '#0D0D0F', fontWeight: '800', fontSize: 15 },
  spotifyBtn: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: '#1DB954',
    paddingVertical: 15,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spotifyText: { color: '#000000', fontWeight: '800', fontSize: 15 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 22 },
  divider: { flex: 1, height: 1, backgroundColor: '#27272A' },
  dividerText: { color: '#71717A', fontSize: 12, fontWeight: '600' },
  modeRow: {
    flexDirection: 'row',
    backgroundColor: '#18181B',
    padding: 4,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 14,
  },
  modeBtn: { flex: 1, paddingVertical: 11, borderRadius: 12, alignItems: 'center' },
  modeBtnActive: { backgroundColor: '#27272A' },
  modeText: { color: '#A1A1AA', fontWeight: '700', fontSize: 14 },
  modeTextActive: { color: '#FFFFFF' },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#18181B',
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 12,
  },
  input: { flex: 1, color: '#FFFFFF', paddingVertical: 14, fontSize: 15 },
  submitBtn: {
    backgroundColor: '#1DB954',
    paddingVertical: 16,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  submitText: { color: '#000000', fontWeight: '900', fontSize: 15 },
});