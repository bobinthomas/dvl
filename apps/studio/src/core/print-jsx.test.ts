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

  it("prints a path, a call, an index and an arrow as expressions", () => {
    const jsx = printJsx({
      component: "Input",
      props: {
        value: "user.name",
        onSave: "save()",
        items: "rows[0]",
        onChange: "() => setOpen(true)",
        format: "name => name.trim()",
      },
    });
    expect(jsx).toBe(
      '<Input format={name => name.trim()} items={rows[0]} onChange={() => setOpen(true)} onSave={save()} value={user.name} />'
    );
  });

  it("prints any event-handler prop value as an expression", () => {
    const jsx = printJsx({
      component: "Button",
      props: { onPress: "onSave", onChange: "onSave", onChangeNote: "onSave" },
    });
    expect(jsx).toBe('<Button onChange={onSave} onChangeNote={onSave} onPress={onSave} />');
  });

  it("keeps text-like strings quoted", () => {
    const jsx = printJsx({
      component: "Card",
      props: {
        title: "Email me",
        hint: "e.g. name@example.com",
        version: "1.0.0",
        href: "https://example.com/path",
        variant: "primary",
        size: "text-sm",
        label: "Save",
        count: 3,
        disabled: false,
      },
    });
    expect(jsx).toBe(
      '<Card count={3} disabled={false} hint="e.g. name@example.com" href="https://example.com/path" label="Save" size="text-sm" title="Email me" variant="primary" version="1.0.0" />'
    );
  });

  it("does not double the braces of an expression that is already braced", () => {
    expect(printJsx({ component: "Badge", props: { label: "{item.label}" } })).toBe(
      "<Badge label={item.label} />"
    );
  });
});
