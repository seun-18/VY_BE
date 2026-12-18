

import { useEffect, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { Redirect } from 'expo-router';
import { supabase } from '../../lib/supabase';

export default function Index() {
  const [checking, setChecking] = useState(true);
  const [hasSession, setHasSession] = useState(false);

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        setHasSession(!!session);
      })
      .catch((err) => {
        console.log('Session check error:', err);
        setHasSession(false);
      })
      .finally(() => {
        setChecking(false);
      });
  }, []);

  if (checking) {
    return (
      <View style={{ flex: 1, backgroundColor: '#0D0D0F', justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator color="#1DB954" size="large" />
      </View>
    );
  }

  return <Redirect href={hasSession ? '/profile' : '/auth'} />;
}