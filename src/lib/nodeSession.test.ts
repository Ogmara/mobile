/** Run: node --test src/lib/nodeSession.test.ts */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { type SavedNode, savedAfter, savedForStart, createNodeSession } from './nodeSession.ts';

const T = 'https://test';
const M = 'https://main';
const M2 = 'https://main2';
const M3 = 'https://main3';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface N { net?: string; ms?: number; down?: boolean; wrong?: boolean }

function world(nodes: Record<string, N>, saved = '', pinned = false, searchAgainMs?: number) {
  const x = {
    nodes, saved, pinned, sc: [M] as string[], scMs: 1, saveFails: false, known: true, faster: null as string | null,
    quick: null as string | null, quickMs: 1,
    status: '', used: '', client: null as { u: string } | null, log: [] as string[],
  };
  const s = createNodeSession<{ u: string }>({
    newClient: async (u) => ({ u }),
    health: async (c) => {
      const n = x.nodes[c.u];
      await sleep(n?.ms ?? 1);
      if (!n || n.down) throw new Error('down');
      if (n.wrong) throw Object.assign(new Error('wrong'), { name: 'NodeMismatchError' });
      return { network: n.net, peers: 1 };
    },
    otherNetwork: async (n) => (x.known ? n === 'testnet' : null),
    savedUrl: async () => x.saved,
    remembered: async () => { await sleep(x.quickMs); return x.pinned ? null : x.quick; },
    favorite: async () => null,
    save: async (u, p) => { if (x.saveFails) throw new Error('full'); x.saved = u; if (p !== undefined) x.pinned = p; },
    discover: async () => { await sleep(x.scMs); return x.sc.find((u) => !x.nodes[u]?.down) ?? null; },
    faster: async () => { await sleep(5); return x.pinned ? null : x.faster; },
    use: (u, c) => { x.used = u; x.client = c; x.log.push(`use ${u}`); },
    online: (u) => { x.status = 'connected'; x.log.push(`ws ${u}`); },
    openSocket: (u) => { x.log.push(`ws ${u}`); },
    closeSocket: () => { x.log.push('close'); },
    status: (st) => { x.status = st; },
  }, undefined, searchAgainMs);
  const restore = async (c: { u: string } | null) => { x.log.push(`wallet ${c?.u ?? '-'}`); };
  return { x, s, restore };
}
const sockets = (log: string[]) => log.filter((l) => l.startsWith('ws '));

test('start on the saved node; the wallet is restored first', async () => {
  const { x, s, restore } = world({ [M]: { net: 'mainnet' } }, M);
  await s.start(restore);
  assert.deepEqual(x.log, [`use ${M}`, `wallet ${M}`, `ws ${M}`]);
  assert.equal(x.status, 'connected');
});

test('new install: finds a node and saves it, without a pin', async () => {
  const { x, s, restore } = world({ [M]: { net: 'mainnet' } });
  await s.start(restore);
  await s.saved();
  assert.deepEqual([x.used, x.saved, x.pinned, x.status], [M, M, false, 'connected']);
});

test('a saved node of the other network is forgotten, pin included', async () => {
  const { x, s, restore } = world({ [T]: { net: 'testnet' }, [M]: { net: 'mainnet' } }, T, true);
  await s.start(restore);
  await s.saved();
  assert.deepEqual([x.used, x.saved, x.pinned], [M, M, false]);
  assert.deepEqual(sockets(x.log), [`ws ${M}`]);
});

test('offline start with a node of the other network: a resume never opens a socket to it', async () => {
  const { x, s, restore } = world({ [T]: { net: 'testnet', down: true }, [M]: { net: 'mainnet', down: true } }, T);
  await s.start(restore);
  assert.equal(x.status, 'disconnected');
  s.reconnect(); // still offline
  await sleep(20);
  assert.equal(x.status, 'disconnected');
  x.nodes[T]!.down = false;
  x.nodes[M]!.down = false;
  s.reconnect();
  await sleep(30);
  assert.deepEqual([x.used, x.status], [M, 'connected']);
  assert.deepEqual(sockets(x.log), [`ws ${M}`]);
});

test('an unreachable pick is kept, but checked before a socket is opened', async () => {
  const { x, s, restore } = world({ [M]: { net: 'mainnet' }, [T]: { net: 'testnet', down: true }, [M2]: { net: 'mainnet', down: true } }, M);
  await s.start(restore);
  assert.equal(await s.pick(M2), true);
  await s.saved();
  assert.deepEqual([x.used, x.saved, x.pinned, x.status], [M2, M2, true, 'disconnected']);
  x.nodes[M2]!.down = false;
  s.reconnect();
  await sleep(20);
  assert.deepEqual([x.used, x.status], [M2, 'connected']);
  await s.pick(T); // unreachable, its network unknown
  x.nodes[T]!.down = false;
  s.reconnect();
  await sleep(30);
  assert.equal(x.used, M);
  assert.ok(!sockets(x.log).includes(`ws ${T}`));
});

