/**
 * Which node the app is connected to: the one place that decides it.
 *
 * Start, resume, wallet actions, the user's pick and the automatic choice all
 * go through here, under the same rules:
 *  - A node is used only after its `/health` answered and did not name another
 *    network. Until then no socket is opened to it, also not on a resume.
 *  - A saved node of another network (the app's network was changed) is
 *    forgotten, together with the user's choice to stay on it.
 *  - The user's pick always wins over anything automatic, whichever answers first.
 *
 * Pure (client, storage and UI passed in): node --test src/lib/nodeSession.test.ts
 */
export interface NodeHealth { network?: unknown; peers: number }

export interface NodeSessionDeps<C> {
  newClient(url: string): Promise<C>;
  /** The node's `/health`; throws when it can't be reached. */
  health(client: C): Promise<NodeHealth>;
  /** Whether a reported network is another one than ours; null while ours can't be read. */
  otherNetwork(reported: unknown): Promise<boolean | null>;
  /** The saved node, '' when there is none or it last named another network. */
  savedUrl(): Promise<string>;
  /** The fastest node remembered from earlier sessions, for a start on `saved`. Null
   *  when none answers in time or `saved` is the user's favourite and answers. */
  remembered(saved: string): Promise<string | null>;
  /** The user's favourite when it is not `url` and answers, else null. */
  favorite(url: string): Promise<string | null>;
  /** Save the node; `pinned` undefined leaves the user's choice as it is. */
  save(url: string, pinned?: boolean): Promise<void>;
  /** The best reachable node of our network, null when none is found. */
  discover(): Promise<string | null>;
  /** A clearly faster node than `url`, null when there is none or the user chose `url`. */
  faster(url: string): Promise<string | null>;
  /** Point the app at a node (client null = no node). */
  use(url: string, client: C | null): void;
  /** The node answered: show it, open the socket. */
  online(url: string, client: C, health: NodeHealth): void;
  /** Open the socket again (the wallet or the app state changed). */
  openSocket(url: string): void;
  closeSocket(): void;
  status(s: 'connecting' | 'connected' | 'disconnected'): void;
}

/** How long the start waits for the remembered nodes before it loads the wallet. */
const QUICK_WAIT_MS = 300;

/** What is saved about the node: the one in use, whether the user picked it, and the user's favourite. */
export interface SavedNode { url: string; pinned: boolean; favorite: string }

/** What to save when the app uses `url` now ('' = the saved one is on another network). */
export function savedAfter(s: SavedNode, url: string, pinned?: boolean): SavedNode {
  // Installs from before 0.64.3 have the pin only.
  const favorite = s.favorite || (s.pinned ? s.url : '');
  if (!url) return { url: '', pinned: false, favorite: '' };
  if (pinned) return { url, pinned: true, favorite: url };
  // The app's choice replaces an unreachable favourite for now, not for good.
  return { url, pinned: pinned === undefined ? s.pinned : url === favorite, favorite };
}

/** What a start begins with: the favourite, else the node used last; never one of `other` networks. */
export function savedForStart(s: SavedNode, other: (url: string) => boolean): SavedNode {
  const favorite = s.favorite || (s.pinned ? s.url : '');
  if (favorite && !other(favorite)) return { url: favorite, pinned: true, favorite };
  return s.url && !other(s.url) ? { url: s.url, pinned: false, favorite: '' } : { url: '', pinned: false, favorite: '' };
}

/** Wait after the start before a missed favourite is asked once more. */
const LOOK_AGAIN_MS = 30_000;

/** Wait between two searches when a refused node had to be left and none was found. */
const SEARCH_AGAIN_MS = 60_000;

