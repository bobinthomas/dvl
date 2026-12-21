import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/** The SPA. The Worker (worker/index.ts) serves it from dist/ and answers /api/*. */
export default defineConfig({
  plugins: [react()],
  server: {
    // `pnpm dev` proxies the API to `wrangler dev` on its default port.
    proxy: { "/api": "http://localhost:8787" },
  },
});
