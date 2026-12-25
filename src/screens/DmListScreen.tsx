/**
 * DM List — direct message conversations.
 *
 * Lists conversations ordered by last activity. Requires wallet auth.
 * FAB for starting a new DM by entering a klv1 address.
 */

import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  RefreshControl,
  StyleSheet,
  TouchableOpacity,
  Modal,
  TextInput,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme, spacing, fontSize, radius } from '../theme';
import { useConnection } from '../context/ConnectionContext';
import { useApi } from '../hooks/useApi';
import { useUserDisplay } from '../hooks/useUserDisplay';
import { ensureHiddenDmsLoaded, isConversationHidden, hideConversation } from '../lib/dmHide';
import { clearCachedMessages } from '../lib/messageCache';
import QuickMenu from '../components/QuickMenu';
import ConfirmModal from '../components/ConfirmModal';
import type { DmConversation } from '@ogmara/sdk';
import type { DmStackParamList } from '../navigation/types';
import { showAlert } from '../components/AlertHost';
import Button from '../components/Button';
import { formatDateTime } from '../lib/datetime';
import NoAccountNotice from '../components/NoAccountNotice';
import { navigateAnywhere } from '../lib/crossTabNav';

type NavProp = NativeStackNavigationProp<DmStackParamList, 'DmList'>;

