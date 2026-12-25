/** Run: node --test src/lib/vaultMarkerStoreCore.test.ts */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVaultMarkerStore } from './vaultMarkerStoreCore.ts';
import { MARKER_SEEN, MARKER_V2_SEEN, markerKey, type VaultNetwork } from './vaultMarkers.ts';

const W = 'klv1alice';
function setup(rows: Record<string, string>, net: VaultNetwork | null = 'testnet') {
  const m = new Map(Object.entries(rows));
  const x = { m, net, failGet: false, failSet: false, sets: 0 };
  const store = createVaultMarkerStore({
    network: async () => x.net,
    storage: {
      getAllKeys: async () => [...m.keys()],
      multiGet: async (ks) => { if (x.failGet) throw new Error('read'); return ks.map((k) => [k, m.get(k) ?? null] as const); },
      multiSet: async (rs) => { if (x.failSet) throw new Error('full'); x.sets++; for (const [k, v] of rs) m.set(k, v); },
    },
  });
  return { x, store };
}
const old = `${MARKER_SEEN}::${W}`;

test('an older row is taken over once, in one batch, and kept', async () => {
  const { x, store } = setup({ [old]: W });
  assert.deepEqual(await Promise.all([store.ready(), store.ready()]), [true, true]);
  assert.equal(x.sets, 1);
  assert.equal(x.m.get(old), W);
  assert.equal(await store.loadSeen(MARKER_SEEN, W), true);
  const next = createNext(x.m, 'mainnet');
  assert.equal(await next.loadSeen(MARKER_SEEN, W), false, 'next start on mainnet: not seen there');
});
function createNext(m: Map<string, string>, net: VaultNetwork) {
  return setup(Object.fromEntries(m), net).store;
}

test('failed write or unreadable network: can\'t tell, retried on the next call', async () => {
  const { x, store } = setup({ [old]: W });
  x.failSet = true;
  assert.equal(await store.loadSeen(MARKER_SEEN, W), null);
  x.failSet = false; x.net = null;
  assert.equal(await store.loadSeen(MARKER_SEEN, W), null);
  x.net = 'testnet';
  assert.equal(await store.loadSeen(MARKER_SEEN, W), true);
  assert.ok(x.m.has(`${MARKER_SEEN}.taken::${W}`), 'really taken over by the retry');
  x.failGet = true;
  assert.equal(await store.loadSeen(MARKER_SEEN, W), null);
});

test('storeSeen: this network only; both while the network is unreadable; never throws', async () => {
  const { x, store } = setup({}, 'mainnet');
  await store.storeSeen(MARKER_V2_SEEN, W);
  assert.deepEqual([...x.m.keys()], [markerKey(MARKER_V2_SEEN, 'mainnet', W)]);
  x.net = null;
  await store.storeSeen(MARKER_SEEN, W);
  assert.ok(x.m.has(markerKey(MARKER_SEEN, 'mainnet', W)) && x.m.has(markerKey(MARKER_SEEN, 'testnet', W)));
  x.failSet = true;
  await store.storeSeen(MARKER_SEEN, W);
});
