// The site's own copy of who buys what, from the day of the build. deadlock-api.com can take too
// long to work that out, and the item details would stand empty.

import type { APIRoute } from "astro";
import { itemSplit, type Split } from "../../lib/tiers.ts";

export const GET: APIRoute = async () => {
  let split: Split | null = null;
  // A request that timed out is often answered a little later.
  for (let attempt = 1; !split && attempt <= 5; attempt++) {
    split = await itemSplit().catch(async (error: unknown) => {
      console.warn(`No hero split, attempt ${attempt}: ${error}`);
      if (attempt < 5) await new Promise((done) => setTimeout(done, 30_000));
      return null;
    });
  }
  return new Response(JSON.stringify(split), { headers: { "content-type": "application/json" } });
};