test('a refused pick changes nothing', async () => {
  const { x, s, restore } = world({ [M]: { net: 'mainnet' }, [T]: { net: 'testnet' } }, M);
  await s.start(restore);
  assert.equal(await s.pick(T), false);
  await s.saved();
  assert.deepEqual([x.used, x.saved, x.pinned, x.status], [M, M, false, 'connected']);
});

test('a pick wins over the start, whichever answers first', async () => {
  for (const [slow, pick] of [[60, 5], [20, 60]] as const) {
    const { x, s, restore } = world({ [T]: { net: 'testnet', ms: slow }, [M]: { net: 'mainnet' }, [M2]: { net: 'mainnet', ms: pick } }, T);
    const started = s.start(restore);
    await sleep(8);
    assert.equal(await s.pick(M2), true);
    await started;
    await sleep(80);
    await s.saved();
    assert.deepEqual([x.used, x.saved, x.pinned, x.status], [M2, M2, true, 'connected'], `${slow}/${pick}`);
    assert.deepEqual(sockets(x.log), [`ws ${M2}`]);
  }
});

test('a pick wins over a search on resume, whichever answers first', async () => {
  for (const [sc, pick] of [[60, 5], [15, 60]] as const) {
    const { x, s, restore } = world({ [M]: { net: 'mainnet', down: true }, [M2]: { net: 'mainnet', ms: pick } });
    await s.start(restore);
    x.nodes[M]!.down = false;
    x.scMs = sc;
    s.reconnect();
    await sleep(5);
    assert.equal(await s.pick(M2), true);
    await sleep(100);
    await s.saved();
    assert.deepEqual([x.used, x.saved, x.pinned, x.status], [M2, M2, true, 'connected'], `${sc}/${pick}`);
  }
});

test('a refused pick during the start: the search goes on', async () => {
  for (const [sc, pick] of [[40, 5], [5, 40]] as const) {
    const { x, s, restore } = world({ [M]: { net: 'mainnet' }, [T]: { net: 'testnet', ms: pick } });
    x.scMs = sc;
    const started = s.start(restore);
    await sleep(3);
    assert.equal(await s.pick(T), false);
    await started;
    await sleep(120);
    assert.deepEqual([x.used, x.status], [M, 'connected'], `${sc}/${pick}`);
  }
});

test('a pick refused while the saved node is still being checked: the check starts over', async () => {
  for (const down of [false, true]) {
    const { x, s, restore } = world({ [M2]: { net: 'mainnet', ms: 40, down }, [M]: { net: 'mainnet' }, [T]: { net: 'testnet' } }, M2);
    const started = s.start(restore);
    await sleep(8);
    assert.equal(await s.pick(T), false);
    await started;
    await sleep(120);
    assert.deepEqual([x.used, x.status], [down ? M : M2, 'connected']);
  }
});

test('a pick while the wallet is restored: the wallet ends up on the picked client', async () => {
  const { x, s } = world({ [M]: { net: 'mainnet' }, [M2]: { net: 'mainnet' } }, M);
  const started = s.start(async () => { await sleep(30); });
  await sleep(5);
  await s.pick(M2);
  await started;
  assert.equal(x.used, M2);
  assert.equal(x.log.filter((l) => l === `use ${M2}`).length, 2);
});

test('the faster node: only without a choice of the user, also one made meanwhile', async () => {
  const nodes = () => ({ [M]: { net: 'mainnet' }, [M2]: { net: 'mainnet' } });
  const a = world(nodes(), M);
  a.x.faster = M2;
  await a.s.start(a.restore);
  assert.equal(a.x.used, M2);
  const b = world(nodes(), M);
  b.x.faster = M2;
  const started = b.s.start(b.restore);
  await sleep(6);
  await b.s.pick(M);
  await started;
  await sleep(20);
  await b.s.saved();
  assert.deepEqual([b.x.used, b.x.saved, b.x.pinned], [M, M, true]);
});

test('two quick picks: the last one stays', async () => {
  const { x, s, restore } = world({ [M]: { net: 'mainnet', ms: 40 }, [M2]: { net: 'mainnet' } }, M2);
  await s.start(restore);
  await Promise.all([s.pick(M), s.pick(M2)]);
  await s.saved();
  assert.deepEqual([x.used, x.saved], [M2, M2]);
});

