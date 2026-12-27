/**
 * First run (mobile 0.62.0): a device with NO account at all sends the user
 * straight to account creation instead of showing "Connect wallet". With
 * accounts on the device (signed out, or switching), the existing gates stay.
 */
import { vaultDefinitelyEmpty } from './vault';

/** The account-creation route (create / import): the single-wallet onboarding screen, with Settings underneath. */
export const ACCOUNT_SETUP_ROUTE = { screen: 'MoreTab', params: { screen: 'Wallet', initial: false } } as const;

/**
 * Whether this device holds no account at all. A storage error reads as
 * "has accounts" (the probe is strict, see `vaultDefinitelyEmpty`), so it
 * never routes a user who has one to "create".
 */
export async function hasNoAccounts(): Promise<boolean> {
  try {
    return await vaultDefinitelyEmpty();
  } catch {
    return false;
  }
}

/** Something that can navigate (any screen's `navigation`). */
interface Nav { navigate: (...args: any[]) => void }

/**
 * An action needs an account and none is active: on a device without any
 * account open account creation, otherwise run `otherwise` (the screen's own
 * "Connect wallet" handling).
 */
export async function openAccountSetupOr(nav: Nav, otherwise: () => void): Promise<void> {
  if (await hasNoAccounts()) nav.navigate(ACCOUNT_SETUP_ROUTE.screen, ACCOUNT_SETUP_ROUTE.params);
  else otherwise();
}
