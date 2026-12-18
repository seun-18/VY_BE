import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Animated,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';

const STEPS = [
  { id: 1, title: 'Who are you?', subtitle: 'Pick a handle and share a quick intro.' },
  { id: 2, title: 'What are you into?', subtitle: 'Choose topics you love talking about.' },
  { id: 3, title: 'What’s your energy?', subtitle: 'Show people how you usually hang out.' },
  { id: 4, title: 'Games & spots', subtitle: 'Add what you play or follow so matches feel real.' },
];

const INTEREST_OPTIONS = [
  'Afrobeats', 'Amapiano', 'Hip-Hop', 'R&B', 'Gaming', 'Anime',
  'Tech', 'Film', 'Fitness', 'Football', 'Art', 'Fashion',
];

const VIBE_OPTIONS = [
  'Chill', 'Night Owl', 'Hype', 'Deep Talks', 'Creative', 'Competitive', 'Low-Key',
];

const GAME_OPTIONS = [
  'Call of Duty', 'Free Fire', 'GTA V', 'Minecraft', 'eFootball', 'Valorant', 'SportyBet',
];

export default function OnboardingScreen() {
  const [step, setStep] = useState(1);
  const [checking, setChecking] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [userId, setUserId] = useState<string | null>(null);
  const [providerToken, setProviderToken] = useState<string | null>(null);
  const [isSpotifySession, setIsSpotifySession] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  const [vibeTags, setVibeTags] = useState<string[]>([]);
  const [gameTags, setGameTags] = useState<string[]>([]);

  const stepAnim = useRef(new Animated.Value(0)).current;
  const progressAnim = useRef(new Animated.Value(0.25)).current;

  const animateToStep = (nextStep: number) => {
    setErrorMessage(null);
    setStep(nextStep);
    stepAnim.setValue(24);
    Animated.parallel([
      Animated.spring(stepAnim, { toValue: 0, friction: 8, tension: 70, useNativeDriver: true }),
      Animated.timing(progressAnim, {
        toValue: nextStep / STEPS.length,
        duration: 280,
        useNativeDriver: false,
      }),
    ]).start();
  };

  useEffect(() => {
    let active = true;

    const hydrateFromSession = async (session: any) => {
      const user = session.user;
      if (!active) return;

      setUserId(user.id);
      setProviderToken(session.provider_token || null);

      const spotifyLinked =
        user.app_metadata?.providers?.includes('spotify') ||
        user.app_metadata?.provider === 'spotify' ||
        user.identities?.some((id: any) => id.provider === 'spotify') ||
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

      const fallbackHandle = (user.email || 'vyber')
        .split('@')[0]
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_');

      setDisplayName(
        profile?.display_name ||
          user.user_metadata?.full_name ||
          user.user_metadata?.name ||
          ''
      );
      setUsername((profile?.username || fallbackHandle).toLowerCase().trim());
      setBio(profile?.bio || '');
      setInterests((profile?.interests || []).map((t: string) => t.toLowerCase()));
      setVibeTags((profile?.vibe_tags || []).map((t: string) => t.toLowerCase()));
      setGameTags((profile?.game_tags || []).map((t: string) => t.toLowerCase()));
      setChecking(false);
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (session?.user) {
        await hydrateFromSession(session);
      } else if (event === 'INITIAL_SESSION') {
        const hasAuthCallback =
          typeof window !== 'undefined' &&
          (window.location.hash.includes('access_token') ||
            window.location.search.includes('code=') ||
            window.location.hash.includes('error='));
        if (!hasAuthCallback) {
          router.replace('/auth');
        }
      }
    });

    // Also resolve immediately if session is already cached
    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user) hydrateFromSession(data.session);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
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

  const handleEnterVybe = async () => {
    setErrorMessage(null);
    setStatusMessage('Saving your space...');

    let activeUserId = userId;
    if (!activeUserId) {
      const { data } = await supabase.auth.getSession();
      activeUserId = data.session?.user?.id || null;
    }

    if (!activeUserId) {
      setStatusMessage(null);
      setErrorMessage('Your sign-in session expired. Please sign in again.');
      router.replace('/auth');
      return;
    }

    const cleanUsername = (username || `vybe_${activeUserId.slice(0, 6)}`)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_]/g, '');

    if (cleanUsername.length < 2) {
      setStatusMessage(null);
      setStep(1);
      setErrorMessage('Pick a handle with at least 2 letters or numbers.');
      return;
    }

    try {
      setSaving(true);

      const { data: taken } = await supabase
        .from('profiles')
        .select('id')
        .eq('username', cleanUsername)
        .neq('id', activeUserId)
        .limit(1);

      const finalUsername = taken && taken.length > 0 ? `${cleanUsername}_${activeUserId.slice(0, 4)}` : cleanUsername;

      const { error } = await supabase.from('profiles').upsert(
        {
          id: activeUserId,
          display_name: displayName.trim() || finalUsername,
          username: finalUsername,
          bio: bio.trim(),
          interests,
          vibe_tags: vibeTags,
          game_tags: gameTags,
          onboarding_completed: true,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );

      if (error) {
        throw error;
      }

      if (isSpotifySession && providerToken) {
        setStatusMessage('Pulling in your music...');
        try {
          await supabase.functions.invoke('sync-spotify-vybe', {
            body: { spotifyAccessToken: providerToken },
          });
        } catch {
          // Non-blocking: user can still enter VYBE
        }
      }

      setStatusMessage('Opening VYBE...');
      try {
        router.replace('/profile');
      } catch {
        router.navigate('/profile');
      }
      if (typeof window !== 'undefined') {
        setTimeout(() => {
          if (window.location.pathname.includes('onboarding')) {
            window.location.assign('/profile');
          }
        }, 350);
      }
    } catch (err: any) {
      setStatusMessage(null);
      setErrorMessage(err?.message || "Couldn't finish setup. Tap Enter VYBE to retry.");
    } finally {
      setSaving(false);
    }
  };

  if (checking) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color="#1DB954" size="large" />
        <Text style={styles.loadingText}>Getting your space ready...</Text>
      </View>
    );
  }

  const currentMeta = STEPS[step - 1];
  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  const renderChipGrid = (
    options: string[],
    selected: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => (
    <View style={styles.chipsWrap}>
      {options.map((opt) => {
        const key = opt.toLowerCase();
        const active = selected.includes(key);
        return (
          <TouchableOpacity
            key={opt}
            style={[styles.chip, active && styles.chipActive]}
            onPress={() => toggleTag(opt, selected, setter)}
            activeOpacity={0.82}
          >
            <Ionicons
              name={active ? 'checkmark-circle' : 'add-circle-outline'}
              size={16}
              color={active ? '#000000' : '#A1A1AA'}
            />
            <Text style={[styles.chipText, active && styles.chipTextActive]}>{opt}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.progressTrack}>
        <Animated.View style={[styles.progressFill, { width: progressWidth }]} />
      </View>

      <Text style={styles.stepLabel}>
        Step {step} of {STEPS.length}
      </Text>

      <Animated.View style={{ transform: [{ translateY: stepAnim }] }}>
        <View style={styles.stageCard}>
          <Text style={styles.title}>{currentMeta.title}</Text>
          <Text style={styles.subtitle}>{currentMeta.subtitle}</Text>

          {errorMessage && (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={18} color="#FCA5A5" />
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          )}

          {step === 1 && (
            <>
              <Text style={styles.fieldLabel}>What should people call you?</Text>
              <TextInput
                style={styles.input}
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Your name"
                placeholderTextColor="#71717A"
              />

              <Text style={styles.fieldLabel}>Your handle</Text>
              <TextInput
                style={styles.input}
                value={username}
                onChangeText={setUsername}
                autoCapitalize="none"
                placeholder="e.g. seun_vybe"
                placeholderTextColor="#71717A"
              />

              <Text style={styles.fieldLabel}>Short bio</Text>
              <TextInput
                style={[styles.input, { height: 84 }]}
                value={bio}
                onChangeText={setBio}
                multiline
                placeholder="Late-night playlists, weekend matches, good banter..."
                placeholderTextColor="#71717A"
              />
            </>
          )}

          {step === 2 && renderChipGrid(INTEREST_OPTIONS, interests, setInterests)}
          {step === 3 && renderChipGrid(VIBE_OPTIONS, vibeTags, setVibeTags)}
          {step === 4 && (
            <>
              {renderChipGrid(GAME_OPTIONS, gameTags, setGameTags)}
              <View style={styles.musicNote}>
                <Ionicons name="musical-notes" size={18} color="#1DB954" />
                <Text style={styles.musicNoteText}>
                  {isSpotifySession
                    ? 'Spotify is linked — we’ll bring in your recent listening tags.'
                    : 'You can connect Spotify anytime in Settings to match live tracks.'}
                </Text>
              </View>
            </>
          )}
        </View>

        <View style={styles.navRow}>
          {step > 1 && (
            <TouchableOpacity
              style={styles.backBtn}
              onPress={() => animateToStep(step - 1)}
              disabled={saving}
            >
              <Ionicons name="arrow-back" size={18} color="#FFFFFF" />
              <Text style={styles.backText}>Back</Text>
            </TouchableOpacity>
          )}

          {step < STEPS.length ? (
            <TouchableOpacity
              style={[styles.nextBtn, { flex: 1 }]}
              onPress={() => animateToStep(step + 1)}
              activeOpacity={0.88}
            >
              <Text style={styles.nextText}>Keep Going</Text>
              <Ionicons name="arrow-forward" size={18} color="#000000" />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.nextBtn, { flex: 1 }, saving && { opacity: 0.75 }]}
              onPress={handleEnterVybe}
              disabled={saving}
              activeOpacity={0.88}
            >
              {saving ? (
                <>
                  <ActivityIndicator color="#000000" size="small" />
                  <Text style={styles.nextText}>{statusMessage || 'Saving...'}</Text>
                </>
              ) : (
                <>
                  <Text style={styles.nextText}>Enter VYBE</Text>
                  <Ionicons name="sparkles" size={18} color="#000000" />
                </>
              )}
            </TouchableOpacity>
          )}
        </View>
      </Animated.View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0D0D0F' },
  center: { justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { color: '#A1A1AA', fontSize: 14, fontWeight: '600' },
  content: { padding: 22, paddingTop: 56, paddingBottom: 48 },
  progressTrack: {
    height: 6,
    backgroundColor: '#1F1F24',
    borderRadius: 999,
    overflow: 'hidden',
    marginBottom: 14,
  },
  progressFill: { height: '100%', backgroundColor: '#1DB954', borderRadius: 999 },
  stepLabel: { color: '#1DB954', fontSize: 12, fontWeight: '800', marginBottom: 10 },
  stageCard: {
    backgroundColor: '#141418',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 18,
  },
  title: { color: '#FFFFFF', fontSize: 26, fontWeight: '900' },
  subtitle: { color: '#A1A1AA', fontSize: 14, marginTop: 4, marginBottom: 20, lineHeight: 20 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#2A1215',
    borderColor: '#7F1D1D',
    borderWidth: 1,
    padding: 12,
    borderRadius: 14,
    marginBottom: 14,
  },
  errorText: { flex: 1, color: '#FCA5A5', fontSize: 13 },
  fieldLabel: { color: '#E4E4E7', fontSize: 13, fontWeight: '700', marginBottom: 6 },
  input: {
    backgroundColor: '#0D0D0F',
    color: '#FFFFFF',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 14,
    fontSize: 15,
  },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#18181B',
    borderWidth: 1,
    borderColor: '#27272A',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  chipActive: { backgroundColor: '#1DB954', borderColor: '#1DB954' },
  chipText: { color: '#E4E4E7', fontSize: 13, fontWeight: '600' },
  chipTextActive: { color: '#000000', fontWeight: '800' },
  musicNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 18,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#12261B',
    borderWidth: 1,
    borderColor: '#1F3A2B',
  },
  musicNoteText: { flex: 1, color: '#D1FAE5', fontSize: 13, lineHeight: 18 },
  navRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 15,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#27272A',
    backgroundColor: '#18181B',
  },
  backText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  nextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1DB954',
    paddingVertical: 16,
    borderRadius: 999,
  },
  nextText: { color: '#000000', fontWeight: '900', fontSize: 15 },
});