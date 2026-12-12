import * as React from "react";
import { Button, Button as PrimaryAction } from "@acme/ds-react";
import * as DS from "@acme/ds-react";

const save = () => {};

/** Every usage here is legal. Values the checker cannot know are never guessed. */
export function Checkout({ size, extra }: { size: "small" | "medium"; extra: Record<string, unknown> }) {
  return (
    <div>
      <Button onPress={save}>Schedule pickup</Button>
      <Button onPress={save} variant="secondary" size="medium">Save draft</Button>
      <Button onPress={save} variant="tertiary" size="medium" disabled>View details</Button>
      <PrimaryAction onPress={save} variant="primary">Continue</PrimaryAction>
      <DS.Button onPress={save} loading>Submitting</DS.Button>
      <Button onPress={save} variant="tertiary" size={size}>Unknown size is not guessed</Button>
      <Button {...extra}>Spread props skip the required-prop check</Button>
      <Button onPress={save} variant={`primary`}>Template literal</Button>
    </div>
  );
}