test('storage full: the node is used for this session', async () => {
  const { x, s, restore } = world({ [M]: { net: 'mainnet' } });
  x.saveFails = true;
  await s.start(restore);
  assert.deepEqual([x.used, x.status], [M, 'connected']);
});

test('coming to the front before the start: the saved node is kept', async () => {
  for (const scMs of [1, 20, 60]) {
    const { x, s, restore } = world({ [M]: { net: 'mainnet' }, [M2]: { net: 'mainnet', ms: 5 } }, M2, true);
    x.scMs = scMs;
    s.reconnect();
    await sleep(3);
    await s.start(restore);
    await sleep(100);
    await s.saved();
    assert.deepEqual([x.used, x.saved, x.pinned, x.status], [M2, M2, true, 'connected'], String(scMs));
  }
});

test('a pick refused before the start: the saved node is kept', async () => {
  const { x, s, restore } = world({ [M]: { net: 'mainnet' }, [M2]: { net: 'mainnet' }, [T]: { net: 'testnet' } }, M2, true);
  assert.equal(await s.pick(T), false);
  await s.start(restore);
  await s.saved();
  assert.deepEqual([x.used, x.saved, x.pinned, x.status], [M2, M2, true, 'connected']);
});

test('a pick confirmed before the wallet is there: its socket is opened again with the wallet', async () => {
  for (const early of [true, false]) {
    const { x, s } = world({ [M]: { net: 'mainnet' }, [M2]: { net: 'mainnet' } }, M);
    if (early) await s.pick(M2);
    const started = s.start(async () => { await sleep(30); x.log.push('wallet ready'); });
    await sleep(5);
    if (!early) await s.pick(M2);
    await started;
    assert.equal(x.used, M2);
    assert.equal(x.log.at(-1), `ws ${M2}`);
    assert.ok(x.log.indexOf('wallet ready') < x.log.lastIndexOf(`ws ${M2}`));
  }
});

test('a node chosen by the app never inherits the pin of the one before', async () => {
  // savedUrl gives '' for a saved node already known to be on the other network.
  const { x, s, restore } = world({ [M]: { net: 'mainnet' } }, '', true);
  await s.start(restore);
  await s.saved();
  assert.deepEqual([x.saved, x.pinned], [M, false]);
});

test('one failed check does not leave a working node offline, and keeps its pin', async () => {
  const { x, s, restore } = world({ [M]: { net: 'mainnet', down: true } }, M, true);
  x.scMs = 20;
  const started = s.start(restore);
  await sleep(10);
  x.nodes[M]!.down = false;
  await started;
  await s.saved();
  assert.deepEqual([x.used, x.pinned, x.status], [M, true, 'connected']);
});

test('confirmed while our network was unknown: checked again on the next resume', async () => {
  const { x, s, restore } = world({ [T]: { net: 'testnet' }, [M]: { net: 'mainnet' } }, T);
  x.known = false;
  await s.start(restore);
  assert.equal(x.used, T);
  x.known = true;
  s.reconnect();
  await sleep(30);
  await s.saved();
  assert.deepEqual([x.used, x.saved, x.status], [M, M, 'connected']);
});

test('signed out: a new client on the same node, which stays connected', async () => {
  const { x, s, restore } = world({ [M]: { net: 'mainnet' } }, M);
  await s.start(restore);
  const old = x.client;
  await s.renewClient();
  assert.notEqual(x.client, old);
  assert.equal(x.client!.u, M);
  s.reconnect();
  assert.equal(x.log.at(-1), `ws ${M}`);
});

