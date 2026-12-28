import type { APIRoute } from "astro";

// Nothing is blocked. A crawler has to open the imprint, the privacy policy and the demo to see their
// noindex, and it needs the copies in /stats to draw the stats pages: deadlock-api.com lets no crawler in.
export const GET: APIRoute = ({ site }) =>
  new Response(`User-agent: *\nAllow: /\n\nSitemap: ${new URL("/sitemap.xml", site).href}\n`);
