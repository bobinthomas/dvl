import { describe, expect, it } from "vitest";
import { printJsx } from "./print-jsx.js";

describe("FR-STU-02 printJsx", () => {
  it("prints a two-level tree with string and non-string props", () => {
    const jsx = printJsx({
      component: "Stack",
      props: { gap: "medium", direction: "vertical" },
      children: [
        { component: "Input", props: { label: "Email", type: "email" } },
        { component: "Checkbox", props: { label: "Email me", checked: true } },
        { component: "Button", props: { variant: "primary" }, children: ["Save"] },
      ],
    });
    expect(jsx).toBe(
      [
        '<Stack direction="vertical" gap="medium">',
        '  <Input label="Email" type="email" />',
        '  <Checkbox checked={true} label="Email me" />',
        '  <Button variant="primary">',
        "    Save",
        "  </Button>",
        "</Stack>",
      ].join("\n")
    );
  });

  it("self-closes an element with no props or children", () => {
    expect(printJsx({ component: "Avatar", props: {} })).toBe("<Avatar />");
  });
});
