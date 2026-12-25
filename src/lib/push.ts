/**
 * Push notifications — FCM (Android) and APNs (iOS) registration.
 *
 * Handles permission request, device token retrieval, and registration
 * with the Ogmara push gateway. Manages notification tap navigation.
 * Per spec 05-clients.md section 6.
 */

import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import type { WalletSigner } from '@ogmara/sdk';
import { channelInvitePushRoute } from './privateInvite';
import { chatPushTarget } from './deepLinkPaths';

/** Push gateway URL (configurable per environment). */
const DEFAULT_GATEWAY_URL = 'http://localhost:41722';

// Configure notification behavior when app is in foreground
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    priority: Notifications.AndroidNotificationPriority.HIGH,
  }),
});

/** Request push notification permissions and get the device token. */
export async function getDevicePushToken(): Promise<string | null> {
  if (!Device.isDevice) {
    // Push notifications only work on physical devices
    return null;
  }

  // Request permission
  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== 'granted') {
    return null;
  }

  // Get the Expo push token (works for both FCM and APNs)
  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  const tokenData = await Notifications.getExpoPushTokenAsync({
    projectId,
  });

  return tokenData.data;
}

/** Get the native FCM/APNs device token (for direct push gateway registration). */
export async function getNativeDeviceToken(): Promise<{ token: string; platform: 'fcm' | 'apns' } | null> {
  if (!Device.isDevice) return null;

  try {
    const tokenData = await Notifications.getDevicePushTokenAsync();
    const platform = Platform.OS === 'ios' ? 'apns' : 'fcm';
    return { token: tokenData.data as string, platform };
  } catch {
    return null;
  }
}

/**
 * Register the device with the Ogmara push gateway.
 *
 * Sends the native device token + Klever address to the gateway,
 * which will forward push notifications when mentions are detected.
 */
export async function registerWithGateway(
  gatewayUrl: string,
  signer: WalletSigner,
  channels: number[] = [],
): Promise<boolean> {
  const tokenInfo = await getNativeDeviceToken();
  if (!tokenInfo) return false;

  try {
    // Host-bound registration claim (audit 2026-06-07): the signature is bound
    // to the gateway URL + a single-use nonce + the exact token. The signing
    // address (== body address) must equal the registered address.
    const { headers, address } = await signer.signPushClaim(
      'register',
      gatewayUrl,
      tokenInfo.token,
    );
    const resp = await fetch(`${gatewayUrl}/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify({
        address,
        token: tokenInfo.token,
        platform: tokenInfo.platform,
        channels,
      }),
    });

    return resp.ok;
  } catch {
    return false;
  }
}

/** Unregister the device from the push gateway. */
export async function unregisterFromGateway(
  gatewayUrl: string,
  signer: WalletSigner,
  token: string,
): Promise<boolean> {
  try {
    const { headers, address } = await signer.signPushClaim('unregister', gatewayUrl, token);
    const resp = await fetch(`${gatewayUrl}/unregister`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ address, token }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

/**
 * Parse a push notification's data payload for navigation.
 *
 * Returns a route + params based on the notification type (mention, dm, or
 * channel_invite).
 * Per spec 05-clients.md section 6.4.
 */
export function parseNotificationData(
  data: Record<string, unknown>,
): { screen: string; params: Record<string, unknown> } | null {
  const type = data.type as string;

  if (type === 'mention') {
    // Untrusted payload: the (channel_id, msg_id) pair is validated through
    // the SDK's permalink parser (`chatPushTarget`), so a tap opens the jump
    // to the mentioned message; a malformed msg_id just opens the channel.
    // Nested route (like `channel_invite`) so it works before the Chat tab
    // was ever opened; `initial: false` keeps the channel list underneath.
    const target = chatPushTarget(data.channel_id, data.msg_id);
    if (!target) return null;
    return {
      screen: 'ChatTab',
      params: {
        screen: 'ChannelMessages',
        initial: false,
        params: {
          channelId: target.channelId,
          channelName: String(target.channelId),
          // Inbound (push) open: never a silent join of an encrypted channel.
          fromLink: '1',
          ...(target.msgId ? { msgId: target.msgId } : {}),
        },
      },
    };
  }

  // Private-channel invite: open the join screen for that channel. The push
  // payload never carries the invite envelope; the join screen fetches it via
  // `findPendingInvite`. Nested route — ChannelJoin lives in the Chat stack.
  if (type === 'channel_invite') {
    return channelInvitePushRoute(data);
  }

  // Nested route (mobile 0.63.0): the container hands a flat navigate only to
  // the focused tab, so a flat `DmConversation` did nothing unless the DMs tab
  // was already open.
  if (type === 'dm') {
    // Untrusted payload: without a sender there is no conversation to open.
    if (typeof data.sender !== 'string' || !data.sender.startsWith('klv1')) return null;
    return {
      screen: 'DmTab',
      params: {
        screen: 'DmConversation',
        initial: false,
        // Back to an open conversation instead of moving it (crossTabNav.ts).
        pop: true,
        params: {
          address: data.sender,
        },
      },
    };
  }

  return null;
}

/** Set up Android notification channel (required for Android 8+). */
export async function setupNotificationChannel(): Promise<void> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('mentions', {
      name: 'Mentions',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#5288C1',
    });
    await Notifications.setNotificationChannelAsync('dms', {
      name: 'Direct Messages',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#6AB2F2',
    });
  }
}
