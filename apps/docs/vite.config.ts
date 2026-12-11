import { defineConfig, searchForWorkspaceRoot } from "vite";
import react from "@vitejs/plugin-react";

/**
 * A static viewer: specs, generated React source and CSS are read at build
 * time with import.meta.glob (see src/registry.ts). There is no dev API and
 * no server-side route.
 */
export default defineConfig({
  plugins: [react()],
  server: {
    fs: {
      allow: [searchForWorkspaceRoot(process.cwd())],
    },
  },
});
