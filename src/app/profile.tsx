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

export default function ProfileScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [spotifyConnected, setSpotifyConnected] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [signals, setSignals] = useState<any[]>([]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (session) {
          const isSpotifyUser =
            session.user.app_metadata?.providers?.includes('spotify') ||
            session.user.app_metadata?.provider === 'spotify' ||
            session.user.identities?.some((id) => id.provider === 'spotify') ||
            false;

          // Only auto-sync if we just signed in with Spotify AND have a provider_token
          if (event === 'SIGNED_IN' && session.provider_token && isSpotifyUser) {
            try {
              const { data, error } = await supabase.functions.invoke('sync-spotify-vybe', {
                body: { spotifyAccessToken: session.provider_token },
              });
              console.log('Auto-sync result:', { data, error });
            } catch (e) {
              console.error('Auto-sync failed:', e);
            }
          }
          await loadProfile();
        } else if (event === 'INITIAL_SESSION' && !session) {
          const hasAuthCallback =
            typeof window !== 'undefined' &&
            (window.location.hash.includes('access_token') ||
              window.location.search.includes('code='));

          if (!hasAuthCallback) {
            router.replace('/auth');
          }
        }
      }
    );

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const loadProfile = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }

      const isLinked =
        user.app_metadata?.providers?.includes('spotify') ||
        user.identities?.some((id) => id.provider === 'spotify') ||
        false;
      setSpotifyConnected(isLinked);

      const [{ data: profile }, { data: userSignals }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', user.id).single(),
        supabase.from('user_vybe_signals').select('*').eq('user_id', user.id).limit(10),
      ]);

      if (profile) {
        setDisplayName(profile.display_name || '');
        setUsername(profile.username || '');
        setBio(profile.bio || '');
      }
      if (userSignals) setSignals(userSignals);
    } catch (err: any) {
      Alert.alert('Error loading profile', err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSpotifySync = async () => {
    setSyncing(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      // Only try invoking the Edge Function if Spotify is actually linked
      if (spotifyConnected && session.provider_token) {
        const { data, error } = await supabase.functions.invoke('sync-spotify-vybe', {
          body: { spotifyAccessToken: session.provider_token },
        });

        console.log('Manual sync result:', { data, error });

        if (!error) {
          Alert.alert('Synced!', 'Your Spotify rotation has been updated.');
          await loadProfile();
          return;
        }

        console.warn('Spotify token rejected or expired — re-authenticating...');
      }

      // Not connected yet (e.g. Google user) or token expired — open Spotify OAuth
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'spotify',
        options: {
          scopes: 'user-read-email user-top-read user-read-recently-played user-read-currently-playing',
          redirectTo:
            typeof window !== 'undefined'
              ? `${window.location.origin}/profile`
              : 'vybe://profile',
        },
      });

      if (error) throw error;
    } catch (err: any) {
      console.error('Spotify sync error:', err);
      Alert.alert('Sync Failed', err.message || 'Could not sync with Spotify.');
    } finally {
      setSyncing(false);
    }
  };

  const saveProfile = async () => {
    try {
      setSaving(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { error } = await supabase
        .from('profiles')
        .update({
          display_name: displayName.trim(),
          username: username.toLowerCase().trim(),
          bio: bio.trim(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id);

      if (error) throw error;
      Alert.alert('Saved', 'Your VYBE profile is updated!');
    } catch (err: any) {
      Alert.alert('Save Error', err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.replace('/auth');
  };

  if (loading) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color="#1DB954" size="large" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 24, paddingTop: 60 }}>
      <Text style={styles.header}>Your Profile</Text>

      <Text style={styles.label}>Display Name</Text>
      <TextInput
        style={styles.input}
        value={displayName}
        onChangeText={setDisplayName}
        placeholder="Your name"
        placeholderTextColor="#71717A"
      />

      <Text style={styles.label}>Username</Text>
      <TextInput
        style={styles.input}
        value={username}
        onChangeText={setUsername}
        autoCapitalize="none"
        placeholder="username"
        placeholderTextColor="#71717A"
      />

      <Text style={styles.label}>Bio</Text>
      <TextInput
        style={[styles.input, { height: 80 }]}
        value={bio}
        onChangeText={setBio}
        multiline
        placeholder="What are you vibing to lately?"
        placeholderTextColor="#71717A"
      />

      <TouchableOpacity style={styles.saveButton} onPress={saveProfile} disabled={saving}>
        <Text style={styles.saveButtonText}>{saving ? 'Saving...' : 'Save Profile'}</Text>
      </TouchableOpacity>

      <Text style={styles.sectionTitle}>Your Synced Taste ({signals.length})</Text>
      <View style={styles.tagsWrap}>
        {signals.length === 0 ? (
          <Text style={styles.emptyText}>No Spotify signals synced yet.</Text>
        ) : (
          signals.map((item) => (
            <View key={item.id} style={styles.tag}>
              <Text style={styles.tagText}>{item.entity_name}</Text>
            </View>
          ))
        )}
      </View>

      <Text
        style={{
          color: spotifyConnected ? '#1DB954' : '#A1A1AA',
          fontSize: 13,
          fontWeight: '600',
          marginTop: 16,
        }}
      >
        {spotifyConnected ? '● Spotify Connected' : '○ Spotify Not Connected'}
      </Text>

      <TouchableOpacity
        style={[styles.spotifyButton, syncing && { opacity: 0.7 }]}
        onPress={handleSpotifySync}
        disabled={syncing}
      >
        <Text style={styles.spotifyButtonText}>
          {syncing
            ? 'Syncing Spotify...'
            : spotifyConnected
            ? 'Re-sync Spotify'
            : 'Connect Spotify'}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.logoutButton} onPress={handleSignOut}>
        <Text style={styles.logoutText}>Log Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0F' },
  header: { fontSize: 28, fontWeight: '800', color: '#FFFFFF', marginBottom: 24 },
  label: { color: '#A1A1AA', fontSize: 13, marginBottom: 6, fontWeight: '600' },
  input: {
    backgroundColor: '#18181B',
    color: '#FFFFFF',
    padding: 14,
    borderRadius: 12,
    marginBottom: 16,
    fontSize: 15,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  saveButton: { backgroundColor: '#1DB954', padding: 16, borderRadius: 30, alignItems: 'center', marginTop: 4 },
  saveButtonText: { color: '#000000', fontWeight: '700', fontSize: 16 },
  sectionTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '700', marginTop: 32, marginBottom: 12 },
  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { backgroundColor: '#27272A', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20 },
  tagText: { color: '#FFFFFF', fontSize: 13, fontWeight: '500' },
  emptyText: { color: '#71717A', fontSize: 14 },
  spotifyButton: {
    backgroundColor: '#1DB954',
    paddingVertical: 14,
    borderRadius: 24,
    alignItems: 'center',
    marginTop: 10,
  },
  spotifyButtonText: {
    color: '#000000',
    fontWeight: '700',
    fontSize: 15,
  },
  logoutButton: {
    marginTop: 32,
    padding: 16,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: '#EF4444',
    alignItems: 'center',
    marginBottom: 40,
  },
  logoutText: { color: '#EF4444', fontWeight: '700', fontSize: 15 },
});