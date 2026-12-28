// The box with the details of a hero or an item. What it shows stands in the address (#lady-geist), so
// it can be linked to, and going back closes it.

import { h } from "./dom.ts";

type Subject = { slug: string; name: string; large: string };

export function detailBox<T extends Subject>(find: (slug: string) => T | undefined, show: (subject: T, body: HTMLElement, line: HTMLElement) => void, gone: () => void): void {
  const dialog = document.querySelector<HTMLDialogElement>("#detail-box")!;
  const body = dialog.querySelector<HTMLElement>(".box-body")!;
  const line = dialog.querySelector<HTMLElement>(".item-head p")!;
  /** The box was opened on this page, so there is a step to go back to. */
  let stepped = false;
  /** On the way back, which takes a moment: a second click must not go back once more, out of the page. */
  let leaving = false;
  let shown: T | undefined;
  let opener: HTMLElement | null = null;

  function follow(): void {
    let slug = "";
    try {
      slug = decodeURIComponent(location.hash.slice(1)).toLowerCase();
    } catch {
      // Not an address of ours.
    }
    const subject = slug ? find(slug) : undefined;
    if (subject === shown) return;
    shown = subject;
    if (!subject) {
      dialog.close();
      return;
    }
    dialog.querySelector("h2")!.textContent = subject.name;
    dialog.querySelector(".item-art")!.replaceChildren(h("img", { alt: "", width: 64, height: 64, src: subject.large }));
    body.replaceChildren();
    line.textContent = "";
    show(subject, body, line);
    if (!dialog.open) {
      opener = document.querySelector<HTMLElement>(`a[href="#${CSS.escape(subject.slug)}"]`);
      dialog.showModal();
    }
    body.scrollTop = 0;
  }

  /** Closing takes the name out of the address, and that closes the box. */
  function leave(): void {
    if (leaving) return;
    if (stepped) {
      leaving = true;
      return history.back();
    }
    history.replaceState(null, "", location.pathname + location.search);
    follow();
  }

  dialog.querySelector(".get-close")!.addEventListener("click", leave);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    leave();
  });
  // Everything inside is in `.box-in`, so only a click beside the box hits the dialog itself. A drag that began inside does not count.
  let outside = false;
  dialog.addEventListener("pointerdown", (event) => (outside = event.target === dialog));
  dialog.addEventListener("click", (event) => outside && event.target === dialog && leave());
  dialog.addEventListener("close", () => {
    gone();
    opener?.focus({ preventScroll: true });
    // The browser closed it by itself, past `leave`.
    if (shown) leave();
  });
  window.addEventListener("hashchange", (event) => {
    leaving = false;
    stepped = !new URL(event.oldURL).hash;
    follow();
  });
  follow();
}
