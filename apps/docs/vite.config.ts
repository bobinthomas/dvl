import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, searchForWorkspaceRoot } from "vite";
import react from "@vitejs/plugin-react";
import { CONFIG_FILE } from "@dvl/core/brand";

/**
 * A static viewer: specs, generated React source and CSS are read at build
 * time with import.meta.glob (see src/registry.ts), and the project config is
 * inlined as `__PROJECT_CONFIG__`. There is no dev API and no server route.
 */
const root = searchForWorkspaceRoot(process.cwd());
const projectConfig = JSON.parse(readFileSync(join(root, CONFIG_FILE), "utf-8")) as unknown;

export default defineConfig({
  plugins: [react()],
  define: {
    __PROJECT_CONFIG__: JSON.stringify(projectConfig),
  },
  server: {
    fs: {
      allow: [root],
    },
  },
});
