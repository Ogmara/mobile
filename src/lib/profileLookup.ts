/**
 * One profile request per address, shared by everyone who asks (mobile 0.64.2).
 *
 * `useUserDisplay` is mounted once per place a user appears. The same author can
 * appear several times on one screen (a post and its comments), and only the
 * first instance used to get the answer: the others saw "already fetched" and
 * kept the bare wallet address until the screen was opened again.
 */

export interface ProfileInfo {
  displayName: string | null;
  avatarCid: string | null;
  /** Registered on-chain (the profile carries a non-empty public key). */
  verified: boolean;
  /** Self-declared automated account (protocol §3.11). */
  isBot: boolean;
}

/** Addresses asked for in this session; not asked again (the cache has them). */
const fetched = new Set<string>();
/** At most this many requests at a time: a post can have 200 commenters. */
const MAX_PARALLEL = 6;
/** A node that starts to answer and stalls must not hold a place forever. */
const LOOKUP_TIMEOUT_MS = 15_000;
let active = 0;
const waiting: (() => void)[] = [];

/** Run `job` when one of the places is free, and give up on it after a while. */
async function limited<T>(job: () => Promise<T>, timeoutMs: number): Promise<T> {
  if (active >= MAX_PARALLEL) await new Promise<void>((go) => { waiting.push(go); });
  else active++;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      job(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('profile lookup timed out')), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    // Hand the place straight to the next one, else free it.
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

/** Requests still running, including the write to the cache. */
const inFlight = new Map<string, Promise<ProfileInfo | null>>();

/** The node's word is not trusted: anything but text would crash a `<Text>`. */
const text = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

/** The node's user record as display info, or null when it holds nothing to show. */
export function toProfileInfo(user: any): ProfileInfo | null {
  if (!user) return null;
  const info: ProfileInfo = {
    displayName: text(user.display_name),
    avatarCid: text(user.avatar_cid),
    verified: !!(user.public_key && String(user.public_key).length > 0),
    // Absent on pre-0.127.0 nodes, which reads as false.
    isBot: !!user.is_bot,
  };
  // Any one of them is worth showing: a profile with only an avatar, or a bot
  // without a name, must not be dropped.
  return info.displayName || info.avatarCid || info.verified || info.isBot ? info : null;
}

/**
 * Ask for `address` once per session. Returns the running request when there is
 * one, or null when it was already answered (read the cache instead). A failed
 * request may be repeated later. The promise never rejects.
 */
export function lookupProfile(
  address: string,
  fetchUser: (address: string) => Promise<unknown>,
  store: (address: string, info: ProfileInfo) => Promise<void>,
  timeoutMs = LOOKUP_TIMEOUT_MS,
): Promise<ProfileInfo | null> | null {
  const running = inFlight.get(address);
  if (running) return running;
  if (fetched.has(address)) return null;
  fetched.add(address);
  const request = (async () => {
    try {
      const resp = (await limited(() => fetchUser(address), timeoutMs)) as { user?: unknown } | undefined;
      const info = toProfileInfo(resp?.user);
      // Stored before the request counts as finished, so someone who asks right
      // after it finds the answer in the cache. If the write fails, the next one asks again.
      if (info) await store(address, info).catch(() => { fetched.delete(address); });
      return info;
    } catch {
      fetched.delete(address);
      return null;
    } finally {
      inFlight.delete(address);
    }
  })();
  inFlight.set(address, request);
  return request;
}
