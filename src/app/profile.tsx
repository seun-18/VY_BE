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
  Switch,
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
  const [tab, setTab] = useState<'profile' | 'settings'>('profile');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState<'avatar' | 'banner' | null>(null);
  const [spotifyConnected, setSpotifyConnected] = useState(false);

  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [nowPlaying, setNowPlaying] = useState<{ track?: string; artist?: string } | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [initialUsername, setInitialUsername] = useState('');
  const [bio, setBio] = useState('');
  const [signals, setSignals] = useState<any[]>([]);

  const [interests, setInterests] = useState<string[]>([]);
  const [vibeTags, setVibeTags] = useState<string[]>([]);
  const [gameTags, setGameTags] = useState<string[]>([]);

  const [privateProfile, setPrivateProfile] = useState(false);
  const [mutualConsentCalls, setMutualConsentCalls] = useState(true);
  const [matchAlerts, setMatchAlerts] = useState(true);

  const [newPollQuestion, setNewPollQuestion] = useState('');
  const [newPollOptions, setNewPollOptions] = useState(['', '']);
  const [creatingPoll, setCreatingPoll] = useState(false);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (session) {
          const spotifyLinked =
            session.user.app_metadata?.providers?.includes('spotify') ||
            session.user.app_metadata?.provider === 'spotify' ||
            session.user.identities?.some((id) => id.provider === 'spotify') ||
            false;

          if (event === 'SIGNED_IN' && session.provider_token && spotifyLinked) {
            try {
              await supabase.functions.invoke('sync-spotify-vybe', {
                body: { spotifyAccessToken: session.provider_token },
              });
            } catch (e) {
              console.warn('Auto-sync failed:', e);
            }
          }
          await loadProfile();
        } else if (event === 'INITIAL_SESSION' && !session) {
          const hasCallback =
            typeof window !== 'undefined' &&
            (window.location.hash.includes('access_token') ||
              window.location.search.includes('code='));
          if (!hasCallback) router.replace('/auth');
        }
      }
    );

    return () => subscription.unsubscribe();
  }, []);

  const loadProfile = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace('/auth');
        return;
      }

      setUserId(user.id);
      setUserEmail(user.email || '');

      const spotifyLinked =
        user.app_metadata?.providers?.includes('spotify') ||
        user.identities?.some((id) => id.provider === 'spotify') ||
        false;
      setSpotifyConnected(spotifyLinked);

      const [{ data: profile }, { data: userSignals }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', user.id).single(),
        supabase.from('user_vybe_signals').select('*').eq('user_id', user.id).limit(12),
      ]);

      if (profile) {
        const loadedUsername = (profile.username || '').toLowerCase().trim();
        setDisplayName(profile.display_name || '');
        setUsername(loadedUsername);
        setInitialUsername(loadedUsername);
        setBio(profile.bio || '');
        setAvatarUrl(profile.avatar_url || '');
        setBannerUrl(profile.banner_url || '');
        setNowPlaying(
          profile.now_playing_track
            ? { track: profile.now_playing_track, artist: profile.now_playing_artist }
            : null
        );
        setInterests((profile.interests || []).map((t: string) => t.toLowerCase()));
        setVibeTags((profile.vibe_tags || []).map((t: string) => t.toLowerCase()));
        setGameTags((profile.game_tags || []).map((t: string) => t.toLowerCase()));
      }
      if (userSignals) setSignals(userSignals);
    } catch (err: any) {
      Alert.alert('Error loading profile', err?.message || 'Failed to load profile.');
    } finally {
      setLoading(false);
    }
  };

  const toggleTag = (
    value: string,
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    const key = value.toLowerCase();
    setter(list.includes(key) ? list.filter((x) => x !== key) : [...list, key]);
  };

  const handleMediaUpload = async (event: any, kind: 'avatar' | 'banner') => {
    try {
      const file = event.target.files?.[0];
      if (!file || !userId) return;

      setUploadingMedia(kind);
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpeg';
      const prefix = kind === 'avatar' ? 'avatar' : 'banner';
      const path = `${userId}/${prefix}-${Date.now()}.${ext}`;

      const { data: existingFiles } = await supabase.storage.from('avatars').list(userId);
      if (existingFiles?.length) {
        const stale = existingFiles
          .filter((f) => f.name.startsWith(`${prefix}-`))
          .map((f) => `${userId}/${f.name}`);
        if (stale.length) await supabase.storage.from('avatars').remove(stale);
      }

      const { error: upErr } = await supabase.storage
        .from('avatars')
        .upload(path, file, { contentType: file.type || `image/${ext}`, upsert: true });
      if (upErr) throw upErr;

      const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(path);
      const column = kind === 'avatar' ? 'avatar_url' : 'banner_url';

      const { error: dbErr } = await supabase
        .from('profiles')
        .update({ [column]: publicUrl, updated_at: new Date().toISOString() })
        .eq('id', userId);
      if (dbErr) throw dbErr;

      if (kind === 'avatar') setAvatarUrl(publicUrl);
      else setBannerUrl(publicUrl);
      Alert.alert('Updated', `${kind === 'avatar' ? 'Profile photo' : 'Banner'} saved.`);
    } catch (err: any) {
      Alert.alert('Upload Failed', err?.message || 'Could not upload image.');
    } finally {
      setUploadingMedia(null);
    }
  };

  const handleSpotifySync = async () => {
    setSyncing(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      if (spotifyConnected && session.provider_token) {
        const { error } = await supabase.functions.invoke('sync-spotify-vybe', {
          body: { spotifyAccessToken: session.provider_token },
        });
        if (!error) {
          Alert.alert('Synced!', 'Spotify rotation and live playback updated.');
          await loadProfile();
          return;
        }
      }

      const redirectTo =
        typeof window !== 'undefined' ? `${window.location.origin}/profile` : 'vybe://profile';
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
      Alert.alert('Sync Failed', err?.message || 'Could not sync Spotify.');
    } finally {
      setSyncing(false);
    }
  };

  const saveProfile = async () => {
    try {
      setSaving(true);
      if (!userId) return;

      const cleanUsername = username.toLowerCase().trim();
      const payload: Record<string, any> = {
        display_name: displayName.trim(),
        bio: bio.trim(),
        interests,
        vibe_tags: vibeTags,
        game_tags: gameTags,
        updated_at: new Date().toISOString(),
      };
      if (cleanUsername && cleanUsername !== initialUsername) {
        payload.username = cleanUsername;
      }

      const { error } = await supabase.from('profiles').update(payload).eq('id', userId);
      if (error) {
        if (error.code === '23505' || error.message?.toLowerCase().includes('unique')) {
          Alert.alert('Already taken', 'That username is already in use.');
          return;
        }
        throw error;
      }

      if (cleanUsername) {
        setUsername(cleanUsername);
        setInitialUsername(cleanUsername);
      }
      Alert.alert('Saved', 'Profile updated.');
    } catch (err: any) {
      Alert.alert('Save Error', err?.message || 'Could not save profile.');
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
      Alert.alert('Posted!', 'Your poll is live on Explore.');
    } catch (err: any) {
      Alert.alert('Poll Error', err?.message || 'Could not create poll.');
    } finally {
      setCreatingPoll(false);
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
              <Text style={[styles.tagText, active && styles.tagTextActive]}>{opt}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color="#1DB954" size="large" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {Platform.OS === 'web' && (
        <>
          <input
            ref={avatarInputRef as any}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => handleMediaUpload(e, 'avatar')}
          />
          <input
            ref={bannerInputRef as any}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => handleMediaUpload(e, 'banner')}
          />
        </>
      )}

      {/* TikTok + Snapchat style Banner & Profile Header */}
      <View style={styles.bannerWrap}>
        {bannerUrl ? (
          <Image source={{ uri: bannerUrl }} style={styles.bannerImg} />
        ) : (
          <View style={styles.bannerFallback} />
        )}
        <View style={styles.bannerScrim} />
        <TouchableOpacity
          style={styles.bannerBtn}
          onPress={() => bannerInputRef.current?.click()}
          disabled={uploadingMedia === 'banner'}
        >
          <Text style={styles.bannerBtnText}>
            {uploadingMedia === 'banner' ? 'Uploading...' : 'Edit Banner'}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.heroRow}>
        <TouchableOpacity
          onPress={() => avatarInputRef.current?.click()}
          disabled={uploadingMedia === 'avatar'}
        >
          {avatarUrl ? (
            <Image source={{ uri: avatarUrl }} style={styles.heroAvatar} />
          ) : (
            <View style={[styles.heroAvatar, styles.avatarPlaceholder]}>
              <Text style={styles.avatarInitial}>
                {(displayName || username || 'V')[0].toUpperCase()}
              </Text>
            </View>
          )}
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.heroName}>{displayName || 'VYBE Member'}</Text>
          <Text style={styles.heroHandle}>
            @{username || 'username'} · {vibeTags[0] || 'Chill'}
          </Text>
          {nowPlaying?.track ? (
            <Text style={styles.nowPlaying}>
              ♪ {nowPlaying.track} — {nowPlaying.artist || 'Spotify'}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.segmentRow}>
        <TouchableOpacity
          style={[styles.segmentBtn, tab === 'profile' && styles.segmentActive]}
          onPress={() => setTab('profile')}
        >
          <Text style={[styles.segmentText, tab === 'profile' && styles.segmentTextActive]}>
            Profile & Taste
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.segmentBtn, tab === 'settings' && styles.segmentActive]}
          onPress={() => setTab('settings')}
        >
          <Text style={[styles.segmentText, tab === 'settings' && styles.segmentTextActive]}>
            Settings
          </Text>
        </TouchableOpacity>
      </View>

      {tab === 'profile' ? (
        <>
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
            style={[styles.input, { height: 78 }]}
            value={bio}
            onChangeText={setBio}
            multiline
            placeholder="What are you vibing to lately?"
            placeholderTextColor="#71717A"
          />

          {renderChips('Interests (35%)', INTEREST_OPTIONS, interests, setInterests)}
          {renderChips('Vibe Tags (25%)', VIBE_OPTIONS, vibeTags, setVibeTags)}
          {renderChips('Games & Apps (40% w/ Spotify)', GAME_OPTIONS, gameTags, setGameTags)}

          <TouchableOpacity style={styles.saveBtn} onPress={saveProfile} disabled={saving}>
            <Text style={styles.saveBtnText}>{saving ? 'Saving...' : 'Save Profile'}</Text>
          </TouchableOpacity>

          <Text style={styles.sectionTitle}>Synced Spotify Taste ({signals.length})</Text>
          <View style={styles.tagsWrap}>
            {signals.length === 0 ? (
              <Text style={styles.emptyText}>No Spotify artists synced yet.</Text>
            ) : (
              signals.map((s) => (
                <View key={s.id} style={styles.tag}>
                  <Text style={styles.tagText}>{s.entity_name}</Text>
                </View>
              ))
            )}
          </View>

          <Text style={styles.sectionTitle}>Create a Poll (Explore)</Text>
          <View style={styles.card}>
            <TextInput
              style={styles.input}
              value={newPollQuestion}
              onChangeText={setNewPollQuestion}
              placeholder="Ask something for Explore..."
              placeholderTextColor="#71717A"
            />
            {newPollOptions.map((opt, idx) => (
              <TextInput
                key={idx}
                style={styles.input}
                value={opt}
                onChangeText={(txt) => {
                  const next = [...newPollOptions];
                  next[idx] = txt;
                  setNewPollOptions(next);
                }}
                placeholder={`Option ${idx + 1}`}
                placeholderTextColor="#71717A"
              />
            ))}
            {newPollOptions.length < 4 && (
              <TouchableOpacity
                onPress={() => setNewPollOptions([...newPollOptions, ''])}
                style={{ marginBottom: 10 }}
              >
                <Text style={styles.linkText}>+ Add Option</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.saveBtn} onPress={handleCreatePoll} disabled={creatingPoll}>
              <Text style={styles.saveBtnText}>{creatingPoll ? 'Posting...' : 'Post Poll'}</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : (
        <>
          <Text style={styles.sectionTitle}>Connections</Text>
          <View style={styles.card}>
            <Text style={styles.metaLine}>Account: {userEmail || 'OAuth User'}</Text>
            <Text
              style={[
                styles.metaLine,
                { color: spotifyConnected ? '#1DB954' : '#A1A1AA', marginTop: 4 },
              ]}
            >
              {spotifyConnected ? '● Spotify Linked' : '○ Spotify Not Linked'}
            </Text>
            <TouchableOpacity
              style={[styles.saveBtn, { marginTop: 14 }]}
              onPress={handleSpotifySync}
              disabled={syncing}
            >
              <Text style={styles.saveBtnText}>
                {syncing ? 'Syncing...' : spotifyConnected ? 'Re-sync Spotify' : 'Connect Spotify'}
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.sectionTitle}>Privacy & Safety</Text>
          <View style={styles.card}>
            <View style={styles.settingRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.settingTitle}>Private Profile</Text>
                <Text style={styles.settingDesc}>Limit bio visibility to connections</Text>
              </View>
              <Switch value={privateProfile} onValueChange={setPrivateProfile} />
            </View>
            <View style={styles.settingRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.settingTitle}>Mutual Consent Calls & Chat</Text>
                <Text style={styles.settingDesc}>1-message request before full chat/calls</Text>
              </View>
              <Switch value={mutualConsentCalls} onValueChange={setMutualConsentCalls} />
            </View>
            <View style={styles.settingRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.settingTitle}>Match Alerts</Text>
                <Text style={styles.settingDesc}>Notify on high Vibe Match scores</Text>
              </View>
              <Switch value={matchAlerts} onValueChange={setMatchAlerts} />
            </View>
          </View>

          <TouchableOpacity
            style={styles.logoutBtn}
            onPress={async () => {
              await supabase.auth.signOut();
              router.replace('/auth');
            }}
          >
            <Text style={styles.logoutText}>Log Out</Text>
          </TouchableOpacity>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0F' },
  center: { justifyContent: 'center', alignItems: 'center' },
  content: { padding: 20, paddingTop: 52, paddingBottom: 48 },
  bannerWrap: {
    height: 168,
    borderRadius: 20,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#18181B',
    borderWidth: 1,
    borderColor: '#27272A',
  },
  bannerImg: { width: '100%', height: '100%' },
  bannerFallback: { flex: 1, backgroundColor: '#152A20' },
  bannerScrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(13,13,15,0.32)' },
  bannerBtn: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    backgroundColor: 'rgba(13,13,15,0.78)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#3F3F46',
  },
  bannerBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  heroRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 14, marginTop: -36, marginBottom: 20, paddingHorizontal: 4 },
  heroAvatar: {
    width: 82,
    height: 82,
    borderRadius: 41,
    borderWidth: 3,
    borderColor: '#1DB954',
    backgroundColor: '#27272A',
  },
  avatarPlaceholder: { justifyContent: 'center', alignItems: 'center' },
  avatarInitial: { color: '#FFFFFF', fontSize: 28, fontWeight: '800' },
  heroName: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  heroHandle: { color: '#A1A1AA', fontSize: 13 },
  nowPlaying: { color: '#1DB954', fontSize: 12, fontWeight: '700', marginTop: 3 },
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: '#18181B',
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 20,
  },
  segmentBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  segmentActive: { backgroundColor: '#27272A' },
  segmentText: { color: '#A1A1AA', fontWeight: '700', fontSize: 14 },
  segmentTextActive: { color: '#FFFFFF' },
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
  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: {
    backgroundColor: '#18181B',
    borderWidth: 1,
    borderColor: '#27272A',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
  },
  tagActive: { backgroundColor: '#1DB954', borderColor: '#1DB954' },
  tagText: { color: '#E4E4E7', fontSize: 13, fontWeight: '600' },
  tagTextActive: { color: '#000000', fontWeight: '800' },
  saveBtn: { backgroundColor: '#1DB954', padding: 15, borderRadius: 28, alignItems: 'center', marginTop: 4 },
  saveBtnText: { color: '#000000', fontWeight: '800', fontSize: 15 },
  sectionTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', marginTop: 26, marginBottom: 12 },
  emptyText: { color: '#71717A', fontSize: 14 },
  linkText: { color: '#1DB954', fontSize: 13, fontWeight: '700' },
  card: {
    backgroundColor: '#18181B',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#27272A',
    padding: 16,
  },
  metaLine: { color: '#E4E4E7', fontSize: 14, fontWeight: '600' },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#27272A',
  },
  settingTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  settingDesc: { color: '#A1A1AA', fontSize: 12, marginTop: 2 },
  logoutBtn: {
    marginTop: 28,
    padding: 15,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: '#EF4444',
    alignItems: 'center',
  },
  logoutText: { color: '#EF4444', fontWeight: '800', fontSize: 15 },
});