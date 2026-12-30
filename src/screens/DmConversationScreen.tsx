/**
 * DM Conversation — message view with a single peer.
 *
 * Features: real-time updates via WebSocket, message edit/delete/react,
 * date grouping, author grouping, optimistic updates.
 * Per spec 03-l2-node.md section 4.2 (GET /api/v1/dm/:address/messages).
 */

import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { readCachedMessages, writeCachedMessages, clearCachedMessages, mergeMessages, isAccessRevokedError } from '../lib/messageCache';
import * as ImagePicker from 'expo-image-picker';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  AppState,
  type TextInputInstance,
} from 'react-native';
import KeyboardAwareView from '../components/KeyboardAwareView';
import { useTranslation } from 'react-i18next';
import { useTheme, spacing, fontSize, radius } from '../theme';
import { useConnection } from '../context/ConnectionContext';
import { useApi } from '../hooks/useApi';
import { useUserDisplay } from '../hooks/useUserDisplay';
import { decodePayload } from '../lib/payloadDecoder';
import { normalizeEnvelopes, normalizeEnvelope } from '../lib/envelopeNormalizer';
import { debugLog } from '../lib/debug';
import { e2eAvailable } from '../lib/cryptoEnv';
import {
  buildEncryptedDm,
  buildEncryptedDmEditEnvelope,
  decryptDmMessage,
  coverPeerDevices,
  dmDevicesNeedingUpdate,
  onDmDevicesNeedingUpdate,
  type DmDisplay,
} from '../lib/dmCrypto';
import { chatErrorKey } from '../lib/chatErrors';
import { encryptAndUploadFile } from '../lib/mediaCrypto';
import MessageBubble, { CHAT_REACTIONS, type ReplyContext } from '../components/MessageBubble';
import InfoModal from '../components/InfoModal';
import type { Envelope, MediaDescriptor } from '@ogmara/sdk';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import type { DmStackParamList } from '../navigation/types';
import { uploadErrorText } from '../lib/uploadError';

type Props = NativeStackScreenProps<DmStackParamList, 'DmConversation'>;

const EDIT_WINDOW_MS = 30 * 60 * 1000;
const GROUP_WINDOW_MS = 2 * 60 * 1000;
const MAX_LOCAL_MESSAGES = 200;
/** Re-fetch interval of the open conversation (same as web's 8 s poll). */
const DM_POLL_MS = 8000;
/** An optimistic send matches its server copy by author + this timestamp window. */
const OPTIMISTIC_MATCH_MS = 10000;
/** A poll fetch running longer than this (the SDK's 30 s timeout) no longer blocks the next. */
const FETCH_STALE_MS = 30000;

/** Whether `fresh` already holds the server copy of optimistic send `m`. */
function hasServerCopy(fresh: ExtendedEnvelope[], m: ExtendedEnvelope): boolean {
  const t = new Date(m.timestamp).getTime();
  return fresh.some((f) => f.author === m.author && Math.abs(new Date(f.timestamp).getTime() - t) < OPTIMISTIC_MATCH_MS);
}
/**
 * The SDK's default page size for `getDmMessages` (no limit override is
 * passed below). Passed to `mergeMessages` as `requestedLimit` — see
 * `lib/messageCache.ts`'s doc comment for why the cache module needs to
 * know this, and why THIS constant (not the channel screen's 200) is the
 * binding one for `MAX_ROWS_PER_CONV`.
 */
const DM_REQUESTED_LIMIT = 50;

/**
 * The i18n key for an encryption failure on send / edit, or null (show the raw
 * message): no keys, devices without a post-quantum key, a node refusal or a
 * node the post-quantum gate can't use (0.62.0).
 */
function dmSendErrorKey(e: unknown): string | null {
  const msg = e instanceof Error ? e.message : '';
  const name = e instanceof Error ? e.name : '';
  if (msg.includes('RECIPIENT_NO_ENC_KEYS')) return 'e2e_recipient_no_keys';
  if (msg.includes('RECIPIENT_NEEDS_UPDATE')) return 'dm_recipient_needs_update';
  if (msg.includes('KEY_WRAP_PQ_REQUIRED')) return 'pq_wrap_refused';
  if (name === 'PqNodeMismatchError') return 'pq_node_mismatch';
  if (name === 'PqNodeNeedsUpdateError') return 'pq_node_needs_update';
  if (name === 'PqNodeUnavailableError') return 'pq_node_unavailable';
  return null;
}

