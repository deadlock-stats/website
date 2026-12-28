import type { APIRoute } from "astro";

// The imprint and the privacy policy carry noindex, so they stay out of here.
const pages = ["/", "/stats", "/stats/heroes", "/stats/items", "/stats/leaderboard", "/stats/profile", "/overlay", "/builds", "/no-overwolf"];
// These carry the numbers of the day of the build. No date for the others: a build alone changes nothing on them.
const dated = ["/stats", "/stats/heroes", "/stats/items"];

export const GET: APIRoute = ({ site }) => {
  const today = new Date().toISOString().slice(0, 10);
  const urls = pages
    .map((path) => `  <url><loc>${new URL(path, site).href}</loc>${dated.includes(path) ? `<lastmod>${today}</lastmod>` : ""}</url>`)
    .join("\n");
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
    { headers: { "Content-Type": "application/xml" } },
  );
};
