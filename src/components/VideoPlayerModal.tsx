/**
 * Plays one video on a full screen: a decrypted file, or a public one straight from the node.
 *
 * The player's own fullscreen button is off. It opens a separate Android activity, which would
 * stay in front of the app's lock screen. Playback stops when the app goes to the background.
 */
import React, { useEffect } from 'react';
import { AppState, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { shareFileFromUri } from '../lib/fileShare';

export interface PlayableVideo {
  uri: string;
  name: string;
  mime: string;
}

export function VideoPlayerModal({ video, onClose }: { video: PlayableVideo | null; onClose: () => void }) {
  return video ? <Player key={video.uri} video={video} onClose={onClose} /> : null;
}

function Player({ video, onClose }: { video: PlayableVideo; onClose: () => void }) {
  const { t } = useTranslation();
  const player = useVideoPlayer(video.uri, (p) => {
    // The tap may have been a while ago: a private video is decrypted first.
    if (AppState.currentState === 'active') p.play();
  });
  // The library only pauses a video that is already playing. One that is still loading would
  // start later, with the app in the background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') player.pause();
    });
    return () => sub.remove();
  }, [player]);
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  return (
    <Modal visible transparent={false} animationType="fade" onRequestClose={onClose}>
      <View style={styles.screen}>
        {status === 'error' ? (
          <Text style={styles.error}>{t('media_video_failed')}</Text>
        ) : (
          <VideoView
            player={player}
            style={styles.video}
            contentFit="contain"
            nativeControls
            fullscreenOptions={{ enable: false }}
            allowsPictureInPicture={false}
          />
        )}
        <View style={styles.toolbar}>
          <TouchableOpacity
            style={styles.button}
            accessibilityLabel={t('media_tap_to_share')}
            onPress={() => { player.pause(); void shareFileFromUri(video.uri, video.name, video.mime); }}
          >
            <Ionicons name="share-outline" size={20} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.button} accessibilityLabel={t('close')} onPress={onClose}>
            <Ionicons name="close" size={22} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000', justifyContent: 'center' },
  video: { flex: 1, marginVertical: 48 },
  error: { color: '#fff', textAlign: 'center', padding: 24 },
  toolbar: { position: 'absolute', top: 48, right: 16, flexDirection: 'row', gap: 10 },
  button: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center', justifyContent: 'center',
  },
});
