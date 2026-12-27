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
import { StackRouter, CommonActions } from '@react-navigation/routers';
import { getActionFromState, getStateFromPath } from '@react-navigation/core';
import { linkingConfig } from './deepLinkPaths.ts';
import { popToOpenScreen, crossTabRoute, navigateAnywhere, menuRoute, openTabRoot, ONE_INSTANCE_SCREENS, SCREEN_HOME_TAB } from './crossTabNav.ts';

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
    ['DmConversation', { address: 'a' }, { pop: true }]);
  assert.deepEqual(crossTabRoute(['ChannelList', 'UserProfile'], 'DmConversation', { address: 'a' }),
    ['DmTab', { screen: 'DmConversation', params: { address: 'a' }, initial: false, pop: true }]);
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
  assert.match(dm, /screen: 'DmTab',\s*params: \{\s*screen: 'DmConversation',\s*initial: false,[^}]*?pop: true,/);
});

test('ONE_INSTANCE_SCREENS lists exactly the screens with a getId', () => {
  const withGetId = new Set([...nav.matchAll(/\.Screen\s+name="(\w+)"[^<]*?getId=/g)].map((m) => m[1]));
  assert.deepEqual([...withGetId].sort(), [...ONE_INSTANCE_SCREENS].sort());
});

test('one-instance screens are only opened through navigateAnywhere', () => {
  const problems: string[] = [];
  for (const dir of ['screens', 'components', 'navigation']) {
    for (const f of readdirSync(join(ROOT, dir)).filter((x) => x.endsWith('.tsx'))) {
      const src = readFileSync(join(ROOT, dir, f), 'utf8');
      const direct = [
        ...src.matchAll(/\.(?:navigate|push|replace)\(\s*'(\w+)'/g),
        ...src.matchAll(/\bscreen: '(\w+)'/g),
      ];
      for (const m of direct) if (ONE_INSTANCE_SCREENS.has(m[1])) problems.push(`${f}: ${m[1]}`);
    }
  }
  assert.deepEqual(problems, []);
});

// The real router: opening a post that is already open must go back to it. A
// move to the top of the stack is what blanked the News page on Android.
test('an open one-instance screen is gone back to, never moved', () => {
  const routeNames = ['NewsFeed', 'NewsDetail', 'UserProfile'];
  const opts = {
    routeNames,
    routeParamList: {},
    routeGetIdList: { NewsDetail: ({ params }: any) => params.msgId },
  } as any;
  const router = StackRouter({});
  let state: any = router.getInitialState(opts);
  const navigation = {
    getState: () => state,
    navigate: (...args: any[]) => {
      state = router.getStateForAction(state, (CommonActions.navigate as any)(...args), opts);
    },
  };
  const names = () => state.routes.map((r: any) => r.params?.msgId ?? r.params?.address ?? r.name);
  navigateAnywhere(navigation, 'NewsDetail', { msgId: 'A' });
  const keyOfA = state.routes[1].key;
  navigation.navigate('UserProfile', { address: 'author' });
  navigateAnywhere(navigation, 'NewsDetail', { msgId: 'B' });
  assert.deepEqual(names(), ['NewsFeed', 'A', 'author', 'B']);
  navigateAnywhere(navigation, 'NewsDetail', { msgId: 'A' });
  assert.deepEqual(names(), ['NewsFeed', 'A']);
  assert.equal(state.routes[1].key, keyOfA);
});

test('a link to an open post or conversation goes back to it', () => {
  const opts = (screen: string, key: string) => ({
    routeNames: ['Root', screen, 'UserProfile'],
    routeParamList: {},
    routeGetIdList: { [screen]: ({ params }: any) => params[key] },
  }) as any;
  const id = 'a'.repeat(64);
  const peer = 'klv1e45852ey9gpn53pwdayxxsk9kgq9yc7u4tkh97wntm7d8cglg6tqd2h70z';
  for (const [path, screen, key, value] of [
    [`news/${id}`, 'NewsDetail', 'msgId', id],
    [`dm/${peer}`, 'DmConversation', 'address', peer],
  ] as const) {
    const action: any = popToOpenScreen(getActionFromState(getStateFromPath(path, linkingConfig as never)!, linkingConfig as never));
    const nested = action.payload.params;
    assert.equal(nested.screen, screen);
    assert.equal(nested.params[key], value);
    const router = StackRouter({});
    const o = opts(screen, key);
    let state: any = router.getInitialState(o);
    const go = (...a: any[]) => { state = router.getStateForAction(state, (CommonActions.navigate as any)(...a), o); };
    go(screen, { [key]: value });
    go('UserProfile', { address: 'x' });
    // What useNavigationBuilder hands to the tab's stack for nested params.
    go({ name: nested.screen, params: nested.params, pop: nested.pop });
    assert.deepEqual(state.routes.map((r: any) => r.name), ['Root', screen], path);
  }
  // Other screens keep React Navigation's own behaviour.
  const user: any = popToOpenScreen(getActionFromState(getStateFromPath(`user/${peer}`, linkingConfig as never)!, linkingConfig as never));
  assert.equal(user.payload.params.pop, undefined);
  assert.equal(popToOpenScreen(undefined), undefined);
});

test('links are never turned into an action without popToOpenScreen', () => {
  assert.doesNotMatch(readFileSync(join(ROOT, '../App.tsx'), 'utf8'), /getActionFromState/);
  const src = readFileSync(join(ROOT, 'lib/deepLinks.ts'), 'utf8');
  const calls = [...src.matchAll(/(\w+\()?getActionFromState\(/g)].map((m) => m[1]);
  assert.deepEqual(calls, ['popToOpenScreen(', 'popToOpenScreen(']);
});

// The library's own tab handling ran after ours and reopened the screen the quick
// menu had opened last: Accounts appeared instead of Settings.
test('a pressed tab shows its first screen, not the one the menu opened last', () => {
  const opts = { routeNames: ['Settings', 'Accounts'], routeParamList: {}, routeGetIdList: {} } as any;
  const router = StackRouter({});
  let state: any = null;
  let focused = true;
  let prevented = 0;
  // What useNavigationBuilder does in the tab's stack with nested params.
  const navigate = (tab: string, p: any) => {
    assert.equal(tab, 'MoreTab');
    if (!state) {
      state = router.getInitialState(opts);
      if (p.initial !== false) state = { ...state, index: 0, routes: [{ key: 'first', name: p.screen }] };
    }
    state = router.getStateForAction(
      state, (CommonActions.navigate as any)({ name: p.screen, params: p.params, pop: p.pop, merge: p.merge }), opts);
  };
  const names = () => state.routes.map((r: any) => r.name);
  const press = () => openTabRoot(
    { navigate, isFocused: () => focused }, 'MoreTab', 'Settings', { preventDefault: () => { prevented++; } });

  navigate(...(menuRoute('Accounts') as [string, any]));
  assert.deepEqual(names(), ['Settings', 'Accounts']);
  press();
  assert.deepEqual(names(), ['Settings']);
  press();
  assert.deepEqual(names(), ['Settings']);

  // Nothing piles up, however often the user goes back and forth.
  for (let i = 0; i < 3; i++) {
    navigate(...(menuRoute('Accounts') as [string, any]));
    press();
    assert.deepEqual(names(), ['Settings']);
  }
  assert.equal(prevented, 5);

  // The first screen's own params (News: the topic filter) outlast a visit to another tab.
  navigate('MoreTab', { screen: 'Settings', params: { tag: 'klever' }, initial: false });
  focused = false;
  press();
  assert.equal(state.routes[0].params?.tag, 'klever');
  focused = true;
  press();
  assert.equal(state.routes[0].params?.tag, undefined);
  assert.deepEqual(names(), ['Settings']);
});

test('every tab and menu entry goes through the shared helpers', () => {
  assert.equal([...nav.matchAll(/tabPress: \(e\) => openTabRoot\(tabNav, '\w+', '\w+', e\)/g)].length, 5);
  assert.equal([...nav.matchAll(/tabPress:/g)].length, 5);
  assert.doesNotMatch(nav, /nav\.navigate\('MoreTab'/);
});

// A screen opened from outside its tab must not become the tab's bottom screen.
test('every route into another tab keeps that tab\'s first screen underneath', () => {
  const files = ['screens', 'lib', 'components', 'context', 'navigation'].flatMap((d) =>
    readdirSync(join(ROOT, d)).filter((f) => /\.tsx?$/.test(f) && !f.includes('.test.')).map((f) => join(ROOT, d, f)));
  files.push(join(ROOT, '../App.tsx'));
  let seen = 0;
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    // `{ screen: 'XTab', params: { screen: … } }` and `navigate('XTab', { screen: … })`.
    for (const m of src.matchAll(/(?:screen: '\w+Tab',\s*params:|navigate\('\w+Tab'(?: as any)?,)\s*\{([\s\S]{0,160})/g)) {
      seen++;
      assert.match(m[1], /initial: false/, `${f}: ${m[0].slice(0, 80)}`);
    }
  }
  assert.ok(seen >= 6, `only ${seen} routes found`);
  for (const [tab, cfg] of Object.entries(linkingConfig.screens)) {
    if (typeof cfg === 'object') assert.ok('initialRouteName' in cfg, `links into ${tab}`);
  }
});

test('a screen of the More tab with its own header hides the tab header', () => {
  const own = nav.match(/MORE_STACK_SCREENS_WITH_OWN_HEADER = \[([\s\S]*?)\]/)![1];
  for (const m of nav.matchAll(/<MoreStack\.Screen name="(\w+)"[^\n]*headerShown: true/g)) {
    assert.ok(own.includes(`'${m[1]}'`), m[1]);
  }
});

test('a tab\'s first screen is never opened a second time on top', () => {
  assert.match(readFileSync(join(ROOT, '../App.tsx'), 'utf8'), /navigate\('ChannelList', undefined, \{ pop: true \}\)/);
  const topics = readFileSync(join(ROOT, 'screens/TopicsScreen.tsx'), 'utf8');
  assert.match(topics, /navigate\('NewsFeed', \{[\s\S]{0,200}?\}, \{ pop: true \}\)/);
});
