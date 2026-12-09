/**
 * Settings → Encryption: the key vault v2 notices and the recovery code
 * (mobile 0.62.0, clients §8.5.1 "Recovery code"; same flow as web 0.88.0
 * `RecoveryCodeSettings.tsx`).
 *
 * - **Notices** for the v2 vault, separate from the v1 ones: unreadable
 *   (restore with the recovery code, Retry, Replace), missing (Retry,
 *   Replace), written by a newer app, and "your recovery code no longer
 *   works". Replace needs TWO separate confirmations and runs only for the
 *   account captured before the first one opened.
 * - **Create:** 160 random bits shown ONCE as 9 groups of 4 characters, then
 *   the user retypes 2 randomly chosen code groups; only then is the
 *   RECOVERY_CODE slot added. With no v2 vault confirmed, the mint first shows
 *   the "No existing v2 backup could be confirmed…" warning and needs the
 *   user's OK. Success is shown only after the node served the vault back
 *   with the new slot opening (keyVault.ts).
 *
 * The code bytes live only in this component until the action ends and are
 * wiped then; the code is never put on the clipboard, and the inputs ask the
 * keyboard not to learn or suggest what is typed.
 */
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatRecoveryCode, generateRecoveryCode, parseRecoveryCode } from '@ogmara/sdk';
import { useTheme, spacing, fontSize, radius } from '../theme';
import Button from './Button';
import { showAlert } from './AlertHost';
import {
  createKeyVaultRecoveryCode,
  dismissKeyVaultCodeNotice,
  dismissKeyVaultRecoveryNudge,
  ensureKeyVaultRestored,
  keyVaultRecoveryNudge,
  keyVaultV2Account,
  keyVaultV2Issue,
  keyVaultV2Status,
  replaceKeyVaultV2,
  restoreKeyVaultWithRecoveryCode,
  retryKeyVault,
  subscribeKeyVaultStatus,
  type V2ActionResult,
} from '../lib/keyVault';

/** Normalize one typed group the way `parseRecoveryCode` does. */
const normGroup = (s: string) => s.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');

const RESULT_KEYS: Record<V2ActionResult, string> = {
  done: 'recovery_created',
  adopted: 'recovery_status_set', // only Replace returns it; completes the map
  needs_mint_confirm: 'recovery_failed',
  exists: 'recovery_exists',
  not_allowed: 'recovery_not_allowed',
  needs_update: 'recovery_needs_update',
  unreadable: 'recovery_not_allowed',
  wrong_code: 'recovery_wrong_code',
  failed: 'recovery_failed',
  stale: 'recovery_failed',
  unavailable: 'recovery_unavailable',
};

/** Two different code groups (never the checksum group, index 8), ascending. */
function pickCheckGroups(): [number, number] {
  const r = crypto.getRandomValues(new Uint32Array(2));
  const a = r[0]! % 8;
  let b = r[1]! % 7;
  if (b >= a) b++;
  return a < b ? [a, b] : [b, a];
}

/** One confirm dialog as a promise (true = the user accepted). */
function confirmAsync(title: string, body: string, action: string, cancel: string): Promise<boolean> {
  return new Promise((resolve) => {
    showAlert(title, body, [
      { text: cancel, style: 'cancel', onPress: () => resolve(false) },
      { text: action, style: 'destructive', onPress: () => resolve(true) },
    ]);
  });
}

/** Text-input props for a recovery code: no autocorrect, suggestions, autofill or learning. */
const CODE_INPUT_PROPS = {
  autoCapitalize: 'characters',
  autoCorrect: false,
  autoComplete: 'off',
  spellCheck: false,
  importantForAutofill: 'no',
  // Android: the only keyboard type that turns suggestions (and their learning) off.
  keyboardType: 'visible-password',
  contextMenuHidden: true,
} as const;

