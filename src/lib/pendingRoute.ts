/**
 * One-shot route to open after an account switch (mobile 0.62.0).
 *
 * The tab navigator is keyed on the active wallet (App.tsx), so a switch
 * remounts the whole tree and a screen's own `goBack()` acts on a dead stack.
 * A flow that switches on purpose (Add account → create / import) records where
 * the user should land; App opens it once the new tree is mounted.
 */

export interface PendingRoute {
  screen: string;
  params?: Record<string, unknown>;
}

/** Long enough for a key derivation + switch, short enough to never leak into a later one. */
const TTL_MS = 30_000;

let pending: { route: PendingRoute; at: number } | null = null;

/** Record the route to open after the coming switch (replaces any earlier one). */
export function setPendingRoute(route: PendingRoute): void {
  pending = { route, at: Date.now() };
}

/** Take the pending route (at most once), or null when none or expired. */
export function takePendingRoute(): PendingRoute | null {
  const p = pending;
  pending = null;
  return p && Date.now() - p.at <= TTL_MS ? p.route : null;
}

/** Drop the pending route (the switch failed or did not happen). */
export function clearPendingRoute(): void {
  pending = null;
}
