/** A video in a message or post: its preview, if it has one, with a play button. */
import React from 'react';
import { ActivityIndicator, ImageBackground, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { fontSize, radius, spacing } from '../theme';

interface Props {
  preview?: string | null;
  name: string;
  loading?: boolean;
  failed?: boolean;
  onPress: () => void;
  /** Width of the row instead of a chat bubble. */
  wide?: boolean;
}

export default function VideoTile({ preview, name, loading, failed, onPress, wide }: Props) {
  const { t } = useTranslation();
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={loading}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={`${t('media_play_video')}: ${name}`}
      style={wide ? styles.wide : styles.bubble}
    >
      <ImageBackground source={preview ? { uri: preview } : undefined} style={styles.fill} resizeMode="cover">
        <View style={styles.button}>
          {loading ? <ActivityIndicator color="#fff" /> : <Ionicons name="play" size={28} color="#fff" />}
        </View>
        <Text style={styles.name} numberOfLines={1}>{failed ? t('media_video_failed') : name}</Text>
      </ImageBackground>
    </TouchableOpacity>
  );
}

const box = { aspectRatio: 4 / 3, borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#000', marginTop: spacing.xs } as const;
const styles = StyleSheet.create({
  bubble: { ...box, width: 220 },
  wide: { ...box, width: '100%', aspectRatio: 16 / 9 },
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  button: {
    width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center', justifyContent: 'center',
  },
  name: {
    position: 'absolute', left: 0, right: 0, bottom: 0, color: '#fff', fontSize: fontSize.xs,
    backgroundColor: 'rgba(0,0,0,0.45)', paddingHorizontal: spacing.sm, paddingVertical: 2,
  },
});
