// Elements as text, for the build: what `h` in src/scripts/dom.ts is in the browser.

import type { Make } from "./heroParts.ts";

/** Finished HTML, so it is not escaped again. */
export type Html = { html: string };

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export const html: Make<Html> = (tag, props = {}, ...children) => {
  const attributes = Object.entries(props).map(([name, value]) => (value == null || value === false ? "" : value === true ? ` ${name}` : ` ${name}="${escape(String(value))}"`));
  const open = `<${tag}${attributes.join("")}>`;
  if (tag === "img") return { html: open };
  const inside = children.map((child) => (child == null || child === false ? "" : typeof child === "object" ? child.html : escape(String(child))));
  return { html: `${open}${inside.join("")}</${tag}>` };
};