export default function RecoveryCodeSection() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [, setTick] = useState(0);
  const [step, setStep] = useState<'intro' | 'show' | 'verify'>('intro');
  const [display, setDisplay] = useState('');
  const [checkIdx, setCheckIdx] = useState<[number, number]>([0, 1]);
  const [typed, setTyped] = useState<[string, string]>(['', '']);
  const [restoreInput, setRestoreInput] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const codeBytes = useRef<Uint8Array | null>(null);

  const wipe = () => {
    codeBytes.current?.fill(0);
    codeBytes.current = null;
    setDisplay('');
    setTyped(['', '']);
  };

  useEffect(() => {
    // Opened: make sure this session's restore ran, so the v2 state is real.
    ensureKeyVaultRestored();
    const off = subscribeKeyVaultStatus(() => setTick((n) => n + 1));
    return () => {
      off();
      codeBytes.current?.fill(0);
      codeBytes.current = null;
    };
  }, []);

  const status = keyVaultV2Status();
  const issue = keyVaultV2Issue();
  const nudge = keyVaultRecoveryNudge();

  const statusText = (() => {
    switch (status.kind) {
      case 'unsupported': return t('recovery_status_unsupported');
      case 'idle': return t('recovery_status_checking');
      case 'held': return status.hasRecoverySlot ? t('recovery_status_set') : t('recovery_status_none');
      case 'absent': return t('recovery_status_none');
      case 'blocked': return status.reason === 'needs_update' ? t('recovery_needs_update') : t('recovery_status_blocked');
    }
  })();
  const canCreate = (status.kind === 'held' && !status.hasRecoverySlot) || status.kind === 'absent';

  const start = () => {
    wipe();
    setMsg('');
    const c = generateRecoveryCode();
    codeBytes.current = c.codeBytes;
    setDisplay(c.display);
    setCheckIdx(pickCheckGroups());
    setStep('show');
    dismissKeyVaultRecoveryNudge();
  };

  const cancel = () => {
    wipe();
    setStep('intro');
  };

  const confirmAndCreate = async () => {
    const bytes = codeBytes.current;
    if (!bytes) return;
    const groups = formatRecoveryCode(bytes).split('-');
    const [i, j] = checkIdx;
    if (normGroup(typed[0]) !== groups[i] || normGroup(typed[1]) !== groups[j]) {
      setMsg(t('recovery_retype_mismatch'));
      return;
    }
    setBusy(true);
    setMsg('');
    try {
      let out = await createKeyVaultRecoveryCode(bytes, false);
      if (out === 'needs_mint_confirm') {
        const ok = await confirmAsync(t('recovery_title'), t('recovery_mint_warning'), t('recovery_confirm'), t('recovery_cancel'));
        if (!ok) {
          setMsg(t('recovery_cancelled'));
          return;
        }
        out = await createKeyVaultRecoveryCode(bytes, true);
      }
      setMsg(t(RESULT_KEYS[out]));
      // `stale`: the account changed — never offer this code to the new one.
      if (out === 'done' || out === 'exists' || out === 'stale') {
        wipe();
        setStep('intro');
      }
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    const p = parseRecoveryCode(restoreInput);
    // Never leave a typed recovery code in the field.
    setRestoreInput('');
    if (!p.ok) {
      setMsg(t('recovery_check_code'));
      return;
    }
    setBusy(true);
    setMsg('');
    try {
      const out = await restoreKeyVaultWithRecoveryCode(p.codeBytes);
      setMsg(out === 'done' ? t('recovery_restored')
        : out === 'wrong_code' ? t('recovery_wrong_code')
          : out === 'not_allowed' ? t('recovery_no_v2_backup')
            : out === 'needs_update' ? t('recovery_needs_update') : t('recovery_restore_failed'));
    } finally {
      p.codeBytes.fill(0);
      setBusy(false);
    }
  };

  const replace = async () => {
    // Captured BEFORE the first confirm: the replace runs only for this account.
    const account = keyVaultV2Account();
    if (!account) return;
    const ok1 = await confirmAsync(t('keyvault_v2_replace'), t('keyvault_v2_replace_confirm1'), t('keyvault_v2_replace'), t('recovery_cancel'));
    if (!ok1) return;
    const ok2 = await confirmAsync(t('keyvault_v2_replace'), t('keyvault_v2_replace_confirm2'), t('keyvault_v2_replace'), t('recovery_cancel'));
    if (!ok2) return;
    setBusy(true);
    setMsg('');
    try {
      const out = await replaceKeyVaultV2(account);
      setMsg(out === 'done' ? t('keyvault_v2_replaced')
        : out === 'adopted' ? t('recovery_status_set')
          : out === 'unreadable' ? t('keyvault_v2_peer_unreadable')
            : t(RESULT_KEYS[out]));
    } finally {
      setBusy(false);
    }
  };

  const issueBody = issue === 'v2-unreadable' ? 'keyvault_v2_unreadable_body'
    : issue === 'v2-missing' ? 'keyvault_v2_missing_body'
      : issue === 'v2-needs-update' ? 'keyvault_v2_needs_update_body'
        : issue === 'v2-code-invalid' ? 'keyvault_v2_code_invalid_body' : null;
  const inputStyle = [styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.bgPrimary }];

  return (
    <View style={styles.wrap}>
      {issueBody && (
        <View style={styles.block}>
          <Text style={[styles.title, { color: colors.warning }]}>{t('e2e_blocked_title')}</Text>
          <Text style={[styles.hint, { color: colors.textSecondary }]}>{t(issueBody)}</Text>
          <View style={styles.actions}>
            {issue === 'v2-code-invalid' ? (
              <Button label={t('done')} variant="secondary" size="sm" onPress={dismissKeyVaultCodeNotice} />
            ) : (
              <Button label={t('e2e_retry')} variant="secondary" size="sm" disabled={busy} onPress={retryKeyVault} />
            )}
            {(issue === 'v2-unreadable' || issue === 'v2-missing') && (
              <Button label={t('keyvault_v2_replace')} variant="danger" size="sm" disabled={busy} onPress={() => { void replace(); }} />
            )}
          </View>
        </View>
      )}

      {nudge && step === 'intro' && (
        <View style={styles.block}>
          <Text style={[styles.hint, { color: colors.textPrimary }]}>{t('recovery_nudge')}</Text>
          <View style={styles.actions}>
            <Button label={t('recovery_create')} size="sm" onPress={start} />
            <Button label={t('recovery_cancel')} variant="ghost" size="sm" onPress={dismissKeyVaultRecoveryNudge} />
          </View>
        </View>
      )}

      <View style={styles.block}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>{t('recovery_title')}</Text>
        <Text style={[styles.hint, { color: colors.textSecondary }]}>{t('recovery_explain')}</Text>
        <Text style={[styles.hint, { color: colors.textPrimary, fontWeight: '600' }]}>{statusText}</Text>

        {step === 'intro' && canCreate && !nudge && (
          <View style={styles.actions}>
            <Button label={t('recovery_create')} variant="secondary" size="sm" disabled={busy} onPress={start} />
          </View>
        )}

        {step === 'show' && (
          <>
            <Text style={[styles.hint, { color: colors.warning, fontWeight: '600' }]}>{t('recovery_write_down')}</Text>
            <View style={[styles.code, { backgroundColor: colors.bgTertiary }]} accessibilityLabel={t('recovery_title')}>
              {display.split('-').map((g, i) => (
                <Text key={i} selectable={false} style={[styles.codeGroup, { color: colors.textPrimary }]}>{g}</Text>
              ))}
            </View>
            <View style={styles.actions}>
              <Button label={t('recovery_written')} size="sm" onPress={() => setStep('verify')} />
              <Button label={t('recovery_cancel')} variant="ghost" size="sm" onPress={cancel} />
            </View>
          </>
        )}

        {step === 'verify' && (
          <>
            <Text style={[styles.hint, { color: colors.textSecondary }]}>
              {t('recovery_retype', { a: checkIdx[0] + 1, b: checkIdx[1] + 1 })}
            </Text>
            <View style={styles.actions}>
              <TextInput
                {...CODE_INPUT_PROPS}
                style={[...inputStyle, styles.groupInput]}
                maxLength={4}
                placeholder={`#${checkIdx[0] + 1}`}
                placeholderTextColor={colors.textSecondary}
                value={typed[0]}
                onChangeText={(v) => setTyped([v, typed[1]])}
              />
              <TextInput
                {...CODE_INPUT_PROPS}
                style={[...inputStyle, styles.groupInput]}
                maxLength={4}
                placeholder={`#${checkIdx[1] + 1}`}
                placeholderTextColor={colors.textSecondary}
                value={typed[1]}
                onChangeText={(v) => setTyped([typed[0], v])}
              />
            </View>
            <View style={styles.actions}>
              <Button label={t('recovery_confirm')} size="sm" loading={busy} disabled={busy} onPress={() => { void confirmAndCreate(); }} />
              <Button label={t('recovery_back')} variant="secondary" size="sm" disabled={busy} onPress={() => setStep('show')} />
              <Button label={t('recovery_cancel')} variant="ghost" size="sm" disabled={busy} onPress={cancel} />
            </View>
          </>
        )}

        {issue === 'v2-unreadable' && (
          <>
            <Text style={[styles.hint, { color: colors.textSecondary }]}>{t('recovery_restore_explain')}</Text>
            <TextInput
              {...CODE_INPUT_PROPS}
              style={inputStyle}
              placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
              placeholderTextColor={colors.textSecondary}
              value={restoreInput}
              onChangeText={setRestoreInput}
            />
            <View style={styles.actions}>
              <Button label={t('recovery_restore')} size="sm" loading={busy} disabled={busy} onPress={() => { void restore(); }} />
            </View>
          </>
        )}

        {msg !== '' && (
          <Text style={[styles.hint, { color: colors.textPrimary }]} accessibilityLiveRegion="polite">{msg}</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: spacing.md },
  block: { gap: spacing.xs },
  title: { fontSize: fontSize.md, fontWeight: '600' },
  hint: { fontSize: fontSize.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs, alignItems: 'center' },
  code: {
    flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm,
    padding: spacing.md, borderRadius: radius.md, marginTop: spacing.xs,
  },
  codeGroup: { fontFamily: 'monospace', fontSize: fontSize.lg, letterSpacing: 1.5, width: '28%' },
  input: {
    borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs,
    fontFamily: 'monospace', fontSize: fontSize.md, minHeight: 44,
  },
  groupInput: { width: 96 },
});
