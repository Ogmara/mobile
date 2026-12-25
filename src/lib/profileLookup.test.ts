/** Shared profile requests. Run with: node --test src/lib/profileLookup.test.ts */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lookupProfile, toProfileInfo } from './profileLookup.ts';

test('everyone who asks while the request runs gets the answer, from one request', async () => {
  let calls = 0;
  const fetchUser = async () => { calls++; return { user: { display_name: 'Ada', public_key: 'aa' } }; };
  const stored: string[] = [];
  const store = async (a: string) => { stored.push(a); };
  const all = await Promise.all([1, 2, 3].map(() => lookupProfile('klv1a', fetchUser, store)));
  assert.equal(calls, 1);
  assert.deepEqual(all.map((x) => x?.displayName), ['Ada', 'Ada', 'Ada']);
  assert.deepEqual(stored, ['klv1a']);
  // Answered: the caller reads the cache from now on.
  assert.equal(lookupProfile('klv1a', fetchUser, store), null);
});

test('a failed request can be repeated, a failed cache write keeps the answer', async () => {
  let calls = 0;
  const fail = async () => { calls++; throw new Error('offline'); };
  assert.equal(await lookupProfile('klv1b', fail, async () => {}), null);
  const ok = async () => { calls++; return { user: { display_name: 'Bob' } }; };
  const r = await lookupProfile('klv1b', ok, async () => { throw new Error('disk full'); });
  assert.equal(r?.displayName, 'Bob');
  assert.equal(calls, 2);
});

test('at most 6 requests run at a time, and all are answered', async () => {
  let running = 0, peak = 0;
  const fetchUser = async (a: string) => {
    peak = Math.max(peak, ++running);
    await new Promise((r) => setTimeout(r, 2));
    running--;
    if (a.endsWith('3')) throw new Error('429');
    return { user: { display_name: a } };
  };
  const all = await Promise.all(Array.from({ length: 40 }, (_, i) => lookupProfile(`klv1q${i}`, fetchUser, async () => {})));
  assert.equal(peak, 6);
  assert.equal(all.filter(Boolean).length, 36);
});

test('stalled requests give their place back and can be repeated', async () => {
  const stall = () => new Promise<never>(() => {});
  await Promise.all(Array.from({ length: 6 }, (_, i) => lookupProfile(`klv1s${i}`, stall, async () => {}, 5)));
  const r = await lookupProfile('klv1s0', async () => ({ user: { display_name: 'Eve' } }), async () => {});
  assert.equal(r?.displayName, 'Eve');
});

test('toProfileInfo keeps a profile that has only one thing to show', () => {
  assert.equal(toProfileInfo(undefined), null);
  assert.equal(toProfileInfo({ public_key: '' }), null);
  assert.equal(toProfileInfo({ avatar_cid: 'c' })?.avatarCid, 'c');
  assert.equal(toProfileInfo({ is_bot: true })?.isBot, true);
  assert.equal(toProfileInfo({ public_key: 'aa' })?.verified, true);
  // A broken or hostile node.
  assert.equal(toProfileInfo({ display_name: { x: 1 }, public_key: 'aa' })?.displayName, null);
});
