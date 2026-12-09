/**
 * Ogmara Mobile — main app entry point.
 *
 * Initializes polyfills, i18n, theme, navigation, app lock, and push.
 * Reads the default start screen setting before rendering.
 */

// Polyfills must be imported FIRST (before any SDK usage)
import 'react-native-get-random-values';
import 'fast-text-encoding';
import './src/lib/base64-polyfill'; // global atob/btoa for Hermes (SC discovery, DM decode)

// Ed25519 SHA-512 polyfill — must be called before any signing operations
import { patchEd25519 } from './src/lib/ed25519-polyfill';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, type AppStateStatus } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';
import { NavigationContainer, getActionFromState, type NavigationContainerRef } from '@react-navigation/native';
import * as Notifications from 'expo-notifications';
import { ThemeProvider, useTheme } from './src/theme';
import { ConnectionProvider, useConnection } from './src/context/ConnectionContext';
import { removeJoinedChannel } from './src/lib/joinedChannels';
import { clearCachedMessages } from './src/lib/messageCache';
import { downloadSyncedObjects } from './src/lib/settingsSync';
import { getStartScreen, type StartScreen } from './src/lib/settings';
import { isLockEnabled, getLockTimeout } from './src/lib/appLock';
import { initDebugMode, installGlobalErrorHandler, debugLog } from './src/lib/debug';
import { vaultMigrationsReady, verifyVaultIntegrity } from './src/lib/vaultMigration';
import { setupNotificationChannel, parseNotificationData } from './src/lib/push';
import { getLinkingConfig, linkingConfig, noteInboundUrl, stateForInboundUrl, takeRecentInboundUrl } from './src/lib/deepLinks';
import TabNavigator from './src/navigation/TabNavigator';
import LockScreen from './src/screens/LockScreen';
import { takePendingRoute } from './src/lib/pendingRoute';

// Initialize i18n (side-effect import)
import './src/i18n/init';
import AlertHost from './src/components/AlertHost';

/** The cold-start link re-dispatch (see AppContent) runs at most once per process. */
let coldStartRedispatchUsed = false;

