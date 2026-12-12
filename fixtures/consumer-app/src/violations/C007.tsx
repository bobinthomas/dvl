import { Button } from "@acme/ds-react";

const save = () => {};

export function C007() {
  return (
    <Button onPress={save} style={{ color: "#ff0000" }}>
      Save
    </Button>
  );
}
