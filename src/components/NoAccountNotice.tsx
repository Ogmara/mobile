/**
 * The "no active account" placeholder every screen shares (mobile 0.62.0).
 * On a device without any account it offers account creation (lib/firstRun.ts);
 * otherwise it keeps the plain "Connect wallet" hint.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { useTheme, spacing, fontSize } from '../theme';
import Button from './Button';
import { ACCOUNT_SETUP_ROUTE, hasNoAccounts } from '../lib/firstRun';

interface Props {
  style?: StyleProp<ViewStyle>;
  /** One line, no button padding (composer bars). */
  compact?: boolean;
}

export default function NoAccountNotice({ style, compact }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const nav = useNavigation<any>();
  /** null while reading: nothing extra is shown until it is known. */
  const [none, setNone] = useState<boolean | null>(null);

  useEffect(() => {
    let live = true;
    void hasNoAccounts().then((v) => { if (live) setNone(v); });
    return () => { live = false; };
  }, []);

  if (none !== true) {
    return (
      <View style={style}>
        <Text style={[styles.text, { color: colors.textSecondary }]}>{t('wallet_connect')}</Text>
      </View>
    );
  }
  return (
    <View style={[compact ? styles.compact : styles.full, style]}>
      <Text style={[styles.text, { color: colors.textSecondary }]}>{t('first_run_hint')}</Text>
      <Button
        label={t('first_run_create')}
        size={compact ? 'sm' : 'md'}
        onPress={() => nav.navigate(ACCOUNT_SETUP_ROUTE.screen, ACCOUNT_SETUP_ROUTE.params)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  full: { alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  compact: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  text: { fontSize: fontSize.md, textAlign: 'center' },
});
