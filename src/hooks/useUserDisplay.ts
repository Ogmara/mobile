/**
 * useUserDisplay — resolve display name and avatar for an address.
 *
 * Checks: (1) own address from context, (2) local cache, (3) API profile.
 * Returns immediately with cached data, fetches from API in background.
 */

import { useState, useEffect } from 'react';
import { useConnection } from '../context/ConnectionContext';
import { getCachedUser, setCachedUser } from '../lib/userCache';
import { getSetting } from '../lib/settings';
import { lookupProfile } from '../lib/profileLookup';

interface UserDisplay {
  displayName: string | null;
  avatarUri: string | null;
  /** Wallet is registered on-chain — mirrors the web client's
   *  `!!user.public_key` check. Drives the verified badge on post authors. */
  verified: boolean;
  /** Wallet self-declared itself automated — drives the Bot badge (§6.2). */
  isBot: boolean;
}

export function useUserDisplay(address: string | undefined): UserDisplay {
  const { address: myAddress, displayName: myName, client } = useConnection();
  const [cached, setCached] = useState<UserDisplay>({
    displayName: null,
    avatarUri: null,
    verified: false,
    isBot: false,
  });

  useEffect(() => {
    if (!address) return;
    let cancelled = false;

    // Own address — context name, then the locally-picked avatar file.
    //
    // The local file is only there if you chose an avatar ON THIS DEVICE. Set it
    // from web or desktop and mobile had nothing, so your own posts fell back to
    // the letter circle while every other client showed the picture. Fall through
    // to the node's `avatar_cid` in that case, exactly as for any other user.
    if (address === myAddress) {
      getSetting('avatarLocalUri').then((uri) => {
        if (cancelled) return;
        if (uri) {
          setCached((prev) => ({
            displayName: myName,
            avatarUri: uri,
            verified: prev.verified,
            isBot: prev.isBot,
          }));
          return;
        }
        getCachedUser(address).then((user) => {
          if (cancelled) return;
          setCached({
            displayName: myName ?? user?.displayName ?? null,
            avatarUri: user?.avatarCid && client ? client.getMediaUrl(user.avatarCid) : null,
            verified: user?.verified ?? false,
            isBot: user?.isBot ?? false,
          });
        });
      });
      // Deliberately no early return: the API fetch below refreshes the cached
      // avatar_cid for our own address too, so a picture set on another client
      // shows up here without needing one set locally first.
    }

    // Check local cache first.
    //
    // This branch used to hardcode `avatarUri: null` while `setCachedUser` below
    // faithfully stored the `avatarCid` — so the cache held the avatar and the
    // read path threw it away. Combined with the once-per-session request
    // (lib/profileLookup.ts), the first card
    // for a user showed their avatar and every later one fell back to the letter
    // circle. In a FlatList that recycles cards constantly, that meant the news
    // feed effectively never showed avatars, while the profile screen — which
    // fetches directly — always did.
    getCachedUser(address).then((user) => {
      if (cancelled) return;
      if (user?.displayName || user?.avatarCid || user?.verified || user?.isBot) {
        setCached({
          displayName: user.displayName ?? null,
          avatarUri: user.avatarCid && client ? client.getMediaUrl(user.avatarCid) : null,
          verified: user.verified ?? false,
          isBot: user.isBot ?? false,
        });
      }
    });

    // Ask the node, once per address and session. Everyone who shows this
    // address while the request runs gets its answer (lib/profileLookup.ts).
    if (client) {
      lookupProfile(address, (a) => client.getUserProfile(a), setCachedUser)?.then((info) => {
        if (cancelled || !info) return;
        setCached((prev) => ({
          // Keep our own context name rather than letting an empty server profile
          // blank it out.
          displayName: info.displayName ?? prev.displayName,
          avatarUri: info.avatarCid ? client.getMediaUrl(info.avatarCid) : prev.avatarUri,
          verified: info.verified,
          isBot: info.isBot,
        }));
      });
    }
    return () => { cancelled = true; };
  }, [address, myAddress, myName, client]);

  // Fast path: own address
  if (address === myAddress && myName) {
    return {
      displayName: myName,
      avatarUri: cached.avatarUri,
      verified: cached.verified,
      isBot: cached.isBot,
    };
  }

  return cached;
}