test('ConnectionContext: wallet actions use the live client, disconnect the live account', () => {
  const src = readFileSync(new URL('../context/ConnectionContext.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /[^.?\w]client\.withSigner|, client, walletSource/);
  assert.match(src, /signerRef\.current\?\.address !== shown/);
  // Every account action runs under the lock.
  for (const f of ['setWallet', 'switchAccount', 'addAccount', 'removeAccount', 'disconnectWallet', 'generateWallet']) {
    assert.match(src, new RegExp(`const ${f} = useCallback\\(\\s*\\([^)]*\\) => exclusive\\(`), f);
  }
  assert.doesNotMatch(src + readFileSync(new URL('./vault.ts', import.meta.url), 'utf8'), /vaultWipe/);
});

test('ConnectionContext opens sockets only through the session', () => {
  const src = readFileSync(new URL('../context/ConnectionContext.tsx', import.meta.url), 'utf8');
  assert.equal(src.match(/connectWs\(/g)?.length, 2, 'its definition and nodeOnline');
  assert.match(src, /openSocket: connectWs,/);
});

test('start: a remembered faster node is used from the first request on', async () => {
  const { x, s, restore } = world({ [M]: { net: 'mainnet' }, [M2]: { net: 'mainnet' } }, M);
  x.quick = M2;
  await s.start(restore);
  await s.saved();
  assert.deepEqual([x.used, x.saved, x.status], [M2, M2, 'connected']);
  assert.ok(!x.log.some((l) => l.endsWith(` ${M}`)), 'the slow node is never used');
});

test('start: the quick choice never replaces a favourite or a pick made meanwhile', async () => {
  const a = world({ [M]: { net: 'mainnet' }, [M2]: { net: 'mainnet' } }, M, true);
  a.x.quick = M2;
  await a.s.start(a.restore);
  assert.equal(a.x.used, M);
  const b = world({ [M]: { net: 'mainnet' }, [M2]: { net: 'mainnet' }, [M3]: { net: 'mainnet' } }, M);
  b.x.quick = M2;
  const started = b.s.start(b.restore);
  await b.s.pick(M3);
  await started;
  await b.s.saved();
  assert.deepEqual([b.x.used, b.x.saved, b.x.pinned], [M3, M3, true]);
});

test('favourite: kept while the app uses another node, used again at the next start', () => {
  const none = () => false;
  let n = savedAfter({ url: 'a', pinned: false, favorite: '' }, 'fav', true);
  assert.deepEqual(n, { url: 'fav', pinned: true, favorite: 'fav' });
  n = savedAfter(n, 'b', false); // unreachable: the app chose another one
  assert.deepEqual(n, { url: 'b', pinned: false, favorite: 'fav' });
  assert.deepEqual(savedForStart(n, none), { url: 'fav', pinned: true, favorite: 'fav' });
  assert.deepEqual(savedAfter(n, 'fav', false), { url: 'fav', pinned: true, favorite: 'fav' }); // back in the session
  // On another network it is not used, and '' forgets it.
  assert.deepEqual(savedForStart(n, (u) => u === 'fav'), { url: 'b', pinned: false, favorite: '' });
  assert.deepEqual(savedAfter(n, '', false), { url: '', pinned: false, favorite: '' });
  // An older install has only the pin.
  assert.equal(savedAfter({ url: 'old', pinned: true, favorite: '' }, 'b', false).favorite, 'old');
  assert.equal(savedForStart({ url: 'old', pinned: true, favorite: '' }, none).pinned, true);
  // Without a favourite nothing is pinned.
  assert.deepEqual(savedForStart({ url: 'a', pinned: false, favorite: '' }, none), { url: 'a', pinned: false, favorite: '' });
});

test('start: a late quick answer still counts, without holding up the wallet', async () => {
  const { x, s, restore } = world({ [M]: { net: 'mainnet' }, [M2]: { net: 'mainnet' } }, M);
  x.quick = M2;
  x.quickMs = 400;
  await s.start(restore);
  await s.saved();
  assert.deepEqual(x.log.slice(0, 3), [`use ${M}`, `wallet ${M}`, `use ${M2}`]);
  assert.deepEqual([x.used, x.saved, x.status], [M2, M2, 'connected']);
});

/** Storage as in the app: every read and write takes a moment, like the real api.ts. */
function stored(start: SavedNode, answers: (u: string) => boolean, lookAgainMs?: number) {
  const st = { ...start };
  const log: string[] = [];
  const read = async () => { await sleep(1); return { ...st }; };
  const s = createNodeSession<{ u: string }>({
    newClient: async (u) => ({ u }),
    health: async (c) => { await sleep(2); if (!answers(c.u)) throw new Error('down'); return { network: 'mainnet', peers: 1 }; },
    otherNetwork: async () => false,
    savedUrl: async () => { const n = savedForStart(await read(), () => false); Object.assign(st, n); return n.url; },
    remembered: async (u) => { const n = await read(); return n.pinned && answers(u) ? null : 'https://fast'; },
    favorite: async (u) => {
      const n = await read();
      const f = n.favorite || (n.pinned ? n.url : '');
      return f && f !== u && answers(f) ? f : null;
    },
    save: async (u, p) => { const n = savedAfter(await read(), u, p); await sleep(3); Object.assign(st, n); },
    discover: async () => { await sleep(5); return 'https://fast'; },
    faster: async (u) => ((await read()).pinned || u === 'https://fast' ? null : 'https://fast'),
    use: (u) => { log.push(u); },
    online: () => {}, openSocket: () => {}, closeSocket: () => {}, status: () => {},
  }, lookAgainMs);
  return { s, st, log };
}
const FAV = 'https://fav';

test('favourite: silent only for the first checks, the session ends on it', async () => {
  let asked = 0;
  const { s, st } = stored({ url: FAV, pinned: true, favorite: FAV }, (u) => u !== FAV || ++asked > 2, 20);
  await s.start(async () => {});
  assert.equal(s.url(), 'https://fast');
  await sleep(60); // the later look
  await s.saved();
  assert.deepEqual([s.url(), st], [FAV, { url: FAV, pinned: true, favorite: FAV }]);
});

test('favourite: down at the start, back on it when the app comes to the front', async () => {
  let up = false;
  const { s, st } = stored({ url: FAV, pinned: true, favorite: '' }, (u) => u !== FAV || up);
  await s.start(async () => {});
  await s.saved();
  assert.deepEqual([s.url(), st], ['https://fast', { url: 'https://fast', pinned: false, favorite: FAV }]);
  up = true;
  s.reconnect();
  await sleep(40);
  await s.saved();
  assert.deepEqual([s.url(), st], [FAV, { url: FAV, pinned: true, favorite: FAV }]);
});

test('favourite: one that answers is never left for a faster node', async () => {
  const { s, log } = stored({ url: FAV, pinned: true, favorite: FAV }, () => true);
  await s.start(async () => {});
  s.reconnect();
  await sleep(20);
  assert.deepEqual([s.url(), log], [FAV, [FAV]]);
});

test('a node refused later is left for another one, also the favourite', async () => {
  const { x, s, restore } = world({ [M]: { net: 'mainnet' }, [M2]: { net: 'mainnet' } }, M, true);
  await s.start(restore);
  x.nodes[M]!.down = true; // its checked health now fails
  x.sc = [M, M2];
  s.nodeRefused(M2); // an old socket: not the node in use
  assert.equal(x.used, M);
  s.nodeRefused(M);
  await sleep(30);
  await s.saved();
  assert.deepEqual([x.used, x.status, s.confirmed()], [M2, 'connected', true]);
});

test('a refused node: the search is repeated until another one answers', async () => {
  const { x, s, restore } = world({ [M]: { net: 'mainnet' }, [M2]: { net: 'mainnet', down: true } }, M, false, 40);
  await s.start(restore);
  x.nodes[M]!.down = true;
  x.sc = [M, M2];
  s.nodeRefused(M);
  await sleep(25);
  assert.equal(x.status, 'disconnected');
  x.nodes[M2]!.down = false;
  await sleep(80);
  assert.deepEqual([x.used, x.status], [M2, 'connected']);
});

test('a pick refused during that search does not end the repeating', async () => {
  const { x, s, restore } = world({ [M]: { net: 'mainnet' }, [M2]: { net: 'mainnet', down: true }, [T]: { net: 'testnet' } }, M, false, 40);
  await s.start(restore);
  x.nodes[M]!.down = true;
  x.sc = [M, M2];
  s.nodeRefused(M);
  await sleep(25);
  assert.equal(await s.pick(T), false); // on the other network
  await sleep(25);
  assert.equal(s.confirmed(), false);
  x.nodes[M2]!.down = false;
  await sleep(80);
  assert.deepEqual([x.used, x.status], [M2, 'connected']);
});

test('a pick that names another node is refused: nothing is saved, a node is searched for', async () => {
  const { x, s, restore } = world({ [M]: { net: 'mainnet' }, [M2]: { net: 'mainnet', wrong: true } }, M);
  await s.start(restore);
  await assert.rejects(s.pick(M2), { name: 'NodeMismatchError' });
  await s.saved();
  assert.deepEqual([x.used, x.saved, x.pinned, x.status], [M, M, false, 'connected']);

  const fresh = world({ [M]: { net: 'mainnet', ms: 20 }, [M2]: { net: 'mainnet', wrong: true } });
  const started = fresh.s.start(fresh.restore);
  await assert.rejects(fresh.s.pick(M2), { name: 'NodeMismatchError' });
  await started;
  await sleep(60);
  assert.deepEqual([fresh.x.used, fresh.x.status], [M, 'connected']);
});

test('a pick of the node in use that is refused now: another one is searched for', async () => {
  const { x, s, restore } = world({ [M]: { net: 'mainnet' }, [M2]: { net: 'mainnet' } }, M);
  await s.start(restore);
  x.nodes[M]!.wrong = true;
  x.sc = [M2];
  await assert.rejects(s.pick(M), { name: 'NodeMismatchError' });
  await sleep(30);
  assert.deepEqual([x.used, x.status], [M2, 'connected']);
});
