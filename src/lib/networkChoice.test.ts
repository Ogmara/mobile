/** Run: node --test src/lib/networkChoice.test.ts */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createNetworkChoice, createTapCounter, DEBUG_TAPS, isOtherNetwork, NETWORK_KEY, nodesOfNetwork, parseNodeNetworks,
} from './networkChoice.ts';

function rows(init: Record<string, string> = {}, wallet = false) {
  const m = new Map(Object.entries(init));
  const x = { m, full: false, broken: false };
  const deps = {
    getItem: async (k: string) => { if (x.broken) throw new Error('io'); return m.get(k) ?? null; },
    setItem: async (k: string, v: string) => { if (x.full) throw new Error('full'); m.set(k, v); },
    noWallet: async () => !wallet,
  };
  /** Another app run on the same storage. */
  return Object.assign(x, { deps, run: () => createNetworkChoice(deps) });
}

test('a new install starts on mainnet and stays there once it has been used', async () => {
  const s = rows({ 'ogmara.lang': 'de' });
  assert.equal(await s.run().read(), 'mainnet');
  s.m.set('ogmara.node_url', 'https://a.example.org');
  assert.equal(await s.run().read(), 'mainnet');
});

test('an install used before without a saved network stays on testnet', async () => {
  for (const k of ['ogmara.node_url', 'ogmara.known_nodes', 'ogmara.wallet_address', 'ogmara.wallet_source']) {
    const s = rows({ [k]: '' });
    assert.equal(await s.run().read(), 'testnet', k);
    assert.equal(s.m.get(NETWORK_KEY), 'testnet', 'written down');
  }
  assert.equal(await rows({}, true).run().read(), 'testnet', 'only a wallet');
});

test('a saved choice always wins; an unknown value is testnet as before', async () => {
  assert.equal(await rows({ [NETWORK_KEY]: 'mainnet', 'ogmara.node_url': 'x' }, true).run().read(), 'mainnet');
  assert.equal(await rows({ [NETWORK_KEY]: 'testnet' }).run().read(), 'testnet');
  assert.equal(await rows({ [NETWORK_KEY]: 'x' }).run().read(), 'testnet');
});

test('unreadable storage or wallet: no guess, nothing written', async () => {
  const a = rows();
  a.broken = true;
  await assert.rejects(a.run().read());
  const b = rows();
  await assert.rejects(createNetworkChoice({ ...b.deps, noWallet: async () => { throw new Error('locked'); } }).read());
  assert.equal(b.m.size, 0);
});

test('a decision that could not be saved holds, and is saved later', async () => {
  const s = rows();
  s.full = true;
  const c = s.run();
  assert.equal(await c.read(), 'mainnet');
  s.full = false;
  s.m.set('ogmara.node_url', 'https://a.example.org');
  c.settle();
  assert.equal(await c.read(), 'mainnet');
  assert.equal(s.m.get(NETWORK_KEY), 'mainnet');
});

test('the user\'s choice is never written over by a decision waiting to be saved', async () => {
  const s = rows();
  s.full = true;
  const c = s.run();
  const first = c.read();
  await first;
  s.full = false;
  const again = c.read();
  await c.save('testnet');
  await again;
  c.settle();
  assert.equal(await c.read(), 'testnet');
  assert.equal(s.m.get(NETWORK_KEY), 'testnet');
});

test('settling while the user\'s choice is written writes that choice', async () => {
  const s = rows();
  s.full = true;
  const slow = { ...s.deps, setItem: async (k: string, v: string) => { await new Promise((r) => setTimeout(r, v === 'testnet' ? 1 : 10)); await s.deps.setItem(k, v); } };
  const c = createNetworkChoice(slow);
  await c.read();
  s.full = false;
  const saving = c.save('testnet');
  await Promise.resolve();
  await Promise.resolve();
  c.settle();
  await saving;
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(s.m.get(NETWORK_KEY), 'testnet');
});

test('nodes of the other network are dropped, unreachable ones by their last report', () => {
  const nodes = ['main', 'test', 'deadtest', 'deadnew', 'old', 'moved'].map((url) => ({ url }));
  const reported = new Map<string, unknown>([['main', 'mainnet'], ['test', 'testnet'], ['old', undefined], ['moved', 'mainnet']]);
  const r = nodesOfNetwork(nodes, reported, { deadtest: 'testnet', moved: 'testnet', gone: 'testnet' }, 'mainnet');
  assert.deepEqual(r.nodes.map((n) => n.url), ['main', 'deadnew', 'old', 'moved']);
  assert.deepEqual(r.networks, { main: 'mainnet', test: 'testnet', deadtest: 'testnet', moved: 'mainnet' });
});

test('isOtherNetwork: only a named, different network', () => {
  assert.equal(isOtherNetwork('testnet', 'mainnet'), true);
  for (const n of ['mainnet', undefined, null, 'x', 1]) assert.equal(isOtherNetwork(n, 'mainnet'), false);
});

test('parseNodeNetworks: damaged records read as empty', () => {
  for (const raw of [null, '', '{', '[]', '3']) assert.deepEqual(parseNodeNetworks(raw), {});
  assert.deepEqual(parseNodeNetworks('{"a":"mainnet","b":"x","c":1}'), { a: 'mainnet' });
});

test('the debug page opens on the tenth quick tap only', () => {
  let t = 0;
  const tap = createTapCounter(() => t);
  const run = (n: number, gap: number) => Array.from({ length: n }, () => { t += gap; return tap(); });
  assert.deepEqual(run(DEBUG_TAPS, 200), [...Array(9).fill(false), true]);
  assert.deepEqual(run(9, 200).includes(true), false, 'starts again');
  t -= 60_000;
  assert.equal(tap(), false, 'the clock was set back: starts again');
  t += 5000;
  assert.deepEqual(run(9, 200).includes(true), false, 'a pause starts again');
  assert.equal(run(20, 2000).includes(true), false, 'slow taps never open it');
});

test('Settings shows no debug entry; only the tap counter leads there', () => {
  const src = readFileSync(new URL('../screens/SettingsScreen.tsx', import.meta.url), 'utf8');
  assert.equal(src.match(/navigate\('DebugLogs'\)/g)?.length, 1);
  assert.match(src, /if \(tapVersion\(\)\) navigation\.navigate\('DebugLogs'\)/);
  assert.doesNotMatch(src, />\s*Debug Logs\s*</);
});
