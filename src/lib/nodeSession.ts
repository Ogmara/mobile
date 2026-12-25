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

export function createNodeSession<C>(d: NodeSessionDeps<C>) {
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

  return {
    /**
     * App start. `restore` loads the wallet for the client it is given (null
     * while no node is known) and runs before any node is asked.
     */
    async start(restore: (client: C | null) => Promise<void>): Promise<void> {
      searching = true;
      started = true;
      let first: C | null = null;
      try {
        const saved = await d.savedUrl().catch(() => '');
        first = saved ? await d.newClient(saved) : null;
        if (!client) use(saved, first);
        else first = client;
        await restore(first);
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
      const now = client;
      const better = await d.faster(url).catch(() => null);
      if (better && mine === picks && client === now) await adopt(better, mine);
    },

    /** The user's pick. False when the node is on another network: nothing changed then. */
    async pick(u: string): Promise<boolean> {
      const mine = ++picks;
      picking++;
      d.status('connecting');
      refused = false;
      try {
        const c = await d.newClient(u);
        const h = await d.health(c).catch(() => null);
        const other = h && (await d.otherNetwork(h.network));
        if (mine !== picks) return !other;
        if (other) {
          refused = true;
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
          else void search();
        }
      }
    },

    /** The app came to the front, or the wallet changed. */
    reconnect(): void {
      if (confirmed && sure) d.openSocket(url);
      else if (!picking) void search();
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
