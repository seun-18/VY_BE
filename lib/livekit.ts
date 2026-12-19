import {
  Room,
  RoomEvent,
  RemoteTrack,
  LocalTrack,
  RemoteParticipant,
} from 'livekit-client';
import { supabase } from './supabase';

export type LiveKitJoinOptions = {
  canPublish?: boolean;
  audio?: boolean;
  video?: boolean;
  onParticipantChange?: (count: number) => void;
  onTrackSubscribed?: (track: RemoteTrack, participant: RemoteParticipant) => void;
  onTrackUnsubscribed?: (track: RemoteTrack) => void;
  onLocalTrackPublished?: (track: LocalTrack) => void;
  onDisconnected?: () => void;
};

export type LiveKitJoinResult = {
  room: Room;
  leave: () => Promise<void>;
};

export async function joinLiveKitRoom(
  roomName: string,
  options: LiveKitJoinOptions = {}
): Promise<LiveKitJoinResult> {
  const {
    canPublish = false,
    audio = false,
    video = false,
    onParticipantChange,
    onTrackSubscribed,
    onTrackUnsubscribed,
    onLocalTrackPublished,
    onDisconnected,
  } = options;

  const { data, error } = await supabase.functions.invoke('livekit-token', {
    body: { roomName, canPublish },
  });

  if (error || !data?.token || !data?.url) {
    throw new Error(error?.message || 'Could not retrieve LiveKit room token.');
  }

  const room = new Room({
    adaptiveStream: true,
    dynacast: true,
  });

  const emitCount = () => {
    const total = room.remoteParticipants.size + 1;
    onParticipantChange?.(total);
  };

  room
    .on(RoomEvent.ParticipantConnected, emitCount)
    .on(RoomEvent.ParticipantDisconnected, emitCount)
    .on(RoomEvent.TrackSubscribed, (track, _pub, participant) => {
      onTrackSubscribed?.(track, participant);
    })
    .on(RoomEvent.TrackUnsubscribed, (track) => {
      onTrackUnsubscribed?.(track);
    })
    .on(RoomEvent.LocalTrackPublished, (pub) => {
      if (pub.track) onLocalTrackPublished?.(pub.track);
    })
    .on(RoomEvent.Disconnected, () => {
      onDisconnected?.();
    });

  await room.connect(data.url, data.token);
  emitCount();

  if (canPublish) {
    if (audio) await room.localParticipant.setMicrophoneEnabled(true);
    if (video) await room.localParticipant.setCameraEnabled(true);
  }

  return {
    room,
    leave: async () => {
      await room.disconnect();
    },
  };
}