/**
 * Create Channel — UI for creating a new chat channel.
 *
 * Supports three types:
 * - Public (type 0): discoverable, everyone can read and write
 * - Read-Public (type 1): discoverable, everyone reads, only admins write
 * - Private (type 2): L2-only, invitation-based — channel_id is derived by
 *   `OgmaraClient.createChannel` itself (security fix, l2-node 0.139.0: the
 *   derivation must use the resolved WALLET identity, verified node-side —
 *   centralized in the SDK rather than duplicated here, which is what
 *   previously made it possible to accidentally hash the wrong address).
 *
 * Uses SDK client.createChannel() for clean API interaction.
 */

import React, { useEffect, useRef, useState } from 'react';
import { newPrivateSlug, SlugField, type SlugView } from '@ogmara/sdk';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import KeyboardAwareView from '../components/KeyboardAwareView';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { useTheme, spacing, fontSize, radius } from '../theme';
import { useConnection } from '../context/ConnectionContext';
import { debugLog } from '../lib/debug';
import { channelInputProblem, isNotFound, isUnpublished } from '../lib/channelCreate';
import { lookupChannelSlug, registerChannelOnChain } from '../lib/kleverTx';
import { addJoinedChannelFor } from '../lib/joinedChannels';
import { pinOwnPrivateChannel } from '../lib/channelCrypto';
import { isSameAccount } from '../lib/accountGuard';
import { showAlert } from '../components/AlertHost';
import { showTxError } from '../components/txAlerts';
import Button from '../components/Button';
import SegmentedControl from '../components/SegmentedControl';
import { openAccountSetupOr } from '../lib/firstRun';

