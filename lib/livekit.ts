import { useRef, useState } from 'react';
import { Alert } from 'react-native';
import { joinLiveKitRoom, LiveKitJoinResult } from '../../lib/livekit';

const lkRef = useRef<LiveKitJoinResult | null>(null);
const [participantCount, setParticipantCount] = useState(0);

const connectRoom = async (roomId: string, asHost: boolean) => {
  try {
    lkRef.current = await joinLiveKitRoom(`vybe-live-${roomId}`, {
      canPublish: asHost,
      audio: asHost,
      video: asHost,
      onParticipantChange: setParticipantCount,
      onDisconnected: () => setParticipantCount(0),
    });
  } catch (err: any) {
    Alert.alert('LiveKit error', err?.message || 'Could not join room.');
  }
};

const disconnectRoom = async () => {
  await lkRef.current?.leave();
  lkRef.current = null;
};