// Names and pictures for the scripts of the stats pages. None of it comes from a player.

import type { APIRoute } from "astro";
import { json } from "../../lib/build.ts";
import { names } from "../../lib/stats.ts";

export const GET: APIRoute = async () => json(await names());