/** Inner app — needs ThemeProvider to be a parent. */
function AppContent() {
  const { isDark, colors } = useTheme();
  const [startScreen, setStartScreen] = useState<StartScreen | null>(null);
  const [locked, setLocked] = useState<boolean | null>(null); // null = loading
  const lockedRef = useRef<boolean | null>(null);
  const lastBackgroundRef = useRef<number>(0);
  const navigationRef = useRef<NavigationContainerRef<{}>>(null);
  // Inbound link to open after unlock (see the linking block below).
  const pendingLinkRef = useRef<string | null>(null);

  // Load initial state
  useEffect(() => {
    async function init() {
      // Patch ed25519 to use pure JS SHA-512 (MUST run before any wallet ops)
      patchEd25519();

      // Initialize debug mode and global error handler
      await initDebugMode().catch(() => {});
      installGlobalErrorHandler();
      debugLog('info', `App starting v${Constants.expoConfig?.version ?? '?'}`);

      // Run vault migrations FIRST (safe on every launch)
      await vaultMigrationsReady().catch((e) => {
        debugLog('error', 'Vault migration failed', e);
      });

      // Verify vault integrity (log warning if corrupt, don't crash)
      const integrity = await verifyVaultIntegrity().catch(() => null);
      if (integrity && !integrity.healthy && integrity.hasWallet) {
        console.warn('Vault integrity check failed — wallet data may be corrupt');
      }

      const [screen, lockEnabled] = await Promise.all([
        getStartScreen().catch(() => 'news' as StartScreen),
        isLockEnabled().catch(() => false),
      ]);
      setStartScreen(screen);
      setLocked(lockEnabled);

      // Set up Android notification channels
      setupNotificationChannel();
    }
    init();
  }, []);

  // Auto-lock on app background per spec 05-clients.md 5.6.3
  useEffect(() => {
    const handleAppState = async (nextState: AppStateStatus) => {
      if (nextState === 'background') {
        lastBackgroundRef.current = Date.now();
      } else if (nextState === 'active' && lastBackgroundRef.current > 0) {
        const elapsed = (Date.now() - lastBackgroundRef.current) / 1000;
        const timeout = await getLockTimeout().catch(() => 300);
        const lockEnabled = await isLockEnabled().catch(() => false);
        if (lockEnabled && elapsed >= timeout) {
          // A link that brought the app to the foreground was just handled by
          // the navigator, which now unmounts behind the lock screen: replay it
          // after unlock instead of losing it.
          const recent = takeRecentInboundUrl(2000);
          if (recent) pendingLinkRef.current = recent;
          setLocked(true);
        }
      }
    };
    const sub = AppState.addEventListener('change', handleAppState);
    return () => sub.remove();
  }, []);

  // Keep lockedRef in sync with state for use in listeners
  useEffect(() => {
    lockedRef.current = locked;
  }, [locked]);

  // Handle notification taps — navigate to the relevant screen
  // Stores pending navigation if app is locked, executes after unlock
  const pendingNavRef = useRef<{ screen: string; params: Record<string, unknown> } | null>(null);

  // Inbound OS links (spec 06 §6.5). The NavigationContainer's own linking
  // handles a link while it is mounted; two cases it cannot see are covered
  // here: a link that arrives while the app is LOCKED (the container is
  // unmounted behind the lock screen) is held and dispatched after unlock, and
  // a cold-start link the tab tree lost when it remounted for the restored
  // account (see the wallet effect below). Both go through
  // `stateForInboundUrl` → `resolveInboundPath` → `parsePermalink`.
  const linkingOptions = useMemo(() => getLinkingConfig(), []);
  const dispatchInboundUrl = (url: string) => {
    const state = stateForInboundUrl(url);
    if (!state || !navigationRef.current) return;
    const action = getActionFromState(state, linkingConfig as never);
    if (action) navigationRef.current.dispatch(action);
  };
  useEffect(() => {
    const sub = Linking.addEventListener('url', ({ url }) => {
      noteInboundUrl(url);
      if (lockedRef.current) pendingLinkRef.current = url;
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data;
      if (!data) return;
      const route = parseNotificationData(data as Record<string, unknown>);
      if (!route) return;

      if (lockedRef.current) {
        pendingNavRef.current = route;
      } else if (navigationRef.current) {
        // @ts-expect-error — dynamic navigation
        navigationRef.current.navigate(route.screen, route.params);
      }
    });
    return () => sub.remove();
  }, [locked]);

  // App-wide channel removal (deletion + kick/ban): unlike ChannelMessagesScreen's
  // own WS listener (which only reacts while that exact channel is the open
  // screen), this fires regardless of what the user is currently viewing —
  // mirrors web/desktop's always-mounted Sidebar handling, made possible here by
  // the same navigationRef already used for notification-tap navigation above.
  const { onWsEvent, walletAddress, status, nodeUrl } = useConnection();

  // Cold start: the saved account usually finishes restoring AFTER the
  // NavigationContainer applied the launch link, and the tab tree below is
  // keyed on the wallet — the remount drops the screen the link opened. Re-
  // dispatch a link that arrived moments ago, but only on that first
  // no-account → account restore (never across a switch between two accounts:
  // a link opened as one account is not replayed as another).
  const prevWalletRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const prev = prevWalletRef.current;
    prevWalletRef.current = walletAddress;
    if (prev !== null || !walletAddress) return;
    // Once per process: only the very first account restore after launch may
    // replay a link — never a later sign-in after a disconnect, which could be
    // another account.
    if (coldStartRedispatchUsed) return;
    coldStartRedispatchUsed = true;
    const url = takeRecentInboundUrl(15_000);
    if (!url) return;
    const timer = setTimeout(() => { if (!lockedRef.current) dispatchInboundUrl(url); }, 150);
    return () => clearTimeout(timer);
  }, [walletAddress]);

  // A flow that switched accounts on purpose (Add account) asked to land on a
  // given screen: open it once the remounted tree is up (lib/pendingRoute.ts).
  useEffect(() => {
    if (!walletAddress) return;
    const route = takePendingRoute();
    if (!route) return;
    const timer = setTimeout(() => {
      if (lockedRef.current || !navigationRef.current) return;
      // @ts-expect-error — dynamic navigation
      navigationRef.current.navigate(route.screen, route.params);
    }, 150);
    return () => clearTimeout(timer);
  }, [walletAddress]);

  // Pull the user's synced objects (channel org, hidden DMs, followed topics)
  // once the node connection is up, so a fresh device shows them without a
  // manual restore. Mirrors web/desktop's on-login `pullSyncedObjects()`.
  useEffect(() => {
    if (status !== 'connected' || !walletAddress) return;
    void downloadSyncedObjects();
  }, [status, walletAddress]);

  // `settings_changed` WS nudge: another device edited the synced settings blob.
  // Re-pull the object-valued settings (debounced) so this device converges.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = onWsEvent((event) => {
      if (event.type !== 'settings_changed') return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void downloadSyncedObjects();
      }, 1000);
    });
    return () => {
      if (timer) clearTimeout(timer);
      unsub();
    };
  }, [onWsEvent]);

  useEffect(() => {
    const unsub = onWsEvent((event) => {
      let channelId: number | null = null;
      if (event.type === 'channel_deleted') {
        channelId = (event as { channel_id: number }).channel_id;
      } else if (event.type === 'channel_members_changed') {
        const ev = event as { channel_id: number; action: string; member: string };
        const isMe = !!walletAddress && !!ev.member && ev.member.toLowerCase() === walletAddress.toLowerCase();
        if (isMe && (ev.action === 'kick' || ev.action === 'ban')) {
          channelId = ev.channel_id;
        }
      }
      if (channelId == null) return;
      void removeJoinedChannel(channelId);
      // Bounce back to the channel list only if the removed channel is the one
      // currently open — leave the user wherever else they are undisturbed.
      const current = navigationRef.current?.getCurrentRoute() as
        | { name: string; params?: { channelId?: number } }
        | undefined;
      if (current?.name === 'ChannelMessages' && current.params?.channelId === channelId) {
        // @ts-expect-error — dynamic navigation
        navigationRef.current?.navigate('ChannelList');
      }
      // This is the REAL-TIME revocation signal for a kick/ban/delete — the
      // fetch-level `isAccessRevokedError` handling in ChannelMessagesScreen
      // only fires on a SUBSEQUENT fetch, and a user who's just been kicked
      // or whose channel was deleted typically never reopens it to trigger
      // one. Without this, the cache keeps the revoked channel's content
      // paintable (for up to its 7-day TTL) with nothing left to clear it.
      // Deferred one tick for the same reason ChannelAdminScreen's leave/
      // delete handlers are: if this channel is the one just navigated away
      // from above, that screen's own unmount flush must land first.
      setTimeout(() => { clearCachedMessages('ch', channelId as number, nodeUrl).catch(() => {}); }, 0);
    });
    return unsub;
  }, [onWsEvent, walletAddress, nodeUrl]);

  // useMemo MUST be before any conditional returns (React rules of hooks)
  const navTheme = useMemo(
    () => ({
      dark: isDark,
      colors: {
        primary: colors.accentPrimary,
        background: colors.bgPrimary,
        card: colors.bgSecondary,
        text: colors.textPrimary,
        border: colors.border,
        notification: colors.error,
      },
      fonts: {
        regular: { fontFamily: 'System', fontWeight: '400' as const },
        medium: { fontFamily: 'System', fontWeight: '500' as const },
        bold: { fontFamily: 'System', fontWeight: '700' as const },
        heavy: { fontFamily: 'System', fontWeight: '900' as const },
      },
    }),
    [isDark, colors],
  );

  // Still loading initial state
  if (startScreen === null || locked === null) return null;

  // Show lock screen if app is locked
  if (locked) {
    return (
      <LockScreen
        onUnlock={() => {
          setLocked(false);
          // Captured and cleared NOW: the navigation container is unmounted
          // while locked (navigationRef is null), so it is only used once it
          // has remounted, in the timeout.
          const link = pendingLinkRef.current;
          pendingLinkRef.current = null;
          const pendingRoute = pendingNavRef.current;
          pendingNavRef.current = null;
          if (link || pendingRoute) {
            setTimeout(() => {
              if (!navigationRef.current) return;
              if (link) dispatchInboundUrl(link);
              // @ts-expect-error — dynamic navigation
              else if (pendingRoute) navigationRef.current.navigate(pendingRoute.screen, pendingRoute.params);
            }, 100);
          }
        }}
      />
    );
  }

  return (
    <NavigationContainer ref={navigationRef} theme={navTheme} linking={linkingOptions}>
      {/* Keyed on the active account so a switch remounts the whole tree.
          Most screens fetch on mount without `walletAddress` in their deps, so
          without this they would keep showing the previous account's channels,
          feed and profile until manually refreshed. Remounting also resets
          navigation position, which is the right behaviour on a switch. */}
      <TabNavigator key={walletAddress ?? 'no-account'} startScreen={startScreen} />
      <StatusBar style={isDark ? 'light' : 'dark'} />
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider>
        <ConnectionProvider>
          <AppContent />
          {/* Themed replacement for the native Alert.alert dialog. Mounted once,
              inside ThemeProvider so it picks up the active colour scheme. */}
          <AlertHost />
        </ConnectionProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