function msgIdToHex(msgId: unknown): string {
  if (typeof msgId === 'string') return msgId;
  if (msgId instanceof Uint8Array) {
    return Array.from(msgId).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  if (Array.isArray(msgId)) {
    return (msgId as number[]).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return String(msgId);
}

/** Cache key for a decrypted DM — includes the edit timestamp so an edit re-decrypts. */
function dmCacheId(m: { msg_id: unknown; last_edited_at?: number }): string {
  return `${msgIdToHex(m.msg_id)}:${m.last_edited_at ?? ''}`;
}

function getDateLabel(timestamp: string | number, todayLabel: string, yesterdayLabel: string): string {
  const date = new Date(timestamp);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const msgDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = today.getTime() - msgDay.getTime();
  if (diff === 0) return todayLabel;
  if (diff === 86400000) return yesterdayLabel;
  return date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
}

type ExtendedEnvelope = Omit<Envelope, 'payload'> & {
  // See ChannelMessagesScreen's identical override: real envelopes carry
  // `payload` as bytes, but a locally-constructed optimistic DM stuffs the
  // plain content string in here directly.
  payload: Envelope['payload'] | string;
  deleted?: boolean;
  edited?: boolean;
  last_edited_at?: number;
  reactions?: Record<string, number>;
  _optimistic?: boolean;
  _decodedContent?: string;
  /** P5: optimistic encrypted-media descriptors for a locally-sent DM. */
  _decodedEncryptedMedia?: MediaDescriptor[];
};

type ListItem =
  | { type: 'date'; label: string; key: string }
  | { type: 'message'; envelope: ExtendedEnvelope; isGrouped: boolean; key: string };

export default function DmConversationScreen({ route, navigation }: Props) {
  const { address: peerAddress, displayName: seedDisplayName } = route.params;
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { client, signer, address: myAddress, onWsEvent, nodeUrl, walletAddress } = useConnection();
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ExtendedEnvelope[]>([]);
  // Local message-history cache (`lib/messageCache.ts`) — see
  // ChannelMessagesScreen's identical integration for the full reasoning.
  // Mobile port of web 0.80.0 / desktop 1.80.0.
  const [cachedMessages, setCachedMessages] = useState<ExtendedEnvelope[]>([]);
  const [editingMsg, setEditingMsg] = useState<{ msgId: string; content: string } | null>(null);
  const [info, setInfo] = useState<{ title?: string; message: string } | null>(null);
  const showInfo = useCallback((title: string, message: string) => setInfo({ title, message }), []);
  // P5: encrypted attachments pending send (descriptors hold per-file keys).
  const [pendingEncryptedMedia, setPendingEncryptedMedia] = useState<MediaDescriptor[]>([]);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<TextInputInstance>(null);

  // Async decryption cache: `${msgIdHex}:${last_edited_at}` → display outcome. Decoding
  // is async (key fetch/unwrap), so it can't happen inline in the render path.
  const [decoded, setDecoded] = useState<Map<string, DmDisplay>>(new Map());
  const decodedRef = useRef(decoded);
  useEffect(() => { decodedRef.current = decoded; }, [decoded]);
  // Bumped on foreground resume to retry any messages still 'waiting' for a key.
  const [decodeTick, setDecodeTick] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') setDecodeTick((x) => x + 1); });
    return () => sub.remove();
  }, []);

  // Tracks which (peerAddress, nodeUrl) pair is CURRENTLY open, and whether
  // it's been revoked since — see ChannelMessagesScreen's identical pair of
  // refs for the full reasoning.
  const currentConvRef = useRef<{ peerAddress: string; nodeUrl: string }>({ peerAddress: '', nodeUrl: '' });
  const revokedRef = useRef(false);
  /** Fingerprint of the last applied fetch (skips unchanged poll results). */
  const lastFetchRef = useRef('');
  /** When the running fetch started (0 = none) — a poll tick skips while one
   *  runs, else on a slow node every result is superseded before it lands. */
  const fetchStartedRef = useRef(0);

  // Tagged with `peerAddress` AND `nodeUrl` at fetch time — see
  // ChannelMessagesScreen's identical fetcher for why (`useApi` has no
  // built-in staleness guard against an out-of-order resolution, and
  // `nodeUrl` specifically guards against `nodeSession.ts`'s automatic
  // background node switch resolving a stale fetch after the switch).
  const { data, refetch } = useApi(
    async () => {
      if (!client || !signer) return { peerAddress, nodeUrl, messages: [], has_more: false };
      try {
        const resp = await client.getDmMessages(peerAddress);
        return { peerAddress, nodeUrl, ...resp, messages: normalizeEnvelopes(resp.messages) };
      } catch (e) {
        // 403/404 means access was actually revoked — clear the cache too,
        // same reasoning as ChannelMessagesScreen's identical branch.
        // Existing behavior otherwise unchanged: any failure (revoked or a
        // generic network blip) resolves to an empty page rather than
        // propagating to `useApi`'s `error` state. `clearCachedMessages`
        // runs unconditionally (keyed on this fetch's own captured peer/
        // node); `setCachedMessages([])` is guarded against a stale fetch
        // for a peer/node the screen has since switched away from.
        if (isAccessRevokedError(e)) {
          clearCachedMessages('dm', peerAddress, nodeUrl).catch(() => {});
          if (currentConvRef.current.peerAddress === peerAddress && currentConvRef.current.nodeUrl === nodeUrl) {
            revokedRef.current = true;
            setCachedMessages([]);
          }
        }
        if (isAccessRevokedError(e)) return { peerAddress, nodeUrl, messages: [], has_more: false };
        // Any other failure (offline, timeout): keep what is shown — a poll
        // must not blank the conversation and rewrite the cache every 8 s.
        return { peerAddress, nodeUrl, messages: [], has_more: false, failed: true };
      }
    },
    [peerAddress, client, signer, nodeUrl],
  );

  // Seed `messages` from the fetch AND reconcile the cache against it, once
  // a result tagged for the CURRENT peer AND node arrives. Never refreshed
  // via an `after` cursor — see `messageCache.ts`'s doc comment.
  useEffect(() => {
    if (data) fetchStartedRef.current = 0;
    if (data && 'failed' in data && data.failed) return;
    if (data && data.peerAddress === peerAddress && data.nodeUrl === nodeUrl && data.messages) {
      const fresh = data.messages as ExtendedEnvelope[];
      // An unchanged poll result must not re-render or rewrite the cache.
      const fingerprint = `${peerAddress}|${nodeUrl}|` + fresh
        .map((m) => `${msgIdToHex(m.msg_id)}:${m.last_edited_at ?? ''}:${m.deleted ? 1 : 0}:${JSON.stringify(m.reactions ?? null)}`)
        .join(',');
      if (fingerprint === lastFetchRef.current) return;
      lastFetchRef.current = fingerprint;
      // Keep optimistic sends the server page does not hold yet — the poll
      // below re-runs this, and a plain replace would drop them until the
      // next poll.
      setMessages((prev) => [...prev.filter((m) => m._optimistic && !hasServerCopy(fresh, m)), ...fresh]);
      setCachedMessages((prev) => mergeMessages(prev, fresh, DM_REQUESTED_LIMIT) as ExtendedEnvelope[]);
    }
  }, [data, peerAddress, nodeUrl]);

  // The screen instance is reused across peer switches (only the route
  // param changes), so clear per-conversation local state when the peer
  // changes — otherwise the previous peer's messages (including optimistic
  // sends) render under the newly-opened conversation's header until the
  // fetch above resolves. This `setMessages([])` was MISSING before this
  // change (found while integrating the cache — ChannelMessagesScreen
  // already had its own equivalent for the same reason); the new
  // `peerAddress` tag on the fetch above closes the underlying race, this
  // closes what was visible in the meantime.
  useEffect(() => {
    currentConvRef.current = { peerAddress, nodeUrl };
    revokedRef.current = false;
    lastFetchRef.current = '';
    setMessages([]);
    setCachedMessages([]);
    let cancelled = false;
    readCachedMessages('dm', peerAddress, nodeUrl).then((rows) => {
      if (!cancelled && !revokedRef.current) setCachedMessages(rows as ExtendedEnvelope[]);
    });
    return () => { cancelled = true; };
  }, [peerAddress, nodeUrl]);

  // Poll the open conversation while it is focused and the app is in the
  // foreground (mobile 0.63.0). Nodes before 0.157.1 never pushed a DM sent
  // through POST /api/v1/dm to WS clients on the same node, so a reply only
  // showed after reopening the screen; the poll also covers a dropped socket.
  const isFocused = useIsFocused();
  const refetchNow = useCallback(() => {
    fetchStartedRef.current = Date.now();
    refetch();
  }, [refetch]);
  useEffect(() => {
    if (!isFocused || !client || !signer) return;
    const timer = setInterval(() => {
      if (AppState.currentState !== 'active' || revokedRef.current) return;
      // One poll at a time; a fetch older than the SDK timeout counts as gone.
      if (fetchStartedRef.current && Date.now() - fetchStartedRef.current < FETCH_STALE_MS) return;
      refetchNow();
    }, DM_POLL_MS);
    return () => clearInterval(timer);
  }, [isFocused, client, signer, refetchNow]);

  // Mark DM read on enter
  useEffect(() => {
    if (client && signer) {
      client.markDmRead(peerAddress).catch(() => {});
    }
  }, [client, signer, peerAddress]);

  // Listen for real-time DMs from/to this peer (including edit/delete)
  useEffect(() => {
    const unsub = onWsEvent((event) => {
      if (event.type === 'dm' && event.envelope) {
        const env = normalizeEnvelope(event.envelope) as ExtendedEnvelope;

        // Only process messages from/to this peer. The node echoes my own DMs
        // (from any of my devices) to every socket of my wallet, so an own one
        // belongs here only when it was sent TO this peer — otherwise a DM to
        // someone else would show up in whichever conversation is open.
        if (env.author !== peerAddress && env.author !== myAddress) return;
        if (env.author === myAddress && decodePayload(env.payload)?.recipient !== peerAddress) return;

        const msgType = (env as any).msg_type;
        // An edit, delete or reaction changes an EXISTING message: pull the
        // server-projected conversation instead of patching it in place (as
        // web does). An edit's live payload is the encrypted edit envelope
        // (`content: ''` + `enc_content`), which rendered as an empty bubble.
        if (msgType === 'DirectMessageEdit' || msgType === 6
          || msgType === 'DirectMessageDelete' || msgType === 7
          || msgType === 'DirectMessageReaction' || msgType === 8) {
          refetchNow();
          return;
        }

        // New DM — deduplicate and add
        setMessages((prev) => {
          if (prev.some((m) => msgIdToHex(m.msg_id) === msgIdToHex(env.msg_id))) return prev;
          const filtered = prev.filter((m) => {
            if (!m._optimistic) return true;
            return !(m.author === env.author &&
              Math.abs(new Date(m.timestamp).getTime() - new Date(env.timestamp).getTime()) < 10000);
          });
          const next = [env, ...filtered];
          return next.length > MAX_LOCAL_MESSAGES ? next.slice(0, MAX_LOCAL_MESSAGES) : next;
        });

        // Mark read while viewing
        if (signer) {
          client?.markDmRead(peerAddress).catch(() => {});
        }
        // A peer device may have joined after my key was established — wrap my key to
        // any new device so they can decrypt without a reload (no-op if none missing).
        void coverPeerDevices(peerAddress).catch(() => {});
      }
    });
    return unsub;
  }, [onWsEvent, peerAddress, myAddress, client, signer, refetchNow]);

  // Union of the live layer (`messages` — fetched + optimistic + WS-applied)
  // and the cache layer (`cachedMessages`) — see ChannelMessagesScreen's
  // identical `allMsgs` memo for the full reasoning. `messages` wins on any
  // overlapping id.
  const allMsgs = useMemo(() => {
    const seenIds = new Set<string>();
    for (const m of messages) {
      const id = msgIdToHex(m.msg_id);
      if (id) seenIds.add(id);
    }
    const cachedOnly = cachedMessages.filter((m) => {
      const id = msgIdToHex(m.msg_id);
      return id ? !seenIds.has(id) : false;
    });
    return [...messages, ...cachedOnly];
  }, [messages, cachedMessages]);

  // Persist the merged view to disk, debounced — see ChannelMessagesScreen's
  // identical persist effect pair for the full reasoning (schedule-time
  // capture via React's own per-render effect closures; flush on unmount
  // AND on every peer/node change via the second effect's cleanup).
  // `ownerWallet` is captured from `walletAddress` (this screen's own
  // `useConnection()` value), not `getWalletScope()` — see
  // ChannelMessagesScreen's identical comment for why: `walletAddress` can
  // only change via a render commit, so it's guaranteed consistent with
  // whatever `allMsgs` this same render closure captured, unlike
  // `getWalletScope()`, a plain module variable `switchAccount`/
  // `removeAccount` flip synchronously AHEAD of the `setWalletAddress` call
  // that actually drives a re-render.
  const pendingCacheWriteRef = useRef<{ peerAddress: string; nodeUrl: string; ownerWallet: string | null; snapshot: ExtendedEnvelope[] } | null>(null);
  useEffect(() => {
    if (!peerAddress) { pendingCacheWriteRef.current = null; return; }
    // Mirrors ChannelMessagesScreen's identical guard: a 403 for the
    // CURRENT peer sets `revokedRef` and clears `cachedMessages` in the
    // same tick as (here) the seed effect independently zeroing `messages`
    // — but there's a brief intermediate commit where `cachedMessages` is
    // already `[]` while `messages` may still be pre-revocation, and this
    // effect (depending on `allMsgs`) re-runs on that commit too. Without
    // this, arming a write here would persist that stale snapshot, and the
    // flush-on-unmount/peer-change effect reads whatever this ref holds
    // unconditionally — so skip arming entirely while revoked.
    if (revokedRef.current) { pendingCacheWriteRef.current = null; return; }
    const ownerWallet = walletAddress;
    pendingCacheWriteRef.current = { peerAddress, nodeUrl, ownerWallet, snapshot: allMsgs };
    const timer = setTimeout(() => {
      writeCachedMessages('dm', peerAddress, allMsgs, nodeUrl, ownerWallet).catch(() => {});
      pendingCacheWriteRef.current = null;
    }, 1000);
    return () => clearTimeout(timer);
  }, [allMsgs, peerAddress, nodeUrl, walletAddress]);
  useEffect(() => {
    return () => {
      const pending = pendingCacheWriteRef.current;
      if (pending && pending.peerAddress === peerAddress && pending.nodeUrl === nodeUrl) {
        writeCachedMessages('dm', pending.peerAddress, pending.snapshot, pending.nodeUrl, pending.ownerWallet).catch(() => {});
        pendingCacheWriteRef.current = null;
      }
    };
  }, [peerAddress, nodeUrl]);

  // Decrypt messages asynchronously into `decoded`. Re-runs when messages change or on
  // foreground resume (retries 'waiting' entries once a key/vault restore lands). Skips
  // already-resolved messages so a new incoming message doesn't re-AEAD the whole list.
  useEffect(() => {
    let cancelled = false;
    // Apply ONE message's result immediately, independent of every other
    // message's decrypt — see ChannelMessagesScreen's identical fix for why:
    // the previous version awaited each message's decrypt one at a time and
    // committed every result in a single `setDecoded` call only after the
    // WHOLE batch finished, so every bubble (including cache hits — the
    // cache holds ciphertext only, so a cache-seeded conversation still
    // needs this same pass) stayed blank for the sum of every message's
    // decrypt latency, not the slowest one.
    const applyResult = (id: string, d: DmDisplay) => {
      setDecoded((prev) => {
        const ex = prev.get(id);
        if (ex && ex.kind !== 'waiting' && d.kind === 'waiting') return prev; // never downgrade
        const next = new Map(prev);
        next.set(id, d);
        return next;
      });
    };
    for (const m of allMsgs) {
      const id = dmCacheId(m);
      if (m._optimistic) {
        const optText = typeof m.payload === 'string' ? m.payload : '';
        applyResult(id, m._decodedEncryptedMedia
          ? { kind: 'text', text: optText, media: m._decodedEncryptedMedia }
          : { kind: 'plain', text: optText });
        continue;
      }
      const ex = decodedRef.current.get(id);
      if (ex && ex.kind !== 'waiting') continue; // already resolved
      // Fired concurrently, not awaited in sequence — see
      // ChannelMessagesScreen's identical comment for the full reasoning.
      // `dmCrypto.ts`'s `fetchConvKey` has its own in-flight de-dup keyed
      // by (conversation, epoch, author), for the same reason
      // `fetchChannelKey` does — `establishing` only covers the send path.
      decryptDmMessage(m.payload as never, m.author).then((d) => {
        if (!cancelled) applyResult(id, d);
      }).catch(() => {
        if (!cancelled) applyResult(id, { kind: 'error' });
      });
    }
    return () => { cancelled = true; };
  }, [allMsgs, decodeTick]);

  // Build list items with date separators and author grouping.
  // O(n) optimistic dedup via Set.
  const listItems = useMemo((): ListItem[] => {
    const realMsgKeys = new Set<string>();
    for (const m of allMsgs) {
      if (!m._optimistic) {
        const bucket = Math.floor(new Date(m.timestamp).getTime() / 10000);
        realMsgKeys.add(`${m.author}|${bucket}`);
      }
    }

    const filtered = allMsgs.filter((m) => {
      if (!m._optimistic) return true;
      const bucket = Math.floor(new Date(m.timestamp).getTime() / 10000);
      return !realMsgKeys.has(`${m.author}|${bucket}`);
    });

    const sorted = filtered.sort((a, b) =>
      new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    const items: ListItem[] = [];
    let lastDate = '';
    let lastAuthor = '';
    let lastTimestamp = 0;

    for (const msg of sorted) {
      const dateLabel = getDateLabel(msg.timestamp, t('chat_today'), t('chat_yesterday'));
      if (dateLabel !== lastDate) {
        items.push({ type: 'date', label: dateLabel, key: `date-${dateLabel}` });
        lastDate = dateLabel;
        lastAuthor = '';
        lastTimestamp = 0;
      }

      const msgTime = new Date(msg.timestamp).getTime();
      const isGrouped = msg.author === lastAuthor && (msgTime - lastTimestamp) < GROUP_WINDOW_MS;

      items.push({
        type: 'message',
        envelope: msg,
        isGrouped,
        key: msgIdToHex(msg.msg_id) || `dm-${msg.timestamp}`,
      });

      lastAuthor = msg.author;
      lastTimestamp = msgTime;
    }

    return items.reverse();
  }, [allMsgs, t]);

  // ── Message Actions ──

  const sendMessage = useCallback(async () => {
    const text = input.trim();
    if ((!text && pendingEncryptedMedia.length === 0) || !client || !signer || !myAddress) return;

    // DMs are end-to-end encrypted; only built-in wallets can sign the key envelopes.
    if (!e2eAvailable()) {
      showInfo(t('chat_send'), t('e2e_builtin_only'));
      return;
    }

    // Edit mode — send an encrypted DirectMessageEdit envelope.
    if (editingMsg) {
      try {
        const env = await buildEncryptedDmEditEnvelope(peerAddress, editingMsg.msgId, text);
        await client.sendDm(peerAddress, env);
        // The local patch holds PLAINTEXT, so seed its display directly — the
        // decrypt pass would read the string as ciphertext ("can't decrypt").
        const editedAt = Date.now();
        setDecoded((prev) => new Map(prev).set(dmCacheId({ msg_id: editingMsg.msgId, last_edited_at: editedAt }), { kind: 'plain', text }));
        setMessages((prev) => prev.map((m) =>
          msgIdToHex(m.msg_id) === editingMsg.msgId
            ? { ...m, payload: text, edited: true, last_edited_at: editedAt }
            : m,
        ));
        // Local state now differs from the last fetch: let the next one
        // re-apply even if the server page is unchanged (its live echo may
        // already have been fetched before this patch landed).
        lastFetchRef.current = '';
        setEditingMsg((cur) => (cur?.msgId === editingMsg.msgId ? null : cur));
        setInput((cur) => (cur.trim() === text ? '' : cur));
      } catch (e) {
        const msg = e instanceof Error ? e.message : '';
        debugLog('warn', `DM edit failed: ${msg}`);
        const key = dmSendErrorKey(e);
        showInfo(t('chat_edit'), key ? t(key) : msg.slice(0, 150));
      }
      return;
    }

    try {
      const sentMedia = [...pendingEncryptedMedia];
      const env = await buildEncryptedDm(peerAddress, text, undefined, sentMedia.length > 0 ? sentMedia : undefined);
      await client.sendDm(peerAddress, env);
      debugLog('info', `Encrypted DM sent to ${peerAddress.slice(0, 12)}`);

      const localMsg: ExtendedEnvelope = {
        version: 1,
        msg_type: 5,
        msg_id: `dm-${Date.now()}`,
        author: myAddress,
        timestamp: Date.now(),
        lamport_ts: 0,
        payload: text,
        signature: [],
        relay_path: [],
        _optimistic: true,
        _decodedEncryptedMedia: sentMedia.length > 0 ? sentMedia : undefined,
      };
      setMessages((prev) => {
        const next = [localMsg, ...prev];
        return next.length > MAX_LOCAL_MESSAGES ? next.slice(0, MAX_LOCAL_MESSAGES) : next;
      });
      setInput((cur) => (cur.trim() === text ? '' : cur));
      setPendingEncryptedMedia((cur) => cur.filter((m) => !sentMedia.includes(m)));
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      debugLog('warn', `DM send failed: ${msg}`);
      const key = dmSendErrorKey(e);
      showInfo(t('chat_send'), key ? t(key) : msg.slice(0, 150));
    }
  }, [input, client, signer, myAddress, peerAddress, editingMsg, t, pendingEncryptedMedia]);

  // One at a time: a send can wait for a new key, and a second tap would repeat it.
  const sendingRef = useRef(false);
  const [sending, setSending] = useState(false);
  const handleSend = useCallback(async () => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    try {
      await sendMessage();
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }, [sendMessage]);

  const handlePickMedia = useCallback(async () => {
    if (!client || !signer || uploading) return;
    // DMs are always encrypted → encrypt BEFORE upload (P5).
    if (!e2eAvailable()) {
      showInfo(t('chat_send'), t('e2e_builtin_only'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      allowsMultipleSelection: false,
      quality: 0.8,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setUploading(true);
    try {
      const descriptor = await encryptAndUploadFile({
        uri: asset.uri,
        sizeHint: asset.fileSize,
        mime: asset.mimeType ?? 'application/octet-stream',
        name: asset.fileName ?? `file-${Date.now()}`,
      });
      setPendingEncryptedMedia((prev) => [...prev, descriptor]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      debugLog('warn', `DM media upload failed: ${msg}`);
      showInfo(t('error_generic'), uploadErrorText(e, t));
    } finally {
      setUploading(false);
    }
  }, [client, signer, uploading, t]);

  const handleEdit = useCallback((msg: ExtendedEnvelope) => {
    // Ownership guard
    if (msg.author !== myAddress) return;
    const d = decodedRef.current.get(dmCacheId(msg));
    const content = d && (d.kind === 'text' || d.kind === 'plain') ? d.text : '';
    setEditingMsg({ msgId: msgIdToHex(msg.msg_id), content });
    setInput(content);
    inputRef.current?.focus();
  }, [myAddress]);

  const handleDelete = useCallback(async (msg: ExtendedEnvelope) => {
    // Ownership guard
    if (!client || msg.author !== myAddress) return;
    try {
      await client.deleteDm(peerAddress, msgIdToHex(msg.msg_id));
      setMessages((prev) => prev.map((m) =>
        msgIdToHex(m.msg_id) === msgIdToHex(msg.msg_id)
          ? { ...m, deleted: true }
          : m,
      ));
      lastFetchRef.current = ''; // local patch: the next fetch re-applies the server copy
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : '';
      debugLog('warn', `DM delete failed: ${errMsg}`);
      const key = chatErrorKey(errMsg);
      showInfo(t('chat_delete'), key ? t(key) : errMsg.slice(0, 150));
    }
  }, [client, peerAddress, myAddress, t]);

  const handleReact = useCallback(async (msg: ExtendedEnvelope, emoji: string) => {
    if (!client) return;
    // Validate emoji against allowlist
    if (!CHAT_REACTIONS.includes(emoji)) return;
    try {
      await client.reactToDm(peerAddress, msgIdToHex(msg.msg_id), emoji);
      setMessages((prev) => prev.map((m) => {
        if (msgIdToHex(m.msg_id) !== msgIdToHex(msg.msg_id)) return m;
        const reactions = { ...(m.reactions || {}) };
        reactions[emoji] = (reactions[emoji] || 0) + 1;
        return { ...m, reactions };
      }));
      // A guessed +1 (a repeated emoji toggles off on the node): the next
      // fetch must replace it even when the server page is unchanged.
      lastFetchRef.current = '';
    } catch (e) {
      debugLog('warn', `DM react failed: ${e instanceof Error ? e.message : ''}`);
    }
  }, [client, peerAddress]);

  const cancelEdit = useCallback(() => {
    setEditingMsg(null);
    setInput('');
  }, []);

  // ── Render ──

  // Only `seedDisplayName` (a route param, present when navigated to from a
  // screen that already resolved it) was ever used here — most entry points
  // (the DM list before this fix, notifications, deep links/push) don't pass
  // it, so the header and every peer message bubble fell back to the raw
  // address. `useUserDisplay` resolves it directly instead, the same way
  // the working channel-message path does; the route param is kept only as
  // an instant-render seed before the hook's own fetch/cache resolves.
  const { displayName: resolvedDisplayName } = useUserDisplay(peerAddress);
  const peerLabel = useMemo(
    () => resolvedDisplayName || seedDisplayName || peerAddress.slice(0, 16) + '...',
    [resolvedDisplayName, seedDisplayName, peerAddress],
  );

  const handleAuthorPress = useCallback((addr: string) => {
    navigation.navigate('UserProfile', { address: addr });
  }, [navigation]);

  const renderItem = useCallback(({ item }: { item: ListItem }) => {
    if (item.type === 'date') {
      return (
        <View style={styles.dateSeparator}>
          <View style={[styles.dateLine, { backgroundColor: colors.border }]} />
          <Text style={[styles.dateLabel, { color: colors.textSecondary, backgroundColor: colors.bgPrimary }]}>
            {item.label}
          </Text>
          <View style={[styles.dateLine, { backgroundColor: colors.border }]} />
        </View>
      );
    }

    const { envelope, isGrouped } = item;
    const isOwn = envelope.author === myAddress;
    const disp = decoded.get(dmCacheId(envelope));
    const content = !disp ? ''
      : disp.kind === 'waiting' ? t('e2e_waiting')
        : disp.kind === 'error' ? t('e2e_cant_decrypt')
          : disp.text;
    const encryptedMedia = disp && disp.kind === 'text' ? disp.media : undefined;
    const authorLabel = isOwn ? t('chat_you') : peerLabel;
    const nodeUrl = (client as any)?.nodeUrl || '';

    return (
      <MessageBubble
        message={envelope}
        content={content}
        isOwn={isOwn}
        authorLabel={authorLabel}
        encryptedMedia={encryptedMedia}
        mediaBaseUrl={nodeUrl ? `${nodeUrl}/api/v1/media/` : undefined}
        isGrouped={isGrouped}
        onEdit={handleEdit}
        onDelete={handleDelete}
        onReact={handleReact}
        onAuthorPress={handleAuthorPress}
      />
    );
  }, [myAddress, colors, peerLabel, decoded, client, handleEdit, handleDelete, handleReact, handleAuthorPress, t]);

  const keyExtractor = useCallback((item: ListItem) => item.key, []);

  // Devices the last wrap pass skipped: no usable post-quantum key while the
  // gate is on (0.62.0). They can't read new messages until they update.
  const [needsUpdate, setNeedsUpdate] = useState(() => dmDevicesNeedingUpdate(peerAddress));
  useEffect(() => {
    setNeedsUpdate(dmDevicesNeedingUpdate(peerAddress));
    return onDmDevicesNeedingUpdate(() => setNeedsUpdate(dmDevicesNeedingUpdate(peerAddress)));
  }, [peerAddress]);

  return (
    <KeyboardAwareView
      style={[styles.container, { backgroundColor: colors.bgPrimary }]}
    >
      {/* Peer header */}
      <View style={[styles.header, { backgroundColor: colors.bgSecondary, borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={{ marginRight: spacing.sm }}
        >
          <Text style={{ color: colors.textPrimary, fontSize: fontSize.lg }}>←</Text>
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>{peerLabel}</Text>
      </View>
      {(needsUpdate.theirs > 0 || needsUpdate.mine > 0) && (
        <View style={[styles.pqNotice, { backgroundColor: colors.bgSecondary, borderBottomColor: colors.border }]}>
          {needsUpdate.theirs > 0 && (
            <Text style={{ color: colors.warning, fontSize: fontSize.xs }}>
              {t('dm_peer_devices_need_update', { count: needsUpdate.theirs })}
            </Text>
          )}
          {needsUpdate.mine > 0 && (
            <Text style={{ color: colors.warning, fontSize: fontSize.xs }}>
              {t('dm_own_devices_need_update', { count: needsUpdate.mine })}
            </Text>
          )}
        </View>
      )}

      <FlatList
        data={listItems}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        inverted
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={{ color: colors.textSecondary }}>{t('chat_start_conversation')}</Text>
          </View>
        }
      />

      <View style={{ backgroundColor: colors.bgSecondary, borderTopWidth: 1, borderTopColor: colors.border }}>
        {/* Edit context bar */}
        {editingMsg && (
          <View style={[styles.contextBar, { borderBottomColor: colors.border }]}>
            <View style={[styles.contextIndicator, { backgroundColor: colors.warning }]} />
            <View style={styles.contextContent}>
              <Text style={[styles.contextLabel, { color: colors.warning }]}>
                {t('chat_editing')}
              </Text>
              <Text style={[styles.contextPreview, { color: colors.textSecondary }]} numberOfLines={1}>
                {editingMsg.content}
              </Text>
            </View>
            <TouchableOpacity onPress={cancelEdit} style={styles.contextClose}>
              <Text style={{ color: colors.textSecondary, fontSize: 18 }}>✕</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Encrypted attachment preview (P5) */}
        {pendingEncryptedMedia.length > 0 && (
          <View style={[styles.attachPreview, { borderBottomColor: colors.border }]}>
            {pendingEncryptedMedia.map((m, i) => (
              <View key={i} style={[styles.attachChip, { backgroundColor: colors.bgTertiary }]}>
                <Text style={{ color: colors.textPrimary, fontSize: fontSize.xs }} numberOfLines={1}>
                  🔒 {m.name || m.cid.slice(0, 12)}
                </Text>
                <TouchableOpacity onPress={() => setPendingEncryptedMedia((p) => p.filter((_, j) => j !== i))}>
                  <Text style={{ color: colors.error, fontSize: fontSize.sm }}>✕</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        {/* Input bar */}
        <View style={styles.inputBar}>
          {!editingMsg && (
            <TouchableOpacity
              style={[styles.attachBtn, { backgroundColor: colors.bgTertiary }]}
              onPress={handlePickMedia}
              disabled={uploading}
            >
              <Text style={{ color: uploading ? colors.textSecondary : colors.textPrimary, fontSize: fontSize.lg }}>
                {uploading ? '…' : '📎'}
              </Text>
            </TouchableOpacity>
          )}
          <TextInput
            ref={inputRef}
            style={[styles.input, { color: colors.textPrimary, backgroundColor: colors.bgTertiary }]}
            placeholder={t('chat_placeholder')}
            placeholderTextColor={colors.textSecondary}
            value={input}
            onChangeText={setInput}
            maxLength={4000}
            multiline
          />
          <TouchableOpacity
            style={[styles.sendBtn, { backgroundColor: !sending && (input.trim() || pendingEncryptedMedia.length > 0) ? colors.accentPrimary : colors.textSecondary }]}
            onPress={handleSend}
            disabled={sending || (!input.trim() && pendingEncryptedMedia.length === 0)}
          >
            <Text style={{ color: colors.textInverse, fontWeight: '600' }}>
              {editingMsg ? t('save') : t('chat_send')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
      <InfoModal visible={!!info} title={info?.title} message={info?.message || ''} onClose={() => setInfo(null)} />
    </KeyboardAwareView>
  );
}

const styles = StyleSheet.create({
  pqNotice: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderBottomWidth: 1, gap: 2 },
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: { fontSize: fontSize.lg, fontWeight: '700' },
  list: { paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: 60 },
  dateSeparator: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
  },
  dateLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  dateLabel: {
    fontSize: fontSize.xs,
    fontWeight: '600',
    paddingHorizontal: spacing.sm,
  },
  contextBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  contextIndicator: {
    width: 3,
    height: '100%',
    borderRadius: 2,
    marginRight: spacing.sm,
    minHeight: 32,
  },
  contextContent: { flex: 1 },
  contextLabel: { fontSize: fontSize.xs, fontWeight: '600' },
  contextPreview: { fontSize: fontSize.xs },
  contextClose: { padding: spacing.sm },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: spacing.sm,
  },
  input: {
    flex: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: fontSize.md,
    maxHeight: 100,
  },
  sendBtn: {
    marginLeft: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    justifyContent: 'center',
  },
  attachBtn: {
    marginRight: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  attachPreview: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  attachChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    maxWidth: 180,
  },
});
