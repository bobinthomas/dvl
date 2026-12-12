import { PRODUCT_NAME } from "@dvl/core/brand";
import { printJsx } from "./print-jsx.js";
import type { Contract, Session } from "./types.js";

export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function specId(spec: unknown): string {
  const id = (spec as { id?: unknown })?.id;
  return typeof id === "string" && id ? id : "unnamed";
}

/**
 * Everything the session produced: one spec file per new component plus
 * BUILD.md, which is also the pull request body. Byte-stable for the same
 * session: needs keep their order, and nothing time-dependent is written.
 */
export function buildSheet(session: Session, contract: Contract): { files: Record<string, string>; markdown: string } {
  const files: Record<string, string> = {};
  const lines: string[] = [`# ${session.title}`, "", `Design system: \`${contract.ref}\``, "", "## Request", "", session.request, ""];

  const section = (title: string, kind: "reuse" | "compose") => {
    const needs = session.needs.filter((n) => session.matches[n.id]?.kind === kind && session.trees[n.id]);
    if (needs.length === 0) return;
    lines.push(`## ${title}`, "");
    for (const need of needs) {
      const match = session.matches[need.id];
      lines.push(`### ${need.title}`, "", `${match.components.join(", ")}: ${match.rationale}`, "", "```tsx", printJsx(session.trees[need.id]), "```", "");
    }
  };
  section("Reused", "reuse");
  section("Composed", "compose");

  const gaps = session.needs.filter((n) => session.specs[n.id] !== undefined);
  if (gaps.length > 0) {
    lines.push("## New components", "");
    for (const need of gaps) {
      const spec = session.specs[need.id];
      const id = specId(spec);
      files[`components/${id}/spec.json`] = JSON.stringify(spec, null, 2) + "\n";
      lines.push(`- \`${id}\` for **${need.title}**: ${session.matches[need.id]?.rationale ?? need.description}`);
    }
    lines.push("");
  }

  lines.push("## Decision log", "");
  session.log.forEach((d, i) => {
    const where = d.needId ? ` (${session.needs.find((n) => n.id === d.needId)?.title ?? d.needId})` : "";
    lines.push(`${i + 1}. **${d.step}**${where}: ${d.action}. ${d.summary}${d.note ? ` Note: "${d.note}"` : ""}`);
  });
  lines.push("", `Every proposal above was checked by ${PRODUCT_NAME} before it was approved.`, "");

  const markdown = lines.join("\n");
  files["BUILD.md"] = markdown;
  return { files, markdown };
}
