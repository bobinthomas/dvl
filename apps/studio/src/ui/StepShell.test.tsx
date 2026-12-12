import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StepShell } from "./StepShell.js";
import type { ValidationIssue } from "../core/types.js";

const issue = (severity: "error" | "warn"): ValidationIssue => ({
  rule: severity === "error" ? "X-C002" : "X-C006",
  severity,
  file: "proposal",
  pointer: "/props/tone",
  message: "tone is not a declared prop of Button",
  fix: "use one of [variant, size]",
});

function shell(findings: ValidationIssue[], handlers: Partial<Record<"onApprove" | "onEdit" | "onReject", (...a: any[]) => void>> = {}) {
  render(
    <StepShell
      title="Verify"
      proposal={<p>proposal</p>}
      findings={findings}
      attempts={1}
      usage={{ inputTokens: 10, outputTokens: 5 }}
      onApprove={handlers.onApprove ?? (() => {})}
      onEdit={handlers.onEdit ?? (() => {})}
      onReject={handlers.onReject ?? (() => {})}
    />
  );
}

describe("FR-STU-06 StepShell gate", () => {
  it("Approve is disabled while an error finding remains", () => {
    shell([issue("error")]);
    expect(screen.getByRole("button", { name: /approve/i })).toBeDisabled();
    expect(screen.getByText(/1 error to fix before approving/i)).toBeInTheDocument();
  });

  it("Approve is enabled with only warnings, and calls onApprove", async () => {
    const onApprove = vi.fn();
    shell([issue("warn")], { onApprove });
    const approve = screen.getByRole("button", { name: /approve/i });
    expect(approve).toBeEnabled();
    await userEvent.click(approve);
    expect(onApprove).toHaveBeenCalledOnce();
  });

  it("shows each finding's rule, location, message and fix", () => {
    shell([issue("error")]);
    expect(screen.getByText("X-C002")).toBeInTheDocument();
    expect(screen.getByText("/props/tone")).toBeInTheDocument();
    expect(screen.getByText(/tone is not a declared prop/)).toBeInTheDocument();
    expect(screen.getByText(/use one of \[variant, size\]/)).toBeInTheDocument();
  });

  it("says all checks pass when there are no findings", () => {
    shell([]);
    expect(screen.getByText(/all checks pass/i)).toBeInTheDocument();
  });

  it("Reject requires a note and calls onReject with it", async () => {
    const onReject = vi.fn();
    shell([], { onReject });
    await userEvent.click(screen.getByRole("button", { name: /reject/i }));
    const send = screen.getByRole("button", { name: /send back/i });
    expect(send).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox", { name: /what should change/i }), "use a Card");
    await userEvent.click(send);
    expect(onReject).toHaveBeenCalledWith("use a Card");
  });
});
