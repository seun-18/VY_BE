import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';

export default function RootLayout() {
  return (
    <>
      <StatusBar style="light" />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarStyle: {
            backgroundColor: '#0D0D0F',
            borderTopColor: '#27272A',
            borderTopWidth: 1,
            height: 76,
            paddingBottom: 14,
            paddingTop: 8,
          },
          tabBarActiveTintColor: '#1DB954',
          tabBarInactiveTintColor: '#71717A',
          tabBarLabelStyle: {
            fontSize: 12,
            fontWeight: '600',
          },

          <Tabs.Screen
  name="matches"
  options={{
    title: 'Matches',
    tabBarIcon: ({ color, size }) => <Ionicons name="heart-outline" size={size} color={color} />,
  }}
/>
<Tabs.Screen
  name="explore"
  options={{
    title: 'Explore',
    tabBarIcon: ({ color, size }) => <Ionicons name="compass-outline" size={size} color={color} />,
  }}
/>
<Tabs.Screen
  name="lifestyle"
  options={{
    title: 'Lifestyle',
    tabBarIcon: ({ color, size }) => <Ionicons name="sparkles-outline" size={size} color={color} />,
  }}
/>
<Tabs.Screen
  name="profile"
  options={{
    title: 'Profile',
    tabBarIcon: ({ color, size }) => <Ionicons name="person-circle-outline" size={size} color={color} />,
  }}
/>

        }}
      >
        {/* Hidden from bottom tab bar */}
        <Tabs.Screen
          name="index"
          options={{ href: null, tabBarStyle: { display: 'none' } }}
        />
        <Tabs.Screen
          name="auth"
          options={{ href: null, tabBarStyle: { display: 'none' } }}
        />

        {/* Main VYBE Tabs */}
        <Tabs.Screen
          name="explore"
          options={{
            title: 'Matches',
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="sparkles" size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: 'Profile',
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="person" size={size} color={color} />
            ),
          }}
        />

        <Tabs.Screen
          name="inbox"
          options={{
            title: 'Inbox',
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="chatbubbles" size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="chat/[id]"
          options={{ href: null, tabBarStyle: { display: 'none' } }}
        />

      </Tabs>
    </>
  );
}