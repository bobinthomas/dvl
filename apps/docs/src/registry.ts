import type { ComponentType } from "react";
import { ComponentSpecSchema, type ComponentSpec } from "@ds-platform/core/schema";
import { compileComponent } from "./compileComponent.js";

export interface ComponentEntry {
  spec: ComponentSpec;
  /** The real generated component, compiled from generator-react's actual output — never a mock. */
  Component: ComponentType<Record<string, unknown>>;
  /** The component's actual generated CSS, so the preview looks like the real thing rather than unstyled markup. */
  reactCss?: string;
  /** Raw CHANGELOG.md text for this component, if one exists. */
  changelog?: string;
}

const specFiles = import.meta.glob("../../../components/*/spec.json", { eager: true, import: "default" });
const changelogFiles = import.meta.glob("../../../components/*/CHANGELOG.md", { eager: true, query: "?raw", import: "default" });
const reactFiles = import.meta.glob("../../../generated/react/*.tsx", { eager: true, query: "?raw", import: "default" });
const cssFiles = import.meta.glob("../../../generated/react/*.css", { eager: true, query: "?raw", import: "default" });

function dirOf(path: string): string {
  return path.slice(0, path.lastIndexOf("/"));
}

/**
 * Every spec with generated React output, sorted by name, read at build time.
 * The docs site is static: it shows what `generated/` holds at the commit it was built from.
 */
function loadRegistry(): ComponentEntry[] {
  const entries: ComponentEntry[] = [];
  for (const [path, raw] of Object.entries(specFiles)) {
    const parsed = ComponentSpecSchema.safeParse(raw);
    if (!parsed.success) continue;
    const spec = parsed.data;
    const source = reactFiles[`../../../generated/react/${spec.name}.tsx`] as string | undefined;
    if (!source) continue;
    try {
      const Component = compileComponent(source, spec.name);
      if (!Component) continue;
      entries.push({
        spec,
        Component,
        reactCss: cssFiles[`../../../generated/react/${spec.id}.css`] as string | undefined,
        changelog: changelogFiles[`${dirOf(path)}/CHANGELOG.md`] as string | undefined,
      });
    } catch {
      // Not built yet, or the last build failed: leave it out rather than show it broken.
    }
  }
  return entries.sort((a, b) => a.spec.name.localeCompare(b.spec.name));
}

export const registry: ComponentEntry[] = loadRegistry();
