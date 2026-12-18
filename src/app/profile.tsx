import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Image,
  Platform,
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

export default function ProfileScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [spotifyConnected, setSpotifyConnected] = useState(false);

  const [userId, setUserId] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [initialUsername, setInitialUsername] = useState('');
  const [bio, setBio] = useState('');
  const [signals, setSignals] = useState<any[]>([]);

  const [interests, setInterests] = useState<string[]>([]);
  const [vibeTags, setVibeTags] = useState<string[]>([]);
  const [gameTags, setGameTags] = useState<string[]>([]);

  // Poll creation state
  const [newPollQuestion, setNewPollQuestion] = useState('');
  const [newPollOptions, setNewPollOptions] = useState(['', '']);
  const [creatingPoll, setCreatingPoll] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (session) {
          const isSpotifyUser =
            session.user.app_metadata?.providers?.includes('spotify') ||
            session.user.app_metadata?.provider === 'spotify' ||
            session.user.identities?.some((id) => id.provider === 'spotify') ||
            false;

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

      setUserId(user.id);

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
        const loadedUsername = (profile.username || '').toLowerCase().trim();
        setDisplayName(profile.display_name || '');
        setUsername(loadedUsername);
        setInitialUsername(loadedUsername);
        setBio(profile.bio || '');
        setAvatarUrl(profile.avatar_url || '');
        setInterests((profile.interests || []).map((t: string) => t.toLowerCase()));
        setVibeTags((profile.vibe_tags || []).map((t: string) => t.toLowerCase()));
        setGameTags((profile.game_tags || []).map((t: string) => t.toLowerCase()));
      }
      if (userSignals) setSignals(userSignals);
    } catch (err: any) {
      Alert.alert('Error loading profile', err.message);
    } finally {
      setLoading(false);
    }
  };

  const toggleTag = (
    value: string,
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    const normalized = value.toLowerCase();
    setter(
      list.includes(normalized)
        ? list.filter((item) => item !== normalized)
        : [...list, normalized]
    );
  };

  const handleAvatarUpload = async (event: any) => {
    try {
      const file = event.target.files?.[0];
      if (!file || !userId) return;

      setUploadingAvatar(true);
      const fileExt = file.name.split('.').pop()?.toLowerCase() || 'jpeg';
      const filePath = `${userId}/avatar-${Date.now()}.${fileExt}`;

      const { data: existingFiles } = await supabase.storage
        .from('avatars')
        .list(userId);

      if (existingFiles && existingFiles.length > 0) {
        const filesToDelete = existingFiles.map((f) => `${userId}/${f.name}`);
        await supabase.storage.from('avatars').remove(filesToDelete);
      }

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(filePath, file, {
          contentType: file.type || `image/${fileExt}`,
          upsert: true,
        });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('avatars')
        .getPublicUrl(filePath);

      const { error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_url: publicUrl, updated_at: new Date().toISOString() })
        .eq('id', userId);

      if (updateError) throw updateError;
      setAvatarUrl(publicUrl);
      Alert.alert('Updated', 'Profile picture saved!');
    } catch (err: any) {
      Alert.alert('Upload Failed', err.message);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSpotifySync = async () => {
    setSyncing(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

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

      const redirectTo =
        typeof window !== 'undefined'
          ? `${window.location.origin}/profile`
          : 'vybe://profile';

      const { error } = await supabase.auth.linkIdentity({
        provider: 'spotify',
        options: {
          scopes: 'user-read-email user-top-read user-read-recently-played user-read-currently-playing',
          redirectTo,
        },
      });

      if (error) {
        const { error: oauthErr } = await supabase.auth.signInWithOAuth({
          provider: 'spotify',
          options: {
            scopes: 'user-read-email user-top-read user-read-recently-played user-read-currently-playing',
            redirectTo,
          },
        });
        if (oauthErr) throw oauthErr;
      }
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
      if (!userId) return;

      const cleanedUsername = username.toLowerCase().trim();

      const payload: Record<string, any> = {
        display_name: displayName.trim(),
        bio: bio.trim(),
        interests,
        vibe_tags: vibeTags,
        game_tags: gameTags,
        updated_at: new Date().toISOString(),
      };

      if (cleanedUsername && cleanedUsername !== initialUsername) {
        payload.username = cleanedUsername;
      }

      const { error } = await supabase
        .from('profiles')
        .update(payload)
        .eq('id', userId);

      if (error) {
        const isConflict =
          error.code === '23505' ||
          error.message?.toLowerCase().includes('duplicate') ||
          error.message?.toLowerCase().includes('unique');

        if (isConflict) {
          Alert.alert('Already taken', 'That username is already in use. Please pick another.');
          return;
        }
        throw error;
      }

      if (cleanedUsername) {
        setUsername(cleanedUsername);
        setInitialUsername(cleanedUsername);
      }

      Alert.alert('Saved', 'Your VYBE profile & match tags are updated!');
    } catch (err: any) {
      Alert.alert('Save Error', err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCreatePoll = async () => {
    if (!userId) return;
    const question = newPollQuestion.trim();
    const validOptions = newPollOptions.map((o) => o.trim()).filter(Boolean);

    if (!question || validOptions.length < 2) {
      Alert.alert('Incomplete Poll', 'Enter a question and at least 2 options.');
      return;
    }

    setCreatingPoll(true);
    try {
      const { error } = await supabase.from('polls').insert({
        user_id: userId,
        question,
        options: validOptions,
      });

      if (error) throw error;
      setNewPollQuestion('');
      setNewPollOptions(['', '']);
      Alert.alert('Posted!', 'Your poll is now live on Explore.');
    } catch (err: any) {
      Alert.alert('Poll Error', err.message);
    } finally {
      setCreatingPoll(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.replace('/auth');
  };

  const renderTagSection = (
    title: string,
    options: string[],
    selected: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => (
    <View style={{ marginBottom: 18 }}>
      <Text style={styles.label}>{title}</Text>
      <View style={styles.tagsWrap}>
        {options.map((opt) => {
          const key = opt.toLowerCase();
          const active = selected.includes(key);
          return (
            <TouchableOpacity
              key={opt}
              onPress={() => toggleTag(opt, selected, setter)}
              style={[styles.tag, active && styles.tagActive]}
            >
              <Text style={[styles.tagText, active && styles.tagTextActive]}>
                {opt}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );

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

      <View style={styles.avatarRow}>
        {avatarUrl ? (
          <Image source={{ uri: avatarUrl }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.avatarPlaceholder]}>
            <Text style={styles.avatarInitial}>
              {(displayName || username || 'V')[0].toUpperCase()}
            </Text>
          </View>
        )}

        {Platform.OS === 'web' && (
          <>
            <input
              ref={fileInputRef as any}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleAvatarUpload}
            />
            <TouchableOpacity
              style={styles.uploadButton}
              onPress={() => fileInputRef.current?.click()}
              disabled={uploadingAvatar}
            >
              <Text style={styles.uploadButtonText}>
                {uploadingAvatar ? 'Uploading...' : 'Change Photo'}
              </Text>
            </TouchableOpacity>
          </>
        )}
      </View>

      <Text style={styles.label}>Display Name</Text>
      <TextInput
        style={styles.input}
        value={displayName}
        onChangeText={setDisplayName}
        placeholder="Your name"
        placeholderTextColor="#71717A"
      />

      <Text style={styles.label}>Username (unique)</Text>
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

      {renderTagSection('Interests (35% weight)', INTEREST_OPTIONS, interests, setInterests)}
      {renderTagSection('Vibe / Personality (25% weight)', VIBE_OPTIONS, vibeTags, setVibeTags)}
      {renderTagSection('Games & Apps (40% weight w/ Spotify)', GAME_OPTIONS, gameTags, setGameTags)}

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

      <Text style={styles.sectionTitle}>Create a Poll (Posts to Explore)</Text>
      <View style={styles.pollCard}>
        <TextInput
          style={styles.input}
          value={newPollQuestion}
          onChangeText={setNewPollQuestion}
          placeholder="Ask something (e.g. Best late-night vibe?)"
          placeholderTextColor="#71717A"
        />
        {newPollOptions.map((opt, idx) => (
          <TextInput
            key={idx}
            style={styles.input}
            value={opt}
            onChangeText={(text) => {
              const updated = [...newPollOptions];
              updated[idx] = text;
              setNewPollOptions(updated);
            }}
            placeholder={`Option ${idx + 1}`}
            placeholderTextColor="#71717A"
          />
        ))}
        {newPollOptions.length < 4 && (
          <TouchableOpacity
            onPress={() => setNewPollOptions([...newPollOptions, ''])}
            style={{ marginBottom: 12 }}
          >
            <Text style={{ color: '#1DB954', fontSize: 13, fontWeight: '600' }}>+ Add Option</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={styles.saveButton}
          onPress={handleCreatePoll}
          disabled={creatingPoll}
        >
          <Text style={styles.saveButtonText}>
            {creatingPoll ? 'Posting...' : 'Post Poll'}
          </Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity style={styles.logoutButton} onPress={handleSignOut}>
        <Text style={styles.logoutText}>Log Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0F' },
  header: { fontSize: 28, fontWeight: '800', color: '#FFFFFF', marginBottom: 24 },
  avatarRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 24, gap: 16 },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#27272A' },
  avatarPlaceholder: {
    backgroundColor: '#27272A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInitial: { color: '#FFFFFF', fontSize: 28, fontWeight: '700' },
  uploadButton: {
    backgroundColor: '#18181B',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  uploadButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  label: { color: '#A1A1AA', fontSize: 13, marginBottom: 8, fontWeight: '600' },
  input: {
    backgroundColor: '#18181B',
    color: '#FFFFFF',
    padding: 14,
    borderRadius: 12,
    marginBottom: 12,
    fontSize: 15,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  saveButton: {
    backgroundColor: '#1DB954',
    padding: 16,
    borderRadius: 30,
    alignItems: 'center',
    marginTop: 4,
  },
  saveButtonText: { color: '#000000', fontWeight: '700', fontSize: 16 },
  sectionTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '700', marginTop: 32, marginBottom: 12 },
  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { backgroundColor: '#27272A', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20 },
  tagActive: { backgroundColor: '#1DB954' },
  tagText: { color: '#FFFFFF', fontSize: 13, fontWeight: '500' },
  tagTextActive: { color: '#000000', fontWeight: '700' },
  emptyText: { color: '#71717A', fontSize: 14 },
  spotifyButton: {
    backgroundColor: '#1DB954',
    paddingVertical: 14,
    borderRadius: 24,
    alignItems: 'center',
    marginTop: 10,
  },
  spotifyButtonText: { color: '#000000', fontWeight: '700', fontSize: 15 },
  pollCard: {
    backgroundColor: '#18181B',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 12,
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