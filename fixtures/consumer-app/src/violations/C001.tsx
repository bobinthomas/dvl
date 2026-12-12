import { Button, Card } from "@acme/ds-react";

const save = () => {};

export function C001() {
  return (
    <Card>
      <Button onPress={save}>Save</Button>
    </Card>
  );
}
