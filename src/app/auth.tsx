import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ActivityIndicator, StyleSheet, Alert } from 'react-native';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { supabase } from '../../lib/supabase';

WebBrowser.maybeCompleteAuthSession();

export default function AuthScreen() {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);

  const handleEmailAuth = async () => {
    if (!email || !password) {
      return Alert.alert('Missing info', 'Please enter your email and password.');
    }
    try {
      setLoading(true);
      if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;

        if (data.user && username) {
          await supabase
            .from('profiles')
            .update({ username: username.toLowerCase().trim(), display_name: username.trim() })
            .eq('id', data.user.id);
        }
        Alert.alert('Welcome to VYBE!', 'Account created successfully.');
        router.replace('/profile');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace('/profile');
      }
    } catch (err: any) {
      Alert.alert('Auth Error', err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSpotifyAuth = async () => {
    try {
      setLoading(true);

      // On web: normal same-tab redirect (no popup/new tab)
      if (typeof window !== 'undefined') {
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'spotify',
          options: {
            scopes: 'user-read-email user-top-read user-read-recently-played user-read-currently-playing',
            redirectTo: `${window.location.origin}/profile`,
          },
        });
        if (error) throw error;
        return;
      }

      // On iOS/Android: keep WebBrowser flow
      const redirectUrl = Linking.createURL('spotify-callback');
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'spotify',
        options: {
          scopes: 'user-read-email user-top-read user-read-recently-played user-read-currently-playing',
          redirectTo: redirectUrl,
          skipBrowserRedirect: true,
        },
      });
      if (error) throw error;

      const res = await WebBrowser.openAuthSessionAsync(data.url, redirectUrl);
      if (res.type === 'success' && res.url) {
        const hashParams = new URLSearchParams(res.url.split('#')[1]);
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        const providerToken = hashParams.get('provider_token');

        if (accessToken && refreshToken) {
          await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
        }
        if (providerToken) {
          await supabase.functions.invoke('sync-spotify-vybe', {
            body: { spotifyAccessToken: providerToken },
          });
        }
        router.replace('/profile');
      }
    } catch (err: any) {
      Alert.alert('Spotify Error', err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    try {
      setLoading(true);

      // On web: normal same-tab redirect
      if (typeof window !== 'undefined') {
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: `${window.location.origin}/profile`,
          },
        });
        if (error) throw error;
        return;
      }

      // On iOS/Android: keep WebBrowser flow
      const redirectUrl = Linking.createURL('auth-callback');
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirectUrl,
          skipBrowserRedirect: true,
        },
      });
      if (error) throw error;

      const res = await WebBrowser.openAuthSessionAsync(data.url, redirectUrl);
      if (res.type === 'success' && res.url) {
        const hashParams = new URLSearchParams(res.url.split('#')[1]);
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');

        if (accessToken && refreshToken) {
          await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
        }
        router.replace('/profile');
      }
    } catch (err: any) {
      Alert.alert('Google Error', err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.logo}>VYBE</Text>
      <Text style={styles.subtitle}>{isSignUp ? 'Create your account' : 'Welcome back'}</Text>

      {isSignUp && (
        <TextInput
          style={styles.input}
          placeholder="Username (e.g. seun_v)"
          placeholderTextColor="#71717A"
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
        />
      )}

      <TextInput
        style={styles.input}
        placeholder="Email"
        placeholderTextColor="#71717A"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
      />

      <TextInput
        style={styles.input}
        placeholder="Password"
        placeholderTextColor="#71717A"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
      />

      <TouchableOpacity style={styles.primaryButton} onPress={handleEmailAuth} disabled={loading}>
        {loading ? (
          <ActivityIndicator color="#000" />
        ) : (
          <Text style={styles.primaryButtonText}>{isSignUp ? 'Sign Up' : 'Log In'}</Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity style={styles.spotifyButton} onPress={handleSpotifyAuth} disabled={loading}>
        <Text style={styles.spotifyButtonText}>Continue with Spotify</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.googleButton} onPress={handleGoogleAuth} disabled={loading}>
        <Text style={styles.googleButtonText}>Continue with Google</Text>
      </TouchableOpacity>

      <TouchableOpacity onPress={() => setIsSignUp(!isSignUp)} style={{ marginTop: 20 }}>
        <Text style={styles.toggleText}>
          {isSignUp ? 'Already have an account? Log In' : 'New to VYBE? Create an account'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({

  googleButton: {
    backgroundColor: '#18181B',
    padding: 16,
    borderRadius: 30,
    alignItems: 'center',
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  googleButtonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },
  container: { flex: 1, backgroundColor: '#0D0D0F', justifyContent: 'center', padding: 24 },
  logo: { fontSize: 40, fontWeight: '900', color: '#FFFFFF', textAlign: 'center', letterSpacing: 3 },
  subtitle: { fontSize: 16, color: '#A1A1AA', textAlign: 'center', marginBottom: 32, marginTop: 6 },
  input: { backgroundColor: '#18181B', color: '#FFFFFF', padding: 16, borderRadius: 12, marginBottom: 12, fontSize: 15, borderWidth: 1, borderColor: '#27272A' },
  primaryButton: { backgroundColor: '#FFFFFF', padding: 16, borderRadius: 30, alignItems: 'center', marginTop: 8 },
  primaryButtonText: { color: '#000000', fontWeight: '700', fontSize: 16 },
  spotifyButton: { backgroundColor: '#1DB954', padding: 16, borderRadius: 30, alignItems: 'center', marginTop: 12 },
  spotifyButtonText: { color: '#000000', fontWeight: '700', fontSize: 16 },
  toggleText: { color: '#A1A1AA', textAlign: 'center', fontSize: 14 },
});