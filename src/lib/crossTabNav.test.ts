/**
 * Cross-tab navigation (mobile 0.63.0). Run with:
 *   node --test src/lib/crossTabNav.test.ts
 *
 * The scan test reads TabNavigator.tsx and every screen: a flat
 * `navigation.navigate('X')` / `push` / `replace` from a screen mounted in a
 * stack that lacks `X` is dropped by React Navigation (silently in release),
 * so every such call must go through `navigateAnywhere` instead.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { crossTabRoute, SCREEN_HOME_TAB } from './crossTabNav.ts';

const ROOT = join(import.meta.dirname, '..');
const nav = readFileSync(join(ROOT, 'navigation/TabNavigator.tsx'), 'utf8');

/** Tab function name → screen names in its stack. */
function stacks(): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const m of nav.matchAll(/function (\w+Tab)\(\)\s*\{([\s\S]*?)\n\}/g)) {
    out.set(m[1], new Set([...m[2].matchAll(/\.Screen\s+name="(\w+)"/g)].map((x) => x[1])));
  }
  return out;
}

test('crossTabRoute: same stack navigates flat, other stack goes via the home tab', () => {
  assert.deepEqual(crossTabRoute(['DmList', 'DmConversation', 'UserProfile'], 'DmConversation', { address: 'a' }),
    ['DmConversation', { address: 'a' }]);
  assert.deepEqual(crossTabRoute(['ChannelList', 'UserProfile'], 'DmConversation', { address: 'a' }),
    ['DmTab', { screen: 'DmConversation', params: { address: 'a' }, initial: false }]);
  assert.deepEqual(crossTabRoute(undefined, 'Settings'), ['MoreTab', { screen: 'Settings', params: undefined, initial: false }]);
});

test('every home tab in SCREEN_HOME_TAB really hosts that screen', () => {
  const s = stacks();
  for (const [screen, tab] of Object.entries(SCREEN_HOME_TAB)) {
    assert.ok(s.get(tab)?.has(screen), `${screen} is not in ${tab}`);
  }
});

test('no screen navigates flat to a screen missing from a stack it is mounted in', () => {
  const s = stacks();
  const componentRoutes = new Map<string, string[]>();
  for (const m of nav.matchAll(/\.Screen\s+name="(\w+)"\s+component=\{(\w+)\}/g)) {
    componentRoutes.set(m[2], [...(componentRoutes.get(m[2]) ?? []), m[1]]);
  }
  const dir = join(ROOT, 'screens');
  const problems: string[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.tsx'))) {
    const src = readFileSync(join(dir, f), 'utf8');
    const comp = src.match(/export default function (\w+)/)?.[1];
    const routes = comp ? componentRoutes.get(comp) ?? [] : [];
    const hosts = [...s].filter(([, names]) => routes.some((r) => names.has(r)));
    if (hosts.length === 0) continue;
    for (const m of src.matchAll(/\.(?:navigate|push|replace)\('(\w+)'/g)) {
      if (m[1].endsWith('Tab')) continue;
      for (const [tab, names] of hosts) {
        if (!names.has(m[1])) problems.push(`${f}: '${m[1]}' is not in ${tab}`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

test('every navigateAnywhere target has a home tab (else it falls back to the silent flat navigate)', () => {
  const missing: string[] = [];
  for (const f of readdirSync(join(ROOT, 'screens')).filter((x) => x.endsWith('.tsx'))) {
    const src = readFileSync(join(ROOT, 'screens', f), 'utf8');
    for (const m of src.matchAll(/navigateAnywhere\(\s*\w+\s*,\s*'(\w+)'/g)) {
      if (!SCREEN_HOME_TAB[m[1]]) missing.push(`${f}: ${m[1]}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('a DM push opens through the DMs tab (push.ts imports native modules, so this reads its source)', () => {
  const src = readFileSync(join(ROOT, 'lib/push.ts'), 'utf8');
  const dm = src.slice(src.indexOf("if (type === 'dm')"));
  assert.match(dm, /screen: 'DmTab',\s*params: \{\s*screen: 'DmConversation',\s*initial: false,/);
});
