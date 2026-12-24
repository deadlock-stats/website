import { defineConfig } from "astro/config";
import { site } from "./src/site.ts";

export default defineConfig({
  site: site.url,
  output: "static",
  trailingSlash: "never",
  build: {
    // Cloudflare Pages serves imprint.html at /imprint without a redirect.
    format: "file",
    // Every style in a file of its own, so the content security policy needs no exceptions.
    inlineStylesheets: "never",
  },
  devToolbar: { enabled: false },
});
