import { Button } from "@acme/ds-react";

const save = () => {};

export function C004() {
  return (
    <Button onPress={save} variant="tertiary" size="large">
      Save
    </Button>
  );
}