export default function CreateChannelScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { client, signer, address, walletAddress } = useConnection();
  // Wallet mirrored during render. NOTE: App.tsx remounts the whole tree keyed
  // on `walletAddress`, so after a switch THIS (old) instance never re-renders
  // and this ref keeps the OLD wallet — it does not by itself detect a switch.
  // The guard is effectively carried by `client.address`, which
  // `withSigner` changes IN PLACE on the shared client object (see
  // lib/accountGuard.ts). Kept as a cheap second signal for any in-place
  // wallet change that doesn't remount.
  const walletAddressRef = useRef(walletAddress);
  walletAddressRef.current = walletAddress;
  const navigation = useNavigation();
  const [displayName, setDisplayName] = useState('');
  const [description, setDescription] = useState('');
  const [channelType, setChannelType] = useState<0 | 1 | 2>(0);
  const [creating, setCreating] = useState(false);
  const [status, setStatus] = useState('');

  // The slug field: follows the display name until the user types a slug, and
  // asks the contract whether it is free. Never for a private channel: its name
  // must not leave the device, and its slug is internal.
  const [slugView, setSlugView] = useState<SlugView>({ slug: '', state: { kind: 'idle' } });
  const fieldRef = useRef<SlugField | null>(null);
  fieldRef.current ??= new SlugField({
    lookup: (slug) => lookupChannelSlug(slug, walletAddressRef.current ?? ''),
    wallet: () => walletAddressRef.current ?? '',
    onChange: setSlugView,
  });
  const slugField = fieldRef.current;
  useEffect(() => () => slugField.dispose(), [slugField]);
  const chooseType = (type: 0 | 1 | 2) => {
    setChannelType(type);
    slugField.setActive(type !== 2);
  };
  const slugState = slugView.state;
  /** Not while the check runs: a suggested slug may still change then. */
  const slugReady = ['free', 'mine', 'unknown'].includes(slugState.kind);
  const slugNote = (): { text: string; color: string } | null => {
    switch (slugState.kind) {
      case 'checking': return { text: t('channel_slug_checking'), color: colors.textSecondary };
      case 'free': return slugView.replaced
        ? { text: t('channel_slug_replaced', { slug: slugView.replaced }), color: colors.textSecondary }
        : { text: `✓ ${t('channel_slug_free')}`, color: colors.success };
      case 'taken': return { text: `✗ ${t('channel_slug_taken')}`, color: colors.error };
      case 'mine': return { text: t('channel_slug_mine'), color: colors.textSecondary };
      case 'unknown': return { text: t('channel_slug_unknown'), color: colors.textSecondary };
      case 'invalid': return { text: t('channel_slug_invalid'), color: colors.error };
      default: return null;
    }
  };
  const note = slugNote();

  const handleCreate = async () => {
    // Read once: the form stays usable while the payment is confirmed.
    const type = channelType;
    const isPrivate = type === 2;
    const slug = isPrivate ? newPrivateSlug() : slugView.slug;
    const name = displayName.trim();
    const about = description.trim();
    const problem = isPrivate && !name ? 'channel_name_required' : channelInputProblem(slug, name, about);
    if (problem) {
      showAlert(t('error_generic'), t(problem));
      return;
    }
    // `walletAddress` / `client.address` are required up front so the
    // account-switch guard below can never abort AFTER the on-chain step for
    // a reason that was already true before it.
    if (!client || !signer || !address || !walletAddress || !client.address) {
      // No account on the device at all: straight to account creation (0.62.0).
      if (!signer) void openAccountSetupOr(navigation, () => showAlert(t('error_generic'), t('wallet_connect')));
      else showAlert(t('error_generic'), t('wallet_connect'));
      return;
    }

    // Account-switch guard (lib/accountGuard.ts): the on-chain registration
    // and its confirmation poll are long awaits, and `withSigner` mutates
    // THIS client on a switch — without the re-checks below, the L2
    // ChannelCreate would be signed as the NEW account (and the channel
    // added to its joined set) for a channel the OLD account registered.
    const start = { wallet: walletAddress, signer: client.address };
    const stillSame = () => isSameAccount(start, { wallet: walletAddressRef.current, signer: client.address });

    setCreating(true);
    try {
      // The L2 ChannelCreate envelope carries a channel_id. For Public/
      // Read-Public it's SC-assigned (fetched below); for Private,
      // `client.createChannel` derives it itself when omitted — see the
      // file-level doc comment for why that's no longer done here.
      let channelId: number | undefined;

      if (!isPrivate) {
        // Public / Read-Public are registered on-chain; the SC assigns the ID.
        setStatus(t('channel_create_onchain'));
        const registered = await registerChannelOnChain(slug, type, walletAddress, stillSame,
          () => setStatus(t('channel_create_confirming')));
        if (!registered) {
          // Switched before anything was paid.
          showAlert(t('channel_create_interrupted'), t('channel_create_interrupted_private'));
          return;
        }
        if (registered.registeredType !== undefined) {
          // This wallet registered the name before. Complete the channel only
          // if it was never published; a finished one must not be overwritten.
          let known;
          try {
            known = await client.getChannel(registered.id);
          } catch (e) {
            // Any other error says nothing about the channel: shown as it is.
            if (!isNotFound(e)) throw e;
          }
          if (!stillSame()) {
            showAlert(t('channel_create_interrupted'), t('channel_create_interrupted_private'));
            return;
          }
          // Deleted, or registered a moment ago and not seen by this node yet.
          let stop = '';
          if (!known?.channel) stop = 'channel_unknown_to_node';
          else if (!isUnpublished(known.channel)) stop = 'channel_already_yours';
          else if (registered.registeredType !== type) {
            // The registered type counts. Show it and let the user decide.
            chooseType(registered.registeredType);
            stop = 'channel_type_registered';
          }
          if (stop) {
            showAlert(t('error_generic'), t(stop));
            return;
          }
        }
        channelId = registered.id;
      } else {
        setStatus(t('channel_create_deriving'));
      }

      if (!stillSame()) {
        // Never sign the L2 ChannelCreate as the account switched TO — but
        // tell the user: for Public/Read-Public the previous account has
        // already registered (and paid for) the channel on-chain.
        debugLog('warn', 'Channel creation aborted: account switched mid-flow');
        showAlert(
          t('channel_create_interrupted'),
          t(isPrivate ? 'channel_create_interrupted_private' : 'channel_create_interrupted_onchain'),
        );
        return;
      }
      setStatus(t('channel_create_publishing'));
      const resp = await client.createChannel({
        channelId,
        slug,
        channelType: type,
        displayName: name || undefined,
        description: about || undefined,
        // P4: all new channels are E2E-encrypted (forced on, no toggle), matching
        // web and desktop. Omitting this would let the node fall back to
        // type-based defaults and leave mobile-created public channels plaintext.
        encryptionEnabled: true,
      });

      // Explicit account, not the active scope (see addJoinedChannelFor), so
      // this is correct even if a switch lands now: the channel was created
      // by — and belongs in the joined set of — the starting account.
      await addJoinedChannelFor(start.wallet!, resp.channel_id).catch((e) => {
        // Not fatal (the list also completes itself from the node), but a failed
        // write here is exactly what leaves a new channel off the list — log it.
        debugLog('warn', `Could not save created channel ${resp.channel_id} to the joined set: ${e instanceof Error ? e.message : String(e)}`);
      });
      // Verify-before-cover (0.58.0): pin ourselves as this private channel's
      // creator from our own first contact — a pin always wins over whatever
      // ChannelCreate a node later serves. Explicit account, like above.
      if (isPrivate) await pinOwnPrivateChannel(start.wallet!, client, resp.channel_id);
      // Created successfully under the starting account; if the user has
      // since switched, don't pop a success dialog over the other account.
      if (!stillSame()) return;

      showAlert(t('channel_created'), name || `#${slug}`, [
        { text: t('done'), onPress: () => navigation.goBack() },
      ]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      debugLog('warn', `Channel creation failed: ${msg}`);
      // Keep this slug and ask again who holds it: it may be registered by now, and a
      // new suggestion would make the user pay for a second channel.
      if (!isPrivate) { slugField.setSlug(slug); slugField.recheck(); }
      void showTxError(e, t('channel_create_failed'));
    } finally {
      setCreating(false);
      setStatus('');
    }
  };

  const typeOptions: { value: 0 | 1 | 2; label: string }[] = [
    { value: 0, label: t('channel_type_public') },
    { value: 1, label: t('channel_type_read_public') },
    { value: 2, label: t('channel_type_private') },
  ];

  return (
    <KeyboardAwareView
      style={[styles.container, { backgroundColor: colors.bgPrimary }]}
    >
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.heading, { color: colors.textPrimary }]}>{t('channel_create')}</Text>

        <Text style={[styles.label, { color: colors.textSecondary }]}>{t('channel_type_label')}</Text>
        <View style={styles.typeRow}>
          {/* Three mutually-exclusive options is a segmented control, not three
              buttons — same control the news feed's All/Following uses. */}
          <SegmentedControl
            segments={typeOptions.map((opt) => ({ value: String(opt.value), label: opt.label }))}
            value={String(channelType)}
            onChange={(v) => { if (!creating) chooseType(Number(v) as 0 | 1 | 2); }}
          />
        </View>

        {channelType === 2 && (
          <Text style={[styles.hint, { color: colors.textSecondary }]}>
            {t('channel_private_hint')}
          </Text>
        )}

        <Text style={[styles.label, { color: colors.textSecondary }]}>{t('channel_name_label')}</Text>
        <TextInput
          style={[styles.input, { color: colors.textPrimary, backgroundColor: colors.bgTertiary }]}
          placeholder={t('channel_name_placeholder')}
          placeholderTextColor={colors.textSecondary}
          value={displayName}
          onChangeText={(v) => { setDisplayName(v); slugField.setName(v); }}
          maxLength={64}
        />

        {channelType !== 2 && (
          <>
            <Text style={[styles.label, { color: colors.textSecondary }]}>{t('channel_slug_label')}</Text>
            <TextInput
              style={[styles.input, { color: colors.textPrimary, backgroundColor: colors.bgTertiary }]}
              placeholder="my-channel"
              placeholderTextColor={colors.textSecondary}
              accessibilityLabel={t('channel_slug_label')}
              value={slugView.slug}
              onChangeText={(v) => slugField.setSlug(v)}
              onBlur={() => slugField.blur()}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={64}
            />
            <Text style={[styles.hint, { color: colors.textSecondary }]}>{t('channel_slug_hint')}</Text>
            {note && (
              <Text style={[styles.slugNote, { color: note.color }]} accessibilityLiveRegion="polite">{note.text}</Text>
            )}
            {(slugState.kind === 'taken' || slugState.kind === 'mine') && slugState.alternative && (
              <Button
                label={t('channel_slug_use', { slug: slugState.alternative })}
                onPress={() => slugField.useAlternative()}
                variant="secondary"
                size="sm"
                style={styles.slugUse}
              />
            )}
          </>
        )}

        <Text style={[styles.label, { color: colors.textSecondary }]}>{t('channel_desc_label')}</Text>
        <TextInput
          style={[styles.input, styles.textArea, { color: colors.textPrimary, backgroundColor: colors.bgTertiary }]}
          placeholder={t('channel_desc_placeholder')}
          placeholderTextColor={colors.textSecondary}
          value={description}
          onChangeText={setDescription}
          multiline
          maxLength={256}
          textAlignVertical="top"
        />

        <Button
          label={t('channel_create')}
          onPress={handleCreate}
          loading={creating}
          disabled={channelType === 2 ? !displayName.trim() : !slugReady}
          fullWidth
          size="lg"
          style={styles.createBtn}
        />

        {/* On-chain creation waits on TX confirmation, which can take tens of
            seconds — without a progress line it reads as a hung button. */}
        {creating && status !== '' && (
          <Text style={[styles.status, { color: colors.textSecondary }]}>{status}</Text>
        )}
      </ScrollView>
    </KeyboardAwareView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.lg },
  heading: { fontSize: fontSize.xl, fontWeight: '700', marginBottom: spacing.lg },
  label: { fontSize: fontSize.sm, fontWeight: '600', marginBottom: spacing.xs, marginTop: spacing.md },
  input: { padding: spacing.md, borderRadius: radius.md, fontSize: fontSize.md },
  textArea: { minHeight: 80 },
  typeRow: { marginTop: spacing.xs },
  hint: { fontSize: fontSize.xs, marginTop: spacing.sm, fontStyle: 'italic' },
  slugNote: { fontSize: fontSize.sm, marginTop: spacing.xs },
  slugUse: { marginTop: spacing.sm, alignSelf: 'flex-start' },
  createBtn: { marginTop: spacing.xl },
  status: { fontSize: fontSize.sm, marginTop: spacing.md, textAlign: 'center' },
});
