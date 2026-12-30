// The profile that was open last in this tab. The profile page notes it in its own entry of the tab's
// history, which the browser keeps anyway and forgets with the tab. Nothing else is stored.

/** `id` is null while the page shows no player. */
export type ShownProfile = { id: number | null; tab: string };

const isShown = (state: unknown): state is { profile: ShownProfile } => typeof state === "object" && state != null && "profile" in state;

/** `states` belong to the entries of the tab's history, `at` is the current one. */
export function lastProfile(states: unknown[], at: number): ShownProfile | null {
  // The entry itself has one when the browser comes back to it. The entries ahead were seen later than those before.
  return [states[at], ...states.slice(at + 1), ...states.slice(0, Math.max(at, 0)).reverse()].find(isShown)?.profile ?? null;
}
