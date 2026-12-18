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
 */

/** The tab whose stack owns each screen that is opened across tabs. */
export const SCREEN_HOME_TAB: Readonly<Record<string, string>> = {
  NewsDetail: 'NewsTab',
  ComposePost: 'NewsTab',
  ChannelMessages: 'ChatTab',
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
): [string, object | undefined] {
  if (routeNames?.includes(screen)) return [screen, params];
  const tab = SCREEN_HOME_TAB[screen];
  if (!tab) return [screen, params];
  return [tab, { screen, params, initial: false }];
}

/** Open `screen` here when this stack has it, else in its home tab. */
export function navigateAnywhere(navigation: NavLike, screen: string, params?: object): void {
  const [name, p] = crossTabRoute(navigation.getState()?.routeNames, screen, params);
  navigation.navigate(name, p);
}
