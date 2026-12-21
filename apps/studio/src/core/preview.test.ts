import { describe, expect, it } from "vitest";
import { demoContract } from "../../fixtures/contract.js";
import { buildSpecPreviewHtml, buildTreePreviewHtml, escapeHtml, resolveTokens } from "./preview.js";

const contract = demoContract();

describe("sandbox preview HTML", () => {
  it("escapes HTML special characters", () => {
    expect(escapeHtml(`<script>alert("x")</script> & 'y'`)).toBe("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;");
  });

  it("resolves nested DTCG token alias references", () => {
    const resolved = resolveTokens(contract.tokens);
    expect(resolved["color.brand.blue.500"]).toBe("#0052CC");
    expect(resolved["color.action.primary.default.bg"]).toBe("#0052CC");
  });

  it("renders a verified tree with resolved contract tokens and escapes prop text", () => {
    const html = buildTreePreviewHtml(
      {
        component: "Card",
        props: { title: "Invite <Team>", padding: "compact" },
        children: [
          { component: "Button", props: { variant: "primary", size: "small", onPress: "send" }, children: ["Send <now>"] },
          { component: "Badge", props: { tone: "warning", label: "Expiring" } },
        ],
      },
      contract.tokens
    );
    expect(html).toContain("--primary-bg: #0052CC");
    expect(html).toContain("Invite &lt;Team&gt;");
    expect(html).toContain("Send &lt;now&gt;");
    expect(html).not.toContain("<Team>");
    expect(html).not.toContain("<script");
  });

  it("renders a specimen sheet for a proposed component spec", () => {
    const html = buildSpecPreviewHtml(
      {
        name: "ExpiryChip",
        props: [{ name: "urgency", type: "enum", values: ["normal", "soon", "expired"] }],
        states: ["default", "expired"],
        examples: [{ name: "Soon", props: { label: "Expires in 3h", urgency: "soon" } }],
      },
      contract.tokens
    );
    expect(html).toContain("Variants: urgency");
    expect(html).toContain("Expires in 3h");
    expect(html).toContain('state="expired"');
    expect(html).not.toContain("<script");
  });
});
