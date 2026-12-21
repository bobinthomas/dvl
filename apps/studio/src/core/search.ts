import type { ComponentSpec } from "@dvl/core/schema";

export interface SearchHit {
  id: string;
  name: string;
  score: number;
}

const STOP = new Set(["a", "an", "the", "and", "or", "of", "to", "for", "with", "in", "on", "is", "it", "be", "this", "that", "as", "by", "use", "don't", "dont", "such", "when", "while", "from"]);

/** Lowercase words, light stemming of plural and -ing forms, stop words removed. */
export function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? [])
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => w.replace(/(ing|es|s)$/, "") || w);
}

/**
 * Deterministic keyword search over the contract: each query word scores by
 * where it appears in a spec (name 5, description 3, guidance 2, props and
 * values 1). Ties break by id, so the same query always gives the same list.
 */
export function searchComponents(specs: ComponentSpec[], query: string, limit = 5): SearchHit[] {
  const q = new Set(words(query));
  if (q.size === 0) return [];

  const hits = specs.map((spec) => {
    const fields: [string, number][] = [
      [`${spec.name} ${spec.id}`, 5],
      [spec.description, 3],
      [[spec.guidance?.use, ...spec.props.flatMap((p) => Object.values(p.valueGuidance ?? {}).map((g) => g.use))].join(" "), 2],
      [spec.props.flatMap((p) => [p.name, p.description, ...(p.values ?? [])]).join(" "), 1],
    ];
    let score = 0;
    for (const [text, weight] of fields) {
      const present = new Set(words(text));
      for (const w of q) if (present.has(w)) score += weight;
    }
    return { id: spec.id, name: spec.name, score };
  });

  return hits
    .filter((h) => h.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, limit);
}
