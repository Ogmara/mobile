/**
 * Navigate to a screen that may live in another bottom tab (mobile 0.63.0).
 *
 * Screens like UserProfile, NewsDetail or Notifications are mounted in
 * several tab stacks, but the screens they open (DmConversation,
 * ChannelMessages, Settings, …) often exist in only one. A flat
 * `navigation.navigate('DmConversation')` from a stack without that screen
 * bubbles up to the tab navigator, which has no such route either — React
 * Navigation then drops the action, silently in a release build (the profile
 * "Send message" button did nothing outside the DMs tab since 0.10.0).
 *
 * `navigateAnywhere` opens the screen in the current stack when that stack
 * has it (keeps the back history), else in the tab that owns it, with the
 * tab's own first screen kept underneath (`initial: false`) so Back works.
 *
 * Screens with a `getId` (one instance per post / peer / channel) are always
 * opened through here (mobile 0.64.2). Without `pop`, React Navigation v7 MOVES
 * an instance that is already open further down to the top of the stack. The
 * native stack cannot reorder its screens ("View already has a parent"): the
 * screen kept its place on the display, and going back ended on a blank page
 * (post → author → same post → back). With `pop` it goes back to the open
 * instance and closes what was above it.
 */

/** The screens with a `getId` in TabNavigator (kept in step by a test). */
export const ONE_INSTANCE_SCREENS: ReadonlySet<string> = new Set([
  'NewsDetail',
  'ComposePost',
  'ChannelAdmin',
  'DmConversation',
]);

/** The tab whose stack owns each screen that is opened across tabs. */
export const SCREEN_HOME_TAB: Readonly<Record<string, string>> = {
  NewsDetail: 'NewsTab',
  ComposePost: 'NewsTab',
  ChannelMessages: 'ChatTab',
  ChannelAdmin: 'ChatTab',
  DmConversation: 'DmTab',
  Settings: 'MoreTab',
};

/** Minimal navigation surface used here (any stack navigation prop). */
export interface NavLike {
  navigate: (...args: any[]) => void;
  getState: () => { routeNames?: readonly string[] } | undefined;
}

/**
 * The `navigate` arguments for opening `screen` from a stack whose screens
 * are `routeNames`. Pure, for tests.
 */
export function crossTabRoute(
  routeNames: readonly string[] | undefined,
  screen: string,
  params?: object,
): [string, object | undefined, { pop: true }?] {
  // Never for other screens: without a `getId`, `pop` goes back to ANY open
  // screen of that name, e.g. to another user's profile.
  const pop = ONE_INSTANCE_SCREENS.has(screen);
  const tab = SCREEN_HOME_TAB[screen];
  if (routeNames?.includes(screen) || !tab) {
    return pop ? [screen, params, { pop: true }] : [screen, params];
  }
  return [tab, { screen, params, initial: false, ...(pop ? { pop: true } : {}) }];
}

/** Open `screen` here when this stack has it, else in its home tab. */
export function navigateAnywhere(navigation: NavLike, screen: string, params?: object): void {
  navigation.navigate(...crossTabRoute(navigation.getState()?.routeNames, screen, params));
}

/**
 * The same rule for a link: React Navigation builds the action from the URL and
 * sets `pop` for the tab only, so the tab's stack would still move an open post
 * or conversation. Returns the action with `pop` set wherever it names a
 * one-instance screen.
 */
export function popToOpenScreen<T>(action: T): T {
  const payload = (action as { payload?: { name?: string; params?: any } } | undefined)?.payload;
  if (!payload) return action;
  const fix = (params: any): any =>
    params && typeof params === 'object' && typeof params.screen === 'string'
      ? {
          ...params,
          params: fix(params.params),
          ...(ONE_INSTANCE_SCREENS.has(params.screen) ? { pop: true } : {}),
        }
      : params;
  return {
    ...action,
    payload: {
      ...payload,
      params: fix(payload.params),
      ...(payload.name && ONE_INSTANCE_SCREENS.has(payload.name) ? { pop: true } : {}),
    },
  };
}
