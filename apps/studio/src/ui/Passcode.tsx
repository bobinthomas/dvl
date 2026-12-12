import { useState } from "react";
import { PRODUCT_NAME } from "@dvl/core/brand";
import { setPasscode } from "./api.js";

/** The Studio spends real model calls, so it asks for a passcode first. The server checks it on every request. */
export function Passcode({ onDone }: { onDone: () => void }) {
  const [value, setValue] = useState("");
  return (
    <div className="gate">
      <form
        className="gate-card"
        onSubmit={(e) => {
          e.preventDefault();
          setPasscode(value.trim());
          onDone();
        }}
      >
        <h1>{PRODUCT_NAME} Studio</h1>
        <p>From a product request to components your design system already has, checked at every step.</p>
        <label htmlFor="passcode">Passcode</label>
        <input id="passcode" type="password" autoFocus value={value} onChange={(e) => setValue(e.target.value)} />
        <button className="btn primary" type="submit" disabled={!value.trim()}>Enter</button>
        <p className="muted small">
          No passcode? <a href="?replay=demo">Watch a recorded session</a>.
        </p>
      </form>
    </div>
  );
}