// A row needs its own component (not an inline function) because it calls
// `useUserDisplay`, a hook — FlatList's `renderItem` is called outside any
// component body, so a hook can't run directly inside it. This previously
// just rendered the raw address with no lookup at all.
function DmConversationRow({
  item,
  colors,
  onPress,
  onLongPress,
}: {
  item: DmConversation;
  colors: ReturnType<typeof useTheme>['colors'];
  onPress: (displayName: string | null) => void;
  onLongPress: () => void;
}) {
  const { displayName } = useUserDisplay(item.peer);
  // `.trim()` before checking truthiness (a name of just whitespace is
  // effectively empty, not a blank-but-"valid" name/first character) and
  // `Array.from(...)[0]` instead of raw `[0]` indexing for the avatar
  // initial (a non-BMP first character, e.g. an emoji, is a UTF-16
  // surrogate pair — `[0]` would grab only half of it and render a broken
  // glyph).
  const trimmedName = displayName?.trim();
  const label = trimmedName || `${item.peer.slice(0, 16)}...`;
  const avatarInitial = (trimmedName ? Array.from(trimmedName)[0] : item.peer[4])?.toUpperCase() || '?';
  return (
    <TouchableOpacity
      style={[styles.row, { borderBottomColor: colors.border }]}
      activeOpacity={0.7}
      onPress={() => onPress(displayName)}
      onLongPress={onLongPress}
    >
      <View style={[styles.avatar, { backgroundColor: colors.accentPrimary }]}>
        <Text style={[styles.avatarText, { color: colors.textInverse }]}>
          {avatarInitial}
        </Text>
      </View>
      <View style={styles.rowContent}>
        <Text style={[styles.peer, { color: colors.textPrimary }]}>
          {label}
        </Text>
        <Text style={[styles.time, { color: colors.textSecondary }]}>
          {formatDateTime(item.last_message_at)}
        </Text>
      </View>
      {item.unread_count > 0 && (
        <View style={[styles.unread, { backgroundColor: colors.accentPrimary }]}>
          <Text style={[styles.unreadText, { color: colors.textInverse }]}>
            {item.unread_count}
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

export default function DmListScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { client, signer, nodeUrl } = useConnection();
  const navigation = useNavigation<NavProp>();
  const [newDmOpen, setNewDmOpen] = useState(false);
  const [newDmAddress, setNewDmAddress] = useState('');

  const { data, refreshing, onRefresh } = useApi(
    async () => {
      if (!client || !signer) return { conversations: [], total: 0 };
      return client.getDmConversations();
    },
    [client, signer],
  );

  // Refresh when this tab regains focus — otherwise, returning here after
  // reading a conversation (which marks it read server-side) never updates
  // the stale unread_count in local state, so the badge stuck around until
  // an app restart.
  useFocusEffect(
    useCallback(() => {
      if (client) onRefresh();
    }, [client, onRefresh]),
  );

  // Hydrate hidden-DM state once on mount.
  const [hiddenTick, setHiddenTick] = useState(0);
  React.useEffect(() => {
    ensureHiddenDmsLoaded().then(() => setHiddenTick((v) => v + 1));
  }, []);

  const allConversations = data?.conversations ?? [];
  const conversations = useMemo(
    () => allConversations.filter((c) => !isConversationHidden(c.peer, c.last_message_at)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hiddenTick forces recompute after hydration/delete
    [allConversations, hiddenTick],
  );

  // --- Long-press "Delete conversation" ---
  const [menuTarget, setMenuTarget] = useState<DmConversation | null>(null);
  const [menuVisible, setMenuVisible] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<DmConversation | null>(null);

  const menuItems = useMemo(() => {
    if (!menuTarget) return [];
    return [
      {
        icon: 'trash-outline' as const,
        label: t('dm_delete'),
        danger: true,
        onPress: () => setConfirmTarget(menuTarget),
      },
    ];
  }, [menuTarget, t]);

  const handleStartDm = () => {
    const addr = newDmAddress.trim();
    if (!addr.startsWith('klv1') || addr.length < 10) {
      showAlert('Invalid address', 'Enter a valid klv1... address');
      return;
    }
    setNewDmOpen(false);
    setNewDmAddress('');
    navigateAnywhere(navigation, 'DmConversation', { address: addr });
  };

  const renderConversation = ({ item }: { item: DmConversation }) => (
    <DmConversationRow
      item={item}
      colors={colors}
      onPress={(displayName) => navigateAnywhere(navigation, 'DmConversation', {
        address: item.peer,
        ...(displayName ? { displayName } : {}),
      })}
      onLongPress={() => { setMenuTarget(item); setMenuVisible(true); }}
    />
  );

  if (!signer) {
    return (
      <View style={[styles.container, styles.empty, { backgroundColor: colors.bgPrimary }]}>
        <NoAccountNotice />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.bgPrimary }]}>
      <FlatList
        data={conversations}
        keyExtractor={(item) => item.conversation_id}
        renderItem={renderConversation}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.accentPrimary}
          />
        }
        contentContainerStyle={conversations.length === 0 ? styles.emptyContainer : undefined}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              No conversations yet
            </Text>
          </View>
        }
      />

      {/* New DM FAB */}
      <TouchableOpacity
        style={[styles.fab, { backgroundColor: colors.accentPrimary }]}
        onPress={() => setNewDmOpen(true)}
      >
        <Text style={[styles.fabText, { color: colors.textInverse }]}>+</Text>
      </TouchableOpacity>

      {/* New DM modal */}
      <Modal visible={newDmOpen} transparent animationType="fade" onRequestClose={() => setNewDmOpen(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setNewDmOpen(false)}>
          <View style={[styles.modalContent, { backgroundColor: colors.bgSecondary }]}>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>New Message</Text>
            <TextInput
              style={[styles.modalInput, { color: colors.textPrimary, backgroundColor: colors.bgTertiary }]}
              placeholder="klv1... address"
              placeholderTextColor={colors.textSecondary}
              value={newDmAddress}
              onChangeText={setNewDmAddress}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
            />
            <Button label="Start Conversation" onPress={handleStartDm} fullWidth style={styles.modalBtn} />
          </View>
        </TouchableOpacity>
      </Modal>

      <QuickMenu
        visible={menuVisible}
        onClose={() => setMenuVisible(false)}
        items={menuItems}
        anchor="bottom"
      />
      <ConfirmModal
        visible={!!confirmTarget}
        title={t('dm_delete')}
        message={t('dm_delete_confirm')}
        confirmLabel={t('dm_delete')}
        danger
        onConfirm={() => {
          if (confirmTarget) {
            hideConversation(confirmTarget.peer);
            setHiddenTick((v) => v + 1);
            // A hidden conversation reappears automatically if the peer sends
            // a new message (see dmHide.ts) — so this only clears the local
            // paint-instantly cache, not the server-side history. Deferred
            // one tick for the same reason web/desktop defer theirs: lets
            // any unmount-triggered flush from a currently-open DmConversationScreen
            // for this peer land first, so it can't resurrect what's cleared here.
            const peer = confirmTarget.peer;
            setTimeout(() => { clearCachedMessages('dm', peer, nodeUrl).catch(() => {}); }, 0);
          }
        }}
        onClose={() => setConfirmTarget(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  emptyContainer: { flex: 1 },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyText: { fontSize: fontSize.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: { fontSize: fontSize.lg, fontWeight: '600' },
  rowContent: { flex: 1, marginLeft: spacing.md },
  peer: { fontSize: fontSize.md, fontWeight: '600' },
  time: { fontSize: fontSize.xs, marginTop: spacing.xs },
  unread: {
    minWidth: 24,
    height: 24,
    borderRadius: radius.full,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
  },
  unreadText: { fontSize: fontSize.xs, fontWeight: '700' },
  fab: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.lg,
    width: 56,
    height: 56,
    borderRadius: radius.full,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 4,
  },
  fabText: { fontSize: fontSize.xl, fontWeight: '600' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    width: '85%',
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  modalTitle: { fontSize: fontSize.lg, fontWeight: '700', marginBottom: spacing.md },
  modalInput: {
    padding: spacing.md,
    borderRadius: radius.md,
    fontSize: fontSize.sm,
    marginBottom: spacing.md,
  },
  modalBtn: { marginTop: spacing.md },
});
