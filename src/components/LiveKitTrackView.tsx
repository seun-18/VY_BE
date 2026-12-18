import React, { useEffect, useRef } from 'react';
import { Platform, View, StyleSheet } from 'react-native';
import type { RemoteTrack, LocalTrack, Track } from 'livekit-client';

type Props = {
  track: RemoteTrack | LocalTrack;
  kind: Track.Kind;
  mirror?: boolean;
  height?: number;
};

export default function LiveKitTrackView({ track, kind, mirror = false, height = 190 }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web' || !containerRef.current) return;

    const el = track.attach() as HTMLVideoElement | HTMLAudioElement;
    if (kind === 'video' && el instanceof HTMLVideoElement) {
      el.playsInline = true;
      el.autoplay = true;
      el.style.width = '100%';
      el.style.height = '100%';
      el.style.objectFit = 'cover';
      el.style.borderRadius = '12px';
      if (mirror) el.style.transform = 'scaleX(-1)';
    } else if (kind === 'audio' && el instanceof HTMLAudioElement) {
      el.autoplay = true;
    }

    containerRef.current.innerHTML = '';
    containerRef.current.appendChild(el);

    return () => {
      track.detach(el);
      el.remove();
    };
  }, [track, kind, mirror]);

  if (Platform.OS !== 'web') return null;

  if (kind === 'audio') {
    return <View ref={containerRef as any} style={styles.hiddenAudio} />;
  }

  return <View ref={containerRef as any} style={[styles.videoBox, { height }]} />;
}

const styles = StyleSheet.create({
  videoBox: {
    width: '100%',
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#09090B',
  },
  hiddenAudio: {
    width: 0,
    height: 0,
    overflow: 'hidden',
  },
});