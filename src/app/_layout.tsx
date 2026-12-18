import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

export default function RootLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#1DB954',
        tabBarInactiveTintColor: '#71717A',
        tabBarStyle: {
          backgroundColor: '#0D0D0F',
          borderTopColor: '#27272A',
          borderTopWidth: 1,
        },
      }}
    >
      <Tabs.Screen
        name="matches"
        options={{
          title: 'Matches',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="heart-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: 'Explore',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="compass-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="lifestyle"
        options={{
          title: 'Lifestyle',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="sparkles-outline" size={size} color={color} />
          ),
        }}
      />

        <Tabs.Screen
  name="stories"
  options={{
    title: 'Stories',
    tabBarIcon: ({ color, size }) => (
      <Ionicons name="aperture-outline" size={size} color={color} />
    ),
  }}
/>

<Tabs.Screen
  name="communities"
  options={{
    title: 'Rooms',
    tabBarIcon: ({ color, size }) => (
      <Ionicons name="people-outline" size={size} color={color} />
    ),
  }}
/>

<Tabs.Screen
  name="search"
  options={{
    title: 'Search',
    tabBarIcon: ({ color, size }) => <Ionicons name="search-outline" size={size} color={color} />,
  }}
/>
<Tabs.Screen
  name="ratings"
  options={{
    title: 'Ratings',
    tabBarIcon: ({ color, size }) => <Ionicons name="star-outline" size={size} color={color} />,
  }}
/>
<Tabs.Screen name="safety" options={{ href: null }} />

      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person-circle-outline" size={size} color={color} />
          ),
        }}
      />

      {/* Hidden routes (not shown in bottom tab bar) */}
      <Tabs.Screen name="index" options={{ href: null }} />
      <Tabs.Screen name="auth" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="onboarding" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="chat/[id]" options={{ href: null, tabBarStyle: { display: 'none' } }} />
    </Tabs>
  );
}