import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { VYBE_THEME } from '../constants/vybeTheme';

export default function RootLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'fade',
        tabBarActiveTintColor: VYBE_THEME.colors.text,
        tabBarInactiveTintColor: VYBE_THEME.colors.textMuted,
        tabBarShowLabel: true,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
        tabBarStyle: {
          backgroundColor: 'rgba(9, 10, 12, 0.96)',
          borderTopColor: VYBE_THEME.colors.border,
          borderTopWidth: 1,
          height: 64,
          paddingTop: 6,
          paddingBottom: 8,
        },
      }}
    >
      <Tabs.Screen
        name="matches"
        options={{
          title: 'Vibes',
          tabBarIcon: ({ focused, color, size }) => (
            <Ionicons name={focused ? 'flame' : 'flame-outline'} size={size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: 'Explore',
          tabBarIcon: ({ focused, color, size }) => (
            <Ionicons name={focused ? 'compass' : 'compass-outline'} size={size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="lifestyle"
        options={{
          title: 'Feed',
          tabBarIcon: ({ focused, color, size }) => (
            <Ionicons name={focused ? 'albums' : 'albums-outline'} size={size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="communities"
        options={{
          title: 'Rooms',
          tabBarIcon: ({ focused, color, size }) => (
            <Ionicons name={focused ? 'chatbubbles' : 'chatbubbles-outline'} size={size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'You',
          tabBarIcon: ({ focused, color, size }) => (
            <Ionicons name={focused ? 'person-circle' : 'person-circle-outline'} size={size} color={color as string} />
          ),
        }}
      />

      {/* Secondary routes (keep out of bottom bar) */}
     <Tabs.Screen name="index" options={{ href: null }} />
<Tabs.Screen name="auth" options={{ href: null, tabBarStyle: { display: 'none' } }} />
<Tabs.Screen name="onboarding" options={{ href: null, tabBarStyle: { display: 'none' } }} />
<Tabs.Screen name="spotify-callback" options={{ href: null, tabBarStyle: { display: 'none' } }} />
<Tabs.Screen name="inbox" options={{ href: null }} />
<Tabs.Screen name="stories" options={{ href: null }} />
<Tabs.Screen name="search" options={{ href: null }} />
<Tabs.Screen name="ratings" options={{ href: null }} />
<Tabs.Screen name="safety" options={{ href: null }} />
<Tabs.Screen name="support" options={{ href: null }} />
<Tabs.Screen name="live" options={{ href: null }} />
<Tabs.Screen name="chat/[id]" options={{ href: null, tabBarStyle: { display: 'none' } }} />
<Tabs.Screen name="user/[id]" options={{ href: null, tabBarStyle: { display: 'none' } }} />
<Tabs.Screen name="settings/notifications" options={{ href: null, tabBarStyle: { display: 'none' } }} />
<Tabs.Screen name="admin/moderation" options={{ href: null, tabBarStyle: { display: 'none' } }} />
    </Tabs>
  );
}