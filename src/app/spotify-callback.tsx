import { useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { supabase } from '../../lib/supabase';

export default function SpotifyCallback() {
  useEffect(() => {
    const finishAuth = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        router.replace('/explore');
      } else {
        router.replace('/auth');
      }
    };
    finishAuth();
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: '#0D0D0F', justifyContent: 'center', alignItems: 'center' }}>
      <ActivityIndicator color="#1DB954" size="large" />
    </View>
  );
}