// "Profile" in the navigation leads back to the player who was open last. On the profile page itself
// it stays the way to an empty one.

import { lastProfile, type ShownProfile } from "../lib/lastProfile.ts";

// Browsers from before 2026 may lack it: there the link keeps leading to the empty page.
const navigation: Navigation | undefined = window.navigation;

export const noteProfile = (profile: ShownProfile): void => navigation?.updateCurrentEntry({ state: { profile } });

export const shownLast = (): ShownProfile | null => (navigation ? lastProfile(navigation.entries().map((entry) => entry.getState()), navigation.currentEntry?.index ?? -1) : null);

const link = document.querySelector<HTMLAnchorElement>('.sub a[href="/stats/profile"]:not([aria-current="page"])');
// Also when the browser brings the page back as it was left.
if (link) window.addEventListener("pageshow", () => (link.hash = String(shownLast()?.id ?? "")));