export function createNodeSession<C>(
  d: NodeSessionDeps<C>, lookAgainMs = LOOK_AGAIN_MS, searchAgainMs = SEARCH_AGAIN_MS,
) {
  let url = '';
  let client: C | null = null;
  /** The current node answered on our network. */
  let confirmed = false;
  /** Our network was known when it answered; otherwise the next reconnect asks again. */
  let sure = false;
  /** `start` ran: before that nothing automatic may choose a node. */
  let started = false;
  /** Bumped by every pick of the user. */
  let picks = 0;
  /** Picks still waiting for an answer. */
  let picking = 0;
  /** The latest pick was refused, so it decided nothing. */
  let refused = false;
  let searching = false;
  let saves: Promise<void> = Promise.resolve();

  function use(u: string, c: C | null): void {
    url = u;
    client = c;
    confirmed = false;
    sure = false;
    d.use(u, c);
  }

  /** In order, so the node used last is the one saved. A failed save costs only the memory of it. */
  function save(u: string, pinned?: boolean): void {
    saves = saves.then(() => d.save(u, pinned)).catch(() => {});
  }

  function online(h: NodeHealth, other: boolean | null): void {
    // Confirmed before our network could be read: it was not saved then.
    if (confirmed && !sure && other !== null) save(url);
    confirmed = true;
    sure = other !== null;
    d.online(url, client as C, h);
  }

  /** Try `u` for the app itself. Never over a pick made since `mine`. */
  async function adopt(u: string, mine: number): Promise<boolean> {
    const c = await d.newClient(u);
    const h = await d.health(c).catch(() => null);
    const other = h && (await d.otherNetwork(h.network));
    if (mine !== picks || !h || other) return false;
    const same = u === url;
    use(u, c);
    if (!same) save(u, false); // chosen by the app, so an earlier pin does not cover it
    online(h, other);
    return true;
  }

  /** Check the current node, else find another one. */
  async function settle(mine: number): Promise<void> {
    if (url && client) {
      const h = await d.health(client).catch(() => null);
      const other = h && (await d.otherNetwork(h.network));
      if (mine !== picks) return;
      if (h && !other) return online(h, other);
      if (other) {
        use('', null);
        save('', false);
      }
    }
    const best = await d.discover().catch(() => null);
    if (mine !== picks) return;
    // Also the current node: it may have missed only the first check.
    if (best && (await adopt(best, mine))) return;
    if (mine !== picks) return;
    d.closeSocket();
    d.status('disconnected');
  }

  /** A favourite that missed an earlier check is gone back to once it answers. */
  async function backToFavorite(): Promise<boolean> {
    const mine = picks;
    const now = client;
    await saves; // what the favourite is compared with is read from there
    const f = await d.favorite(url).catch(() => null);
    return !!f && mine === picks && client === now && adopt(f, mine);
  }

  /** One search at a time; it starts over when the user's pick that ended it was refused. */
  async function search(): Promise<void> {
    if (searching || !started) return;
    searching = true;
    try {
      let mine: number;
      do {
        mine = picks;
        await settle(mine).catch(() => d.status('disconnected'));
      } while (mine !== picks && !picking && !confirmed && refused);
    } finally {
      searching = false;
    }
  }

  let again: ReturnType<typeof setTimeout> | undefined;
  /** There is no socket to report again, so this repeats itself until there is a node. */
  async function searchUntilFound(): Promise<void> {
    clearTimeout(again);
    const mine = picks;
    await search();
    if (confirmed || mine !== picks) return;
    clearTimeout(again); // another search may have set it meanwhile
    again = setTimeout(() => { if (!confirmed && mine === picks) void searchUntilFound(); }, searchAgainMs);
    (again as { unref?: () => void }).unref?.();
  }

  return {
    /**
     * App start. `restore` loads the wallet for the client it is given (null
     * while no node is known). The remembered nodes are asked at the same moment;
     * the wallet waits for them only {@link QUICK_WAIT_MS}.
     */
    async start(restore: (client: C | null) => Promise<void>): Promise<void> {
      searching = true;
      started = true;
      let first: C | null = null;
      try {
        const saved = await d.savedUrl().catch(() => '');
        // By latency before anything is loaded; the full search comes after the start.
        const quick = saved && !client && picks === 0 ? d.remembered(saved).catch(() => null) : Promise.resolve(null);
        const early = await Promise.race([quick, new Promise<null>((r) => { setTimeout(() => r(null), QUICK_WAIT_MS); })]);
        const u = early ?? saved;
        first = u ? await d.newClient(u) : null;
        if (!client) {
          use(u, first);
          if (u !== saved && picks === 0) save(u, false);
        } else first = client;
        await restore(first);
        const late = early ? null : await quick;
        if (late && late !== url && picks === 0 && client === first) {
          const c = await d.newClient(late);
          if (picks === 0 && client === first) {
            use(late, c);
            first = c; // the wallet's signer is attached by `use`
            save(late, false);
          }
        }
        if (client !== first) d.use(url, client); // picked meanwhile: the wallet belongs to that client
        if (confirmed) d.openSocket(url); // the pick's socket was opened without the wallet
      } finally {
        searching = false;
      }
      if (picking || confirmed || (picks > 0 && !refused)) return;
      const mine = picks;
      await search();
      if (!confirmed) return;
      // Also after a first start: one bad measurement must not decide it for good,
      // and the node just found may know nodes the registry did not give us.
      if (await backToFavorite()) return;
      // The first seconds are a bad moment to ask: a favourite still missing gets one
      // more chance. No effect when the app is on it or has none.
      const later = setTimeout(() => void backToFavorite().catch(() => {}), lookAgainMs);
      (later as { unref?: () => void }).unref?.(); // tests in Node need not wait for it
      if (mine !== picks) return;
      const now = client;
      const better = await d.faster(url).catch(() => null);
      if (better && mine === picks && client === now) await adopt(better, mine);
    },

    /**
     * The user's pick. False when the node is on another network, and the SDK's
     * `NodeMismatchError` when it names another node's ID: nothing changed then,
     * except that the node in use is left if it is the one refused.
     */
    async pick(u: string): Promise<boolean> {
      const mine = ++picks;
      picking++;
      d.status('connecting');
      refused = false;
      try {
        const c = await d.newClient(u);
        let wrong: Error | undefined;
        const h = await d.health(c).catch((e) => {
          if (e?.name === 'NodeMismatchError') wrong = e;
          return null;
        });
        const other = h && (await d.otherNetwork(h.network));
        if (mine !== picks) return !other && !wrong;
        if (other || wrong) {
          refused = true;
          if (u === url) confirmed = false; // the node in use can't be used any more
          if (wrong) throw wrong;
          return false;
        }
        use(u, c);
        save(u, true);
        if (h) {
          online(h, other);
        } else {
          // Kept (the user's choice), but it is checked before it is used.
          d.closeSocket();
          d.status('disconnected');
        }
        return true;
      } finally {
        picking--;
        if (refused && mine === picks) {
          if (confirmed) d.status('connected');
          else void searchUntilFound();
        }
      }
    },

    /** The app came to the front, or the wallet changed. */
    reconnect(): void {
      if (confirmed && sure) {
        d.openSocket(url);
        if (started && !searching) void backToFavorite().catch(() => {});
      } else if (!picking) void search();
    },

    /** The current node turned out to name the ID of another one: find another node. */
    nodeRefused(u: string): void {
      if (u !== url || !started) return;
      confirmed = false;
      if (!picking) void searchUntilFound();
    },

    /** Signed out: the same node, with a client that never had the old signer. */
    async renewClient(): Promise<void> {
      const old = client;
      if (!old) return;
      const c = await d.newClient(url);
      if (client !== old) return; // replaced meanwhile, also without a signer
      client = c;
      d.use(url, c);
    },

    confirmed: (): boolean => confirmed,
    url: (): string => url,
    /** For tests: every save so far is done. */
    saved: (): Promise<void> => saves,
  };
}
