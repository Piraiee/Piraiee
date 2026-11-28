import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";

export default defineConfig({
  site: "https://piraiee.com",
  output: "server",
  security: {
    // API routes enforce an alias-aware allowlist. Astro's exact URL check
    // rejects legitimate form posts that cross between www and the apex host.
    checkOrigin: false,
    allowedDomains: [
      { protocol: "https", hostname: "piraiee.com" }
    ]
  },
  adapter: cloudflare({
    imageService: "compile"
  })
});
