import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { InfoChip } from "./InfoChip.js";

describe("InfoChip", () => {
  it("opens a popover on click and closes on Escape", () => {
    render(
      <InfoChip label="6 model calls" title="Model calls">
        <p>Total requests sent to the model.</p>
      </InfoChip>
    );

    const trigger = screen.getByRole("button", { name: "6 model calls" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("tooltip")).toHaveTextContent("Model calls");
    expect(screen.getByRole("tooltip")).toHaveTextContent("Total requests sent to the model.");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("shows on hover and hides on mouse leave", () => {
    render(
      <InfoChip label="2,362 tokens" title="Tokens used">
        <p>Input and output tokens.</p>
      </InfoChip>
    );

    const trigger = screen.getByRole("button", { name: "2,362 tokens" });
    fireEvent.mouseEnter(trigger);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Tokens used");

    fireEvent.mouseLeave(trigger);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });
});
