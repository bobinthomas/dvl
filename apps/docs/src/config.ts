/**
 * The project config, inlined at build time by vite.config.ts (see
 * `__PROJECT_CONFIG__`). Only the fields the docs site reads are typed here.
 */
export interface DocsConfig {
  packages: { react?: string; reactNative?: string };
}

declare const __PROJECT_CONFIG__: DocsConfig;

export const config: DocsConfig = { ...__PROJECT_CONFIG__, packages: __PROJECT_CONFIG__.packages ?? {} };

/** The import path shown in React code examples. */
export const reactPackage = config.packages.react ?? "your-design-system";
