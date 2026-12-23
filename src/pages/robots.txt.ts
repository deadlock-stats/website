import type { APIRoute } from "astro";

// Nothing is blocked: a crawler has to open the imprint and the privacy policy to see their noindex.
export const GET: APIRoute = ({ site }) =>
  new Response(`User-agent: *\nAllow: /\n\nSitemap: ${new URL("/sitemap.xml", site).href}\n`);
